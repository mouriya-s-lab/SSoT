# Can We Trust AI-Written Code? Gabriela Moreira on Quint, Formal Specifications, and Confidence Through Understanding

These reading notes are distilled from a 61-minute interview, *"Can We Trust AI-Written Code? Gabriela Moreira on Quint & Formal Methods,"* hosted by Kaivalya Apte. Guest Gabriela Moreira is co-creator of the formal specification language **Quint** and CEO of Quint. Originally from southern Brazil, she encountered formal methods late in university while working in industry on distributed systems, message queues, and databases. Convinced that academic formal methods solved real engineering problems but suffered from prohibitive usability barriers, she spent nearly five years developing Quint before spinning it out as an independent company (02:14–03:22). The interview was recorded in September around the beta launch of Quint Studio.

For engineers generating code with AI while struggling to know whether that code is actually right, Moreira lays out four core judgments: correctness must be defined in terms of **behavior**; specifications should be **executed**, not merely read; AI drives specification authoring cost near zero while leaving property definition hard; and the most urgent problem today is knowing what AI-generated tests actually cover. Timestamps refer to the original video.

![Interview split screen](../assets/can-we-trust-ai-written-code/can-we-trust-ai-written-code.blog.at-1525000ms.jpg)

*Figure: Split-screen frame titled "Can we trust the code AI writes?", featuring Gabriela Moreira (CEO, Quint) on the left and host Kaivalya Apte on the right; tags: Formal methods / AI / Software correctness (video 25:25).*

## "Claude Wrote 400 Tests for Me, and I Don't Trust Any of Them"

The episode cold-opens with Moreira's remark from 30:51: Claude wrote 400 tests for prototypes her team built with AI, and she had zero confidence in any of them. Inspecting the tests revealed trivial assertions checking irrelevant details, leaving her afraid to modify the software. Returning to the open-source Quint repository with hand-written tests felt dramatically safer. Her takeaway: the industry is rushing toward cutting-edge formal verification while losing trust in its foundational safety net—testing. That realization led her to step back and tackle test confidence first (30:51–31:36).

## What Does "Correct" Mean? From Type Systems to Behavior

Asked to define software correctness (03:26), Moreira starts with the formal method engineers already use every day: **type systems**. Type annotations form a specification checked automatically by a type checker—a lightweight, ubiquitous notion of correctness relative to types.

Higher-level correctness governs what a whole system can and cannot do (04:52). In Quint or TLA+, specifying a system means defining its **allowed behaviors** (anything outside is disallowed), checking whether the design stays within those bounds, and formulating **properties** over those behaviors.

![Correctness is about behavior](../assets/can-we-trust-ai-written-code/can-we-trust-ai-written-code.blog.at-319850ms.jpg)

*Figure: Title card "Correctness is about behavior": 01 Define allowed behavior; 02 Write properties; 03 Search for counterexamples. Footer: "Specifications make your assumptions explicit." (video 05:20)*

The truly hard part, she stresses, is **defining properties** (05:40). With AI, writing specification syntax in Quint or TLA+ has become nearly effortless. Yet deciding *which* properties matter remains difficult. Basic properties like "never crashes" or "tolerates up to $f$ crashes" are uncontroversial and valuable, but the hardest questions are domain-specific subtleties where engineers must stop and decide what the right behavior actually is (06:14–07:36).

## When AI Writes Code, Specs, and Tests, Where Does Human Judgment Sit?

Apte voices a common hesitation (07:38): if AI generates the code, the spec, and the tests, how can an engineer—who feels comfortable reading code but intimidated by formal specs—gain enough confidence to ship?

Moreira rejects the premise of blind trust in AI-generated artifacts (08:54)—even for formal proofs: *"AI wrote a proof; great—what did it prove?"* Confidence requires **understanding**, whether of code, specification, or behavior.

While engineers currently prefer reading code out of habit, a specification operates at a higher level of abstraction (09:36). Production functions interleave logging, performance optimizations, comments, and core logic in one scope; a specification strips away noise so the algorithm itself can be clearer to read once familiar.

More centrally, her answer is **executable behavior** (10:50). Traditional programming thrived on a tight loop—write, run, observe, refine—that prompt-driven code generation erodes. Instead of passively reading a specification, engineers should **run it** (11:46): simulate trajectories, observe behaviors, and ask targeted questions (*"Can this happen?"*). When the simulator returns a concrete counterexample—user logs in, clicks here, clicks there, reaches a bad outcome—a human recognizes instantly that the behavior is wrong.

