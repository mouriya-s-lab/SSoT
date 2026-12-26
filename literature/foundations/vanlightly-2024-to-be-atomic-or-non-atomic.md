# To Be Atomic or Non-Atomic: Comparing Action Granularity in FizzBee with a Ping-Pong Model

These reading notes are distilled from Jack Vanlightly's blog post *"To be atomic or non-atomic, that is the question (Fizzbee)"* (published December 6, 2024, category: Formal verification, https://jack-vanlightly.com/blog/2024/12/6/to-be-atomic-or-non-atomic-that-is-the-question-fizzbee). Prompted when FizzBee maintainer JP rewrote Vanlightly's Kafka transactions specification using non-atomic actions, Vanlightly builds a minimal Ping-Pong example to compare atomic and non-atomic modeling across state-space size, action concurrency bounds, `atomic` blocks, and counterexample readability. The post answers five concrete questions: what non-atomic actions and implicit channels mean; how collapsing three atomic actions into one non-atomic action affects state counts; why FizzBee's default concurrency cap makes exploration non-exhaustive; when to use `atomic` blocks; and why non-atomic error traces are harder to debug.

## Background: From Kafka Transactions to Non-Atomic Actions

After Vanlightly published Diary Entry 4 of his Kafka transactions verification series (https://jack-vanlightly.com/analyses/2024/12/5/verifying-kafka-transactions-diary-entry-4-writing-an-initial-fizzbee-spec), JP produced an alternative version (https://gist.github.com/jayaprabhakar/88509cf32d1bc5affc8a1d9d9483d8bc) using non-atomic actions and a different network representation.

When an action is **non-atomic**, execution can yield at any step to an action on another role instance—or even another action on the same role instance. Because calls and returns can themselves yield to concurrent events elsewhere in the system, explicit message passing over a network variable can be replaced by direct function calls onto another role. Vanlightly illustrates the trade-offs with a minimal Ping-Pong model (Figure 1 in the original post).

## Atomic Actions with Explicit Message Passing

The atomic specification splits the exchange into three separate atomic actions:
- Sending a ping;
- Receiving a ping and sending a pong;
- Receiving a pong.

The network is modeled explicitly as a map, decoupling the three steps into asynchronous atomic transitions. With 2 pingers and 1 ponger, this model has **16 unique states**.

## Non-Atomic Actions with Implicit Channels

In the non-atomic variant, every action may yield at any line to start or resume another action. Explicit network messages disappear: a pinger's single non-atomic action `DoPing` directly invokes `ProcessPing` (a `func`, rather than an atomic action) on the `Pong` role, and concurrent calls from multiple pingers interleave automatically. JP calls this pattern **implicit channels** (contrasted in Figure 2 of the original post: three atomic actions `SendPing`, `ReceivePing`, `ReceivePong` over `network` versus a single non-atomic `DoPing` calling `pong.ProcessPing`).

With 2 pingers, the non-atomic model produces **34 unique states** (versus 16 for the atomic model), reflecting the finer-grained interleavings.

However, the true state count depends critically on **max action concurrency**. By default, FizzBee explores histories with at most **2 concurrent actions** in flight. With 3 pingers, FizzBee never explores states where all 3 pingers execute `DoPing` simultaneously. Consequently, non-atomic FizzBee does not always perform exhaustive model checking—a pragmatic necessity because unrestricted non-atomic interleavings cause rapid state-space explosion.

### Impact of Action Concurrency Bounds

Scaling up to 8 pingers and 1 ponger reveals the interaction sharply:
- **Atomic model**: exhaustive check finishes in **3 min 51 s**, exploring **65,536 unique states**.
- **Non-atomic model**:
  - Max concurrency 2: **25 s**, **35,508 states** (fewer states than the atomic model solely because concurrency is capped);
  - Max concurrency 3: **3 min 4 s**, **180,736 states**;
  - Max concurrency 4: **12 min 52 s**, **545,616 states**;
  - Concurrency 5–8: abandoned due to explosive growth.

Inside the model checker, max concurrency corresponds to threads executing actions, yielding, and resuming—and thread references appear directly in counterexample traces.

### Protecting Shared State with `atomic` Blocks

Vanlightly introduces a deliberate bug in `Pong` by storing the reply in a shared field before returning it:

```python
role Pong:
    action Init:
        self.response = None

    func ProcessPing(name):
       self.response = "hello " + name
       return self.response
```

With 1 pinger this passes; with 2 pingers, the first `ProcessPing` call can yield after writing `self.response`, allowing the second call to overwrite it so the first pinger receives the wrong reply. An invariant catches the bug immediately.

Wrapping the two statements in an `atomic` block fixes the race cleanly (modeling a lock in the implementation):

```python
func ProcessPing(name):
    atomic:
        self.response = "hello " + name
        return self.response
```

`atomic` blocks also shrink the state space by pruning benign interleavings: wrapping the lines of the already-correct version in `atomic` cuts the 8-pinger (concurrency 2) state space from **35,508** down to **16,640** states.

### Counterexample Readability

The major drawback of non-atomic modeling is **counterexample debugging**, which Vanlightly finds painful and slow.

Running the buggy 2-pinger non-atomic model (without the `atomic` block) yields an error trace (Figure 3 in the original post) where every row represents a yield point tied to a source line. Even in this tiny spec, Vanlightly had to squint and guess that row 5 showed a second thread overwriting `self.response`; scaling to a several-hundred-row trace in a real protocol would be unmanageable.

By contrast, injecting a comparable bug into the atomic model (caching the first reply and returning it to every subsequent pinger) produces a crystal-clear counterexample trace (Figure 4) readable at a glance without expanding per-step JSON diffs.

Having spent years doing formal verification, Vanlightly observes that roughly half of his time goes into reading error traces and diagnosing failures. Poor trace readability therefore directly undermines modeling productivity.

## Conclusion: Trade-Offs and Open Questions

Vanlightly appreciates several strengths of JP's non-atomic + implicit-channel style: explicit `atomic` blocks to place atomicity boundaries precisely (similar to PlusCal), and tunable concurrency caps that let an engineer iterate quickly at low concurrency (where most bugs surface) before dialing concurrency up for stronger confidence.

Two concerns hold him back:
1. **Unclear coverage gap**: Collapsing three uncapped atomic actions into one concurrency-capped non-atomic action drops different slices of the reachable state space, making it harder to know what went unchecked.
2. **Trace readability**: Until non-atomic error traces display the corresponding source lines inline (or equivalent context), debugging real models is too costly.

Even after trace tooling improves, Vanlightly retains a strong preference for atomic actions because they are simpler to reason about—and formal modeling already has enough subtle traps without taking on extra ones unnecessarily.
