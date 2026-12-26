# Dissecting a Real glibc Condition Variable Bug with TLA+: Dimensionality Reduction of Legacy Concurrency Primitives and Patch Falsification

These notes synthesize Malte Skarupke's *Probably Dance* engineering post *"Using TLA+ in the Real World to Understand a Glibc Bug"* (October 31, 2020, https://probablydance.com/2020/10/31/using-tla-in-the-real-world-to-understand-a-glibc-bug/). Skarupke specializes in low-level concurrency and synchronization primitives and had previously verified custom mutexes and condition variables with TLA+. Here, he recounts hand-modeling a notoriously obscure, high-impact condition variable implementation from the GNU C Library (`glibc`) in PlusCal/TLA+, aggressively reducing its dimensionality right at TLC's computational frontier. The resulting model not only reproduced a rare production lost-wakeup deadlock in a minimal 209-step counterexample, it also exposed why a community workaround patch only worked "by accident," used counterfactual ablation ("delete a branch and see what TLC breaks") to recover the true purpose of obscure legacy code, and led to a much cleaner fix. This case study answers four concrete questions: how to strip peripheral C features and collapse kernel primitives into minimal substitutes; why monotonic counters and state explosion are the primary enemies of legacy concurrency modeling, and which four reductions shrank an overnight non-terminating run down to 13 minutes; how a bounded producer-consumer harness plus temporal liveness properties catch lost-wakeup deadlocks; and how TLA+ falsifies ad-hoc patches and empowers safe deletion of defensive legacy branches.

## 1. Legacy System Context and the Lost-Wakeup Bug

The target defect lives in `glibc`'s POSIX condition variable (`pthread_cond_t`): under rare thread interleavings, `pthread_cond_signal()` silently does nothing, failing to wake a sleeping waiter and easily triggering a full system deadlock (e.g., thread A signals and then waits for thread B, stalling forever).

This primitive sits at the bedrock of the software stack: C and C++ standard libraries wrap it directly, and comments on the bug report noted impacts across at least the .NET Core, Python, and OCaml runtimes. Although reported in April of that year (and hit earlier), progress had stalled: the C implementation was notoriously dense, the failure mechanism elusive, and an early community workaround simply switched to `pthread_cond_broadcast()`—a heavy, undesirable performance hammer.

Skarupke's motivation for TLA+ was purely pragmatic: unlike theorem provers requiring manual mathematical proofs, TLC exhaustively explores reachable execution paths and produces the shortest counterexample whenever an assertion fails, while PlusCal's imperative syntax maps naturally to C. Better still, bugs like this lurk for years before surfacing; once reliably reproduced inside a model, candidate fixes can be stress-tested cheaply without risking a subtle replacement race that would take another few years to notice.

## 2. Warm-Up: Layered Modeling from Spinlocks and Futexes to a Simple Condition Variable

Before tackling `glibc`, Skarupke builds three foundational concurrency primitives from scratch in PlusCal, establishing the abstraction techniques he will later apply to legacy C code.

### 2.1 Spinlocks and PlusCal Atomicity Boundaries

Starting with an atomic-`exchange` spinlock (`bad_spinlock`), he introduces core PlusCal modeling conventions:

- **Labels delimit atomicity**: Every statement between two PlusCal labels executes atomically; an empty label like `cs: skip;` models spending an arbitrary duration inside a critical section.
- **Fair processes and local fairness exemptions**: `fair process` assumes threads do not halt forever inside a critical section, while a minus sign on a label outside the critical section (`loop:-`) allows a thread to stop permanently (never requesting the lock again) without breaking liveness for others.
- **Paired safety and liveness assertions**: Invariant `MutualExclusion` ensures no two processes occupy `cs` simultaneously, while temporal property `DeadlockFreedom` (`(pc[i] = "exchange") ~> (\E j \in Proc : pc[j] = "cs")`) guarantees that whenever any process tries to lock, some process eventually enters the critical section. With 2 processes, TLC checks all 36 distinct states instantly.

### 2.2 Collapsing Kernel Futexes Into 3 Lines of Set Operations

Spinlocks burn CPU instead of sleeping; `glibc` relies on Linux's `futex` ("compare-and-wait" and "wake"). After presenting a 3-state (`unlocked = 0`, `locked = 1`, `sleeper = 2`) C++ `futex_mutex`, Skarupke demonstrates his first core abstraction principle:

