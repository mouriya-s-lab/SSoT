# Catching Real Go Goroutine Deadlocks with TLA+: A PlusCal Reduction Template for Language Concurrency Primitives

> Author: Hillel Wayne
> Source: Personal blog post *"Finding Goroutine Bugs with TLA+"* (September 25, 2020), https://www.hillelwayne.com/post/tla-golang/
> Type: English reading notes (original copyright remains with the respective authors/publishers)

These notes synthesize *Practical TLA+* author Hillel Wayne's September 25, 2020 case-study post *"Finding Goroutine Bugs with TLA+"*. Taking a real 23-line Go production deadlock disclosed by Chris Siebenmann in *"Even in Go, concurrency is still not easy"*, Wayne walks step-by-step through translating Go code featuring dynamic `go` goroutine spawning, `defer` cleanup, a buffered semaphore channel, and an unbuffered rendezvous channel into a ~75-line PlusCal/TLA+ specification. Without writing a single custom safety invariant, TLC's built-in deadlock checker reproduces the deadlock in 7 steps on a tiny instance (3 goroutines, 2 tokens) and validates three candidate fixes. This case study answers four concrete questions: why resource-blocking legacy bugs often require no custom domain invariants at all; how to map Go's dynamic `go`, `defer`, buffered channels, and unbuffered channels onto static PlusCal primitives; why tracking unbuffered-channel waiting state on the sender side rather than the receiver side aligns naturally with Go's `select` semantics; and why—even after catching the bug cleanly—Wayne candidly reflects that Spin may fit Go channels more naturally than TLA+.

## 1. The Legacy Go Snippet and Deadlock Mechanism

The subject is a short, deceptively ordinary Go function `FindAll()`:

```go
func FindAll() []P { // P = process data
    pss, err := ps.Processes()
    [...]
    found := make(chan P)
    limitCh := make(chan struct{}, concurrencyProcesses)

    for _, pr := range pss {
        limitCh <- struct{}{}
        pr := pr
        go func() {
            defer func() { <-limitCh }()
            [... get a P with some error checking ...]
            found <- P
        }()
    }
    [...]

    var results []P
    for p := range found {
        results = append(results, p)
    }
    return results
}
```

The intent is textbook Go concurrency: the main goroutine iterates over process list `pss`, uses buffered channel `limitCh` of capacity `concurrencyProcesses` as a counting semaphore, acquires a token before spawning each worker goroutine via `go`, has each worker send its result `P` over unbuffered channel `found` and release its `limitCh` token in `defer`, and finally drains `found` via `for p := range found`.

As Chris Siebenmann diagnosed, the deadlock trap springs **whenever the number of processes exceeds `concurrencyProcesses`**: the main goroutine blocks at `limitCh <- struct{}{}` waiting for a token to be freed; each running worker goroutine cannot reach its `defer` (which frees a token from `limitCh`) until its send on unbuffered channel `found` succeeds; yet the sole reader of `found` is the very main goroutine blocked inside the spawn loop. Classic circular wait.

## 2. Pre-Modeling Plan: What to Omit and How to Reduce Go's Primitives

Before writing a line of spec, Wayne lays out four deliberate scope decisions:

1. **Minimal properties—rely on TLC's default deadlock checker**: Formal specs comprise "system behavior" and "properties." Since the goal here is purely deadlock detection, Wayne writes zero custom safety/liveness invariants (noting that production specs should still add type invariants and sanity checks) and relies directly on TLC's built-in deadlock checking.
2. **Choose PlusCal**: Because the Go snippet has sequential control flow and PlusCal is far more readable to newcomers than raw TLA+, Wayne chooses PlusCal despite anticipating minor impedance mismatch on unbuffered synchronous handshakes.
3. **Strip all business logic and non-essential semantics**:
   - Omit message payloads `P`, process inspection logic, and error handling ("start with the simplest spec that captures the behavior, adding details incrementally only as needed").
   - Omit `close(found)` and `range` semantics, replacing them with receiving a fixed `NumRoutines` items—since channel closing plays no role in this deadlock.