![Don't just read it. Run it.](../assets/can-we-trust-ai-written-code/can-we-trust-ai-written-code.blog.at-721417ms.jpg)

*Figure: Title card "Don't just read it. Run it.": 01 Write a specification; 02 Simulate a behavior; 03 Ask "Can this happen?". Footer: "Explore outcomes, refine the model, repeat." (video 12:01)*

She connects this to behavior-driven frontend testing (12:22): frontends benefit from behavior modeling because users introduce huge nondeterminism (arbitrary clicks, logouts, multiple tabs). Distributed and concurrent systems face analogous nondeterminism from OS schedulers and networks, making behavior-driven validation equally vital in system cores.

## When Behaviors Multiply Beyond Human Intuition

Apte pushes back (13:44): a web page may have a hundred user actions, whereas a distributed system has millions of possible interleavings—how can we bridge that gap?

Moreira recalls teaching formal methods to undergraduates who lacked distributed-systems intuition (15:06): she used games (winning against every possible opponent move) as an analogy for protocols. One student then brought a frontend concurrency bug—two users open the same record, one deletes it while the other's stale page edits it—demonstrating that subtle nondeterminism appears even in everyday web apps, and the "right" outcome (error vs. overwrite) is a business decision.

For complex distributed failure modes, she advocates **combining techniques** (16:57): formal modeling alongside chaos engineering and deterministic simulation testing (citing Antithesis). Because every model omits some real-world complexity, a verified spec can still accompany buggy code. **Model-based testing** bridges the gap by generating traces from the model and replaying them against production code—hard in distributed systems without a deterministic simulation engine controlling the scheduler, which is why recent progress in deterministic simulation excites her (17:42–18:27).

## Choosing the Right Level of Abstraction

Asked how abstract a model should be without collapsing into code (19:27), Moreira first questions calling a spec a "simplified version" of code—it is more *abstract*, not necessarily simpler (19:56). Textbook guidance says to abstract trusted subroutines by their contracts (e.g., replace quicksort with *"takes an unsorted list, returns a sorted list"*).

Her real litmus test is sharper: **Is this model capable of catching the class of bugs I care about?** (21:12). Consider a fault-tolerant distributed system: production code never implements "randomly crash here," yet the model *must* explicitly construct the failure environment—up to $N$ crashing nodes, dropped message buffers, unresponsive peers. That entire **adversarial surface** (every way the external environment can attack or perturb the system) makes a good model look very different from code, and getting the adversarial surface right is decisive (21:46–22:42).

Executability also lets you sanity-check the model itself. Using two-phase commit (booking a flight and a hotel atomically, 22:53):

![Two bookings. One outcome.](../assets/can-we-trust-ai-written-code/can-we-trust-ai-written-code.blog.at-1400183ms.jpg)

*Figure: Title card "Two bookings. One outcome.": 01 Book flight; 02 Book hotel; 03 Either both succeed or neither does. Footer: "Safety: never end up with only one booking." (video 23:20)*

If a model passes safety immediately, be suspicious: first build a *broken* algorithm against the adversarial surface and verify the model actually catches the violation, then fix the algorithm (23:27–23:52). Equally, guard against **vacuity**: a do-nothing model that books neither flight nor hotel trivially satisfies safety, so always verify reachability witnesses proving that valid bookings actually occur (23:58–24:34).

## Why Quint Exists—and What It Solves Today

Quint was born out of TLA+ adoption friction (25:16). Even when a champion wrote a TLA+ model and caught real bugs, teammates resisted learning TLA+'s mathematical syntax and locked the spec in a drawer. Quint does not claim to beat TLA+ for mathematicians—one of Moreira's math-PhD students preferred TLA+ on exams—but targets software engineers with familiar programming-inspired syntax and developer tooling (26:39).

Tooling evolved around a simple observation (27:23): after writing their first spec, developers immediately ask *"How do I run it?"* TLA+ has no "run this file" command—only model checking. Building `quint run` as a random simulator revealed that **executable formal specifications alone** deliver immense value even before exhaustive verification (27:52–28:20).

Then AI arrived (28:20), simultaneously collapsing the cost of authoring specs toward zero and skyrocketing demand for ways to validate AI-written code. Her team experimented with specification-based "plan mode" (open-sourced as agent skills) and found its superpower was asking *better questions*—behavioral design questions instead of file-layout trivia. Yet the most urgent pain point remained: *How do I know if my code—and its 400 AI-generated tests—is ready to ship?*

That became **Quint Studio** (31:36): an approachable UI and MCP server that uses an agent to derive a formal model, runs your existing test suite, replays recorded test traces against the model, and pinpoints **behavioral coverage gaps**—important states or transitions your tests never exercised (31:58–32:46).

![What are your tests actually testing?](../assets/can-we-trust-ai-written-code/can-we-trust-ai-written-code.blog.at-1936883ms.jpg)

*Figure: Title card "What are your tests actually testing?": 01 Instrument the code; 02 Replay test traces against the model; 03 Surface missed behaviors. Footer: "Behavioral coverage puts test counts in context." (video 32:17)*

## Which Tests Count, and What If a Behavior Is Hard to Test?

Quint Studio instruments source code across *all* test types—unit, integration, behavioral, and end-to-end (33:36). In a banking example, instrumenting deposits, withdrawals, and transfers logs executed actions during the test run; replaying those traces against the Quint model checks conformance and surfaces untested scenarios, with a button to add targeted tests (33:40–34:44).

Some behaviors (like scheduler races) cannot be triggered without refactoring for testability—for example, injecting a controllable scheduler. Rather than guessing testability inside the model, the tool flags the missing scenario and recommends refactorings when needed (34:44–35:32).

## Fitting Into Daily Workflows: Behavioral Diffs

Asked how a database team new to formal methods should integrate Quint into CI/CD (35:34), Moreira frames everyday changes as **behavioral diffs** (36:26–37:40):
- **Refactoring / performance optimization**: preserve all existing behavior;
- **New feature**: confirm new behaviors are valid;
- **Bug fix**: remove the bad behavior while preserving good behaviors.

To diff behavior, you first need a **baseline** (37:40): check out `HEAD`, generate a Quint spec for the target module, audit and strengthen existing tests (the classic legacy-code rule—"test the living daylights out of it before changing it"—which applies directly to inherited AI-generated code, 37:58–38:48).

Once code and spec are coupled in CI via instrumented test replay, modifying code without updating the spec triggers a divergence check (39:17–40:56): unintended behavior changes during a refactor are caught immediately, while intentional changes prompt updating the spec—keeping specifications continuously synchronized as living documentation.

![Keep the specification in the loop](../assets/can-we-trust-ai-written-code/can-we-trust-ai-written-code.blog.at-2380683ms.jpg)

*Figure: Title card "Keep the specification in the loop": 01 Change the code; 02 Replay tests against the spec; 03 Review any behavioral diff. Footer: "A refactor should preserve intended behavior." (video 39:41)*

## Defining Behavior and Choosing Scope

Formally, a **behavior** is a sequence of states starting from an initial state—a path traced through a state machine (41:31–42:08). In a two-thread mutex example (42:14), valid behaviors interleave Thread A acquiring, Thread B waiting, A releasing, and B acquiring; a disallowed behavior has both A and B holding the lock simultaneously.

![One lock. Two threads.](../assets/can-we-trust-ai-written-code/can-we-trust-ai-written-code.blog.at-2562850ms.jpg)

*Figure: Title card "One lock. Two threads.": 01 Thread A holds the lock; 02 Thread B waits; 03 A releases, B acquires. Footer: "Invariant: A and B never hold the lock at the same time." (video 42:43)*

How wide should a behavior's boundary be? (43:13) Just wide enough to capture the target adversarial surface and hazards—no wider (44:23–45:07). Modeling an entire codebase as one giant state machine is useless; instead, scan the codebase to isolate bounded, high-value state machines (e.g., an e-commerce shopping cart plus inventory mutex under concurrent checkouts, 45:07–46:30).

## The Hardest Challenge Is Selling "Understanding"

Rather than technical limits, Moreira highlights two human challenges (47:45–50:06):
1. **A shifting SDLC**: When writing code is cheap, design and implementation blur together, making the ideal entry point for specifications a moving target.
2. **The checkmark fallacy**: Engineers want a black-box tool that outputs "PASS" so they can stop thinking. Moreira rejects confidence without understanding: *"Use Quint not because it proves your software right, but because it helps you understand what your software and your tests actually do—and confidence comes from understanding."*

She illustrates this from her own work on Byzantine fault-tolerant consensus (50:27–51:40): mathematics proved divergence happens when too many nodes are Byzantine, yet running Quint's simulator to *watch* a concrete counterexample unfold gave her genuine comprehension. Responding to Apte's complaint that ad-hoc AI explanations hallucinate and lack consistency, she emphasizes the need for **reusable structured representations**—using formal behaviors as a consistent lens rather than one-off prose or disposable HTML charts (53:50–54:43).

![Confidence comes from understanding](../assets/can-we-trust-ai-written-code/can-we-trust-ai-written-code.blog.at-3675617ms.jpg)

*Figure: Closing card: "Confidence comes from understanding." Footer: Quint · Formal specifications · Better questions (video 1:01:16).*

## Real-World User Stories

Moreira shares three notable industrial cases (54:49–58:28):
- **Blockchain migration audit**: Catching a critical migration bug with Quint before launch, preventing an estimated multi-million-dollar loss (55:10).
- **Turso & SQLite**: While rewriting SQLite in Turso, an engineer independently modeled SQLite's behavior in Quint to lock down compatibility—and unexpectedly uncovered 10 bugs in SQLite itself, several fixed upstream (55:23–56:19).
- **OpenHands ("Quint told me no")**: Facing a recurring production race condition in a Kubernetes deployment, an OpenHands engineer used Quint's open-source LLM skills to model both the race and a deployed fix. Quint refuted the fix—and weeks later the production alert indeed recurred. After iterating on candidate fixes until Quint accepted one, the bug vanished permanently. Best of all, the engineer reported finally understanding a corner of Kubernetes code she had previously been unable to reason about (56:25–58:28).

## Getting Started

The Quint language and its LLM agent skills are fully open source on GitHub. Quint Studio packages the workflow into a local GUI and MCP server running alongside the user's own coding agent to generate specs, match test traces against models, and highlight missing behavioral coverage (59:12–1:00:42).