**Because we are verifying synchronization primitives built *on top of* futex—not verifying the Linux kernel's futex implementation—never copy kernel hash tables or pointer queues.** In PlusCal, the entire kernel futex collapses into two variables: an integer `futex_state` and a set of sleeping threads `futex_sleepers`:

- `futex_wait(val)` exploits inter-label atomicity to compare `futex_state /= val` and insert `self` into `futex_sleepers` in one atomic step, followed by PlusCal's `await ~ (self \in futex_sleepers)` to block until removed.
- `futex_wake_all()` is a one-liner: `futex_sleepers := {}`.
- `futex_wake_single()` uses `with (x \in futex_sleepers)` to nondeterministically remove any single sleeper, forcing TLC to check every possible wakeup choice.

Even on this minimal `futex_mutex`, state-space explosion hits rapidly:

| Processes | Distinct States | TLC Runtime |
| :--- | :--- | :--- |
| 2 | 213 | 1 s |
| 3 | 7,013 | 3 s |
| 4 | 174,233 | 48 s |
| 5 | 3,850,245 | 38 m 16 s |

### 2.3 Simple Condition Variable and Bounded Closed-Loop Test Harness

Next, Skarupke models a simple `futex_condition_variable` (inspired by LocklessInc) using one additional futex and a monotonic version counter `state`. This immediately exposes the classic trap of legacy concurrency modeling: **unbounded monotonic counters**. Incrementing `state := state + 1` on every `cv_signal()` yields an infinite state space; wrapping modulo 16 causes TLC to report unrealistic ABA false counterexamples (which in reality would require 4 billion `notify` calls during a single `wait`).

To close the system cleanly, he builds a **bounded producer-consumer test harness (`GeneratorProc` and `WorkerProc`)**:

- `GeneratorProc` loops a fixed `MaxNumLoops` times—each iteration executing *lock → increment `work_to_do` and `num_work_started` → unlock → `cv_signal()`*—then adds itself to `all_done` and issues a final `cv_broadcast()`.
- `WorkerProc` executes *lock → loop `cv_wait()` while `work_to_do = 0 /\ all_done /= GeneratorProcs` → take work or exit → unlock → increment `work_done`*.

Three temporal liveness properties validate the closed model:

- `WorkGetsTaken`: `work_to_do > 0 ~> work_to_do = 0` (pending work is eventually picked up—immediately violated by a lost wakeup);
- `WorkGetsDone`: `<>(num_work_started = work_done)` (no work item is dropped);
- `AllFinish`: `all_done = GeneratorProcs ~> (\A i \in (WorkerProcs \union GeneratorProcs) : pc[i] = "Done")` (the shutdown broadcast wakes all workers to exit cleanly).

Even for this toy condition variable, 2 producers, 2 consumers, and 2 signals per producer exceeded 16 million states (aborted after >2 hours); enabling symmetry reduction separately on worker and generator sets brought it down to 7,158,146 states in 50 m 24 s. (A reader comment by Markus later noted that per *Specifying Systems*, symmetry reduction is unsound under liveness checking.)

## 3. Confronting Legacy `glibc`: Historical Baggage and Four Dimensionality-Reduction Cuts

Moving to the real `glibc` implementation dramatically ramps up complexity. In 2016, `glibc` completely rewrote `pthread_cond_t` because the older design (which even required Linux to add `FUTEX_CMP_REQUEUE`) suffered from "stolen wakeups"—a late-arriving `wait()` stealing a signal that had already completed earlier, leaving an earlier sleeper stranded forever.

To guarantee a `wait()` can never consume a previously finished `signal()`, the rewritten `glibc` introduced an intricate dual-group rotation scheme using **6 futexes** (7 including the external mutex):