4. **Reduce `go` and `defer` to static PlusCal constructs**:
   - **Dynamic `go` spawning → fixed process pool + activation flags**: Because PlusCal requires declaring all processes statically, pre-declare `Routines == 1..NumRoutines` worker processes plus a boolean map `initialized = [w \in Routines |-> FALSE]`. Each worker begins with `await initialized[self]`, and the main process calls macro `go(routine)` setting `initialized[routine] := TRUE`.
   - **`defer` cleanup → trailing standalone label**: Simply place the token release under a separate label `B:` at the end of the worker process (noting that complex early-return error paths could be modeled faithfully using a PlusCal `procedure`).

## 3. Equivalent Modeling of Buffered and Unbuffered Channels

Channel encoding is the centerpiece and most reusable part of the spec, unified under two state variables:

```tla
variables
  channels = [limitCh |-> 0, found |-> {}];
  buffered = [limitCh |-> NumTokens];
  initialized = [w \in Routines |-> FALSE];
```

### 3.1 Buffered Channel: Collapsed to a Bounded Integer Counter

With payloads omitted, buffered channel `limitCh` needs only the count of occupied slots (initially `0`) bounded by `buffered[chan]`:

- Send (`send_buffered` macro): `await channels[chan] < buffered[chan]; channels[chan] := channels[chan] + 1;`
- Receive (buffered branch of `receive_channel` macro): `await channels[chan] > 0; channels[chan] := channels[chan] - 1;`

### 3.2 Unbuffered Channel: Two-Step Handshake Overcoming PlusCal's Single-Process Step Limit

An unbuffered channel demands a **synchronous rendezvous** between sender and receiver; either side blocks until the other arrives. Pure TLA+ can update both processes jointly in a single action, whereas PlusCal assumes each step belongs to one process—requiring explicit bookkeeping where one side registers as blocked and the other completes the pairing.

Wayne records **waiting state on the sender side** (`channels["found"]` holds the set of sender goroutine IDs currently blocked waiting for a receiver), anticipating Go's `select` idiom where one goroutine often reads across multiple unbuffered channels simultaneously. Unbuffered send is thus a two-label `procedure` (allowing interleavings between registration and completion):

```tla
procedure send_unbuffered(chan) begin
  DeclareSend:
    channels[chan] := channels[chan] \union {self};
  Send:
    await self \notin channels[chan];
    return;
end procedure
```