- Sleepers are partitioned into two alternating groups `g1` and `g2`: `signal()` always wakes threads in `g1`, while `wait()` places new sleepers in `g2`; once `g1` empties, the next `signal()` invokes `condvar_quiesce_and_switch_g1` to swap the roles of `g1` and `g2`.
- Because Linux futexes cannot query how many threads are sleeping in a queue, `glibc` maintains at least four separate counters: `wrefs` (waiting thread reference count), `g_refs` (per-group sleeper references), `g_size` (a second per-group sleeper count), and `g_signals` (per-group available wakeup quota), plus sequence counter `wseq`.
- The hazard lurks on group-slot aliasing: if a slow sleeper wakes after another thread calls `pthread_cond_signal()` twice and rotates `g1`/`g2` back onto the same slot, the stale waiter may appear to belong to the newer group, triggering an obscure "detect and undo stolen signal" repair branch—where the bug actually resides.

Confronted with dense C code, Skarupke executed two rounds of ruthless pruning.

### Round 1: Strip Features Orthogonal to Core Synchronization

First, he deleted every C implementation feature unnecessary to reproduce the bug:

- Timeouts and inter-process shared-memory support;
- Thread cancellation;
- Spin-wait optimizations;
- All C11 memory-ordering annotations;
- Miscellaneous instrumentation such as `LIBC_PROBE`.