The matching unbuffered branch of `receive_channel` awaits a non-empty sender set and uses `with w \in channels[chan]` to nondeterministically remove one sender, unblocking it and completing the handshake. (Wayne notes in a footnote that PlusCal's `with` already blocks on an empty set, so the preceding `await channels[chan] /= {}` is purely for readability.)

### 3.3 Assembling Worker and Main Processes

With those primitives in place, the worker and main processes read almost line-for-line like the Go source:

```tla
process goroutine \in Routines
begin
  A:
    await initialized[self];
    call send_unbuffered("found");
  B:
    receive_channel("limitCh");
end process;

process main = 0
variables i = 1;
begin
  Main:
    while i <= NumRoutines do
      send_buffered("limitCh");
      go(i);
      i := i + 1;
    end while;
  Get:
    while i > 1 do
      i := i - 1;
      receive_channel("found");
    end while;
end process;
```

## 4. 7-Step Deadlock Reproduction and Verification of Three Candidate Fixes

Running TLC on tiny constants `NumRoutines = 3`, `NumTokens = 2` (reproducible via `tlacli check channels.tla --constant NumRoutines 3 --constant NumTokens 2 --model-value defaultInitValue`) hits the deadlock in just **7 states** with zero custom invariants:

1. **State 1**: Initial state (`limitCh = 0`, `found = {}`, `i = 1`); `main` at `Main`, all 3 workers waiting at `A`.
2. **States 2–3**: `main` loops twice, consuming both tokens (`limitCh = 2`), activating workers 1 and 2 (`initialized = <<TRUE, TRUE, FALSE>>`), then blocks inside `send_buffered` on iteration `i = 3` because `limitCh` is full.
3. **States 4–5**: Workers 1 and 2 pass `A`, call `send_unbuffered("found")`, and enter `DeclareSend`.
4. **States 6–7**: Workers 1 and 2 register themselves in `found` (`found = {1, 2}`) and block at `Send` waiting for a receiver. Now `main` is blocked at `Main` waiting for a token, workers 1 and 2 are blocked at `Send` waiting for a reader on `found`, and worker 3 is uninitialized—**all processes blocked; TLC reports deadlock**.

Wayne then tests all **three candidate fixes** proposed in Chris Siebenmann's original post inside the same PlusCal model:

| Fix | Go / Model Change | TLC Result & Engineering Note |
| :--- | :--- | :--- |
| Fix 1: Workers acquire tokens themselves | Move `write_buffered("limitCh")` out of `main`'s loop into `goroutine` at label `A:` (after `await initialized[self]`); `main` spawns all workers without blocking and enters `Get` to drain `found` | **Passes** |
| Fix 2: Release token before sending result | Swap the worker steps: `receive_channel("limitCh")` at `A:`, then `send_unbuffered("found")` at `B:` | **Passes** (though in real Go with error returns, keeping token release in `defer` is simpler and less error-prone) |
| Fix 3: Move spawn loop into its own goroutine | Add process `for_loop = -1` (adding `-1` to `initialized`); `main = 0` simply calls `go(-1)` at `Main:` and proceeds directly to `Get:` to consume `found` concurrently | **Passes** |

## 5. Cost Accounting and Tool-Fit Reflection: TLA+ vs. Spin

Wayne ends with a candid engineering balance sheet:

- **Effort vs. payoff**: ~**75 lines** of spec checked ~**20 lines** of Go, and over half of those 75 lines were reusable channel-modeling primitives. Subtracting the channel template, the spec is roughly the same length as the code (acknowledging real specs grow larger once sanity invariants are added). Spending roughly code-sized effort to catch a production deadlock before shipping is an easy win.
- **Honest tool-fit reflection—TLA+ may not be ideal for Go channels**: Even as a TLA+ educator, Wayne openly points out that **Spin** aligns far more naturally with Go's semantics, offering channels as native first-class data types. He also cites a cautionary historical fact: **the Go runtime scheduler itself once maintained a Spin specification, which was later removed after falling out of sync with the codebase** (linking Damian Gryski's Spin solution `findall.pml` to this exact bug for comparison).

## 6. Engineering Takeaways for Reverse-Modeling Legacy Systems

1. **Language concurrency primitives admit clean, language-agnostic reduction templates**: Dynamic thread/goroutine spawning reduces to a bounded process pool + activation map; `defer` reduces to a trailing label; buffered semaphores reduce to bounded counters; unbuffered handshakes reduce to sender-registration sets + nondeterministic removal. No runtime scheduler internals are needed to reproduce real deadlocks faithfully.
2. **Tiny constants + default deadlock checking offer an ultra-low-friction bug finder**: Once blocking guards (`await`) are faithful and free of spurious environment actions, $N=3, C=2$ runs near-instantaneously, catches real production deadlocks in 7 steps without custom invariants, and compares candidate fixes side-by-side.
3. **Beware spec-code drift when mirroring source mechanically**: The history of Go's abandoned scheduler Spin model is a timely reminder that concurrency slicing on legacy systems succeeds best when used to **clarify protocols, verify critical changes, and diagnose elusive bugs**—not to maintain a permanently drifting 1-to-1 shadow of an entire runtime codebase.