Even after this strip, the core C logic remained hefty. Skarupke translated it nearly 1-to-1 into PlusCal (inlining small helpers and passing `condvar_quiesce_and_switch_g1`'s return value via a global variable). A test run with 1 producer, 2 consumers, and 2 signals completed in under an hour with no errors—because triggering the wrap-around steal-repair branch requires closing both groups and issuing at least a third signal. Bumping the loop count to 3 caused state explosion that failed to finish overnight.

### Round 2: Four Exponential Cuts Inspired by Lamport's Abstraction Principle

Recalling Leslie Lamport's recurring lesson in the TLA+ video course—"abstract away everything you are not currently verifying"—Skarupke made four surgical cuts:

1. **Minimal kernel-primitive substitutes**: Keep the 3-line set-based `futex` abstraction instead of modeling kernel wait queues.
2. **Replace both locks with minimal spinlocks**: Replace not only the external mutex, but also `glibc`'s internal bitfield lock (`condvar_acquire_lock()` / `condvar_release_lock()`, packed into 2 bits of another field) with simple spinlocks—explicitly **assuming lock correctness** instead of burning states exploring lock internals.
3. **Eliminate counters and collapse integers to booleans**: Delete `num_work_started` and compress `work_done` from an integer counter to a boolean while retaining nearly equivalent assertion power.
4. **Coalesce non-essential PlusCal labels**: Audit every line and remove redundant labels without altering real concurrency semantics—because every extra label forces TLC to explore all peer interleavings at that point, multiplying work exponentially.

Just as the slowdown was exponential, the speedup was exponential: 3 signals dropped from "won't finish overnight" to **13 minutes**. Still, 3 signals did not trigger the defect; reproducing it required **4 `signal()` calls**. Now within reach, the 4-signal run completed in **1 hour 5 minutes**, yielding a **209-step shortest counterexample** ending with both worker threads permanently asleep on the condition variable while unconsumed work sat in the queue.

## 4. Tracing the 209-Step Counterexample, Falsifying the Workaround, and Ablative Simplification

### 4.1 Reconstructing the 209-Step Deadlock Chain

By manually tabulating the 209-step trace across threads, Skarupke pinned down the exact failure sequence:

1. The producer queues work; Worker 1 immediately grabs and finishes it, then re-enters `cv_wait()` (setting `wrefs = 8`, joining group `g = 0`) just before the producer issues its first delayed `cv_signal()`.
2. Worker 1 has not yet slept on the futex, so it consumes the late signal on the spot and takes the early-out path; meanwhile, Worker 2 enters `cv_wait()` into group `g = 1`.
3. Before Worker 1 fully exits `cv_wait()`, the producer and Worker 2 complete two more full produce/consume rounds, rotating the active group from 0 → 1 → 0—still with **zero threads actually sleeping on any futex**.
4. Slow Worker 1 now reaches the tail of `cv_wait()` and enters the rare "undo steal" branch (commented in `glibc` as: *"We consumed a signal but we could have consumed from a more recent group that aliased with ours due to being in the same group slot."*). Believing it stole a newer group's signal, Worker 1 increments `g_signals[0]` to 2 and calls `futex_wake()`.
5. At that exact instant, the producer is partway through `quiesce_and_switch_g1()`, having just set `g_size[0]` to 2 (believing two threads are sleeping in group 0). Worker 2 immediately consumes Worker 1's refunded `g_signals[0]` signal and exits `cv_wait()` without sleeping—permanently desynchronizing `g_size[0]`'s ledger from actual sleepers.
6. The producer wakes Worker 1 and decrements `g_size[0]` to 1; both workers re-enter `cv_wait()` and for the *first time* actually sleep on `g_signals[1]`. When the producer posts new work and calls `cv_signal()`, seeing `g_size[0] > 0`, it skips switching groups and sends a wakeup to empty `g_signals[0]`, decrementing `g_size[0]` to 0. Both workers sleep forever in `g_signals[1]`: complete deadlock.

### 4.2 Testing Community Patches: "Fixed, But for Completely the Wrong Reason"

With a reliable reproducer in hand, Skarupke immediately tested two candidate fixes in TLA+:

- **The bug tracker's `cv_broadcast()` workaround**: Replacing the steal-undo code with `cv_broadcast()` made TLC pass cleanly. Yet the trace exposed a flaw in the patch author's explanation: they assumed broadcast fixed the bug by "spuriously waking all waiters," whereas at the moment corruption occurred **no threads were waiting at all**. It worked solely because `cv_broadcast()` incidentally reset internal condition-variable state—pointing toward far cheaper state-reset fixes.
- **Calling `cv_signal()` directly in the steal branch**: Suspecting the buggy undo-steal block was a broken reimplementation of `cv_signal()`, Skarupke substituted `cv_signal()` directly—and TLC proved the deadlock occurred even faster.

### 4.3 Counterfactual Ablation: Deleting Legacy Code to Expose Its True Purpose

To understand why the obscure "potential steal" branch existed in the first place, Skarupke ran an experiment nobody would dare run blind in production C: **delete the entire steal-handling branch and let TLC crash into the wall.**

TLC immediately produced a **150-step deadlock trace**, laying the mystery bare: before attempting its `compare_exchange` early exit from `cv_wait()`, Worker 1 had not yet incremented `g_refs` (had not registered itself as a waiter). The producer therefore believed group 0 was empty, closed it, and rotated slots; later, Worker 1 acted as if "traveling forward from the past," issuing a belated decrement on the newly reused `g_signals[0]` that clobbered the value supposed to stop Worker 2 from sleeping in `futex_wait(g_signals[0], 0)`, stranding Worker 2 forever.

This trace both explained Georgy Kirichenko's bug-tracker proposal (packing group-generation bits into `g_signals` so stale-generation CAS fails) and inspired an even cleaner root fix: **register `g_refs` *before* attempting the early exit**, allowing `quiesce_and_switch_g1()`'s existing drain check to naturally block closing group 0 while Worker 1 is still in flight.

Applying this change in the model eliminated the deadlock completely—and allowed **deleting the entire "potential steal" special-case block altogether**. Better yet, moving `g_refs` placed its increment/decrement right alongside `wrefs`, revealing they were nearly redundant and opening the door to removing `wrefs` for extra performance (which Skarupke notes would require modeling `pthread_cond_destroy` first before recommending upstream).

## 5. Lessons and Limitations: Boundaries of Legacy-Code Modeling

Skarupke concludes with a balanced accounting of both the power and limits of TLA+ on ugly production code:

1. **State explosion and monotonic counters are the hardest ceiling**: The entire investigation hugged TLC's compute limits. Monotonic counters like `glibc`'s `wseq` and harness variable `work_to_do` are "poison" for explicit-state checking because TLC re-explores identical logical states under `wseq=4` and `wseq=6`.
2. **Long counterexample readability**: Parsing a 209-step trace was painful and required hand-drawing multi-column interleaving tables.
3. **CPU memory orderings lie outside the model**: PlusCal stays close enough to C for faithful back-translation, but TLA+ does not model weak hardware memory models—memory orderings must still be verified separately when porting fixes back to C/C++.
4. **The biggest unexpected dividend is confidence to delete legacy code**: Legacy systems accumulate defensive "just in case" branches nobody dares touch. Once core safety and liveness properties are encoded in a model, engineers can delete suspicious branches and let TLC immediately produce a minimal counterexample—turning fearless subtraction into an everyday engineering tool.
