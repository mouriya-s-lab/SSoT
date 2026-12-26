# A Primer on Formal Verification and TLA+: Why Model, How States and Time Work, and Safety vs. Liveness

These reading notes are distilled from Jack Vanlightly's blog post *"A primer on formal verification and TLA+"* (published October 9, 2023, https://jack-vanlightly.com/blog/2023/10/10/a-primer-on-formal-verification-and-tla). The original essay serves two goals: explaining why formal methods matter—especially for distributed systems—and introducing TLA+'s conceptual model of data, discrete time, and properties as a launchpad for deeper study. These notes cover why concurrent and distributed designs need formal models; the distinction between principles and properties; how variables, constants, actions, `Init`, and `Next` define a TLA+ specification; how the TLC model checker exhaustively searches state graphs; safety (invariants) versus liveness; running a clock specification in TLA+ Toolbox and VS Code; and how property-driven modeling transforms system documentation.

## Why Use TLA+ or Other Formal Verification Techniques

Designing concurrent and distributed systems is hard: engineers must balance competing demands—performance, scalability, fault tolerance, security, and resource cost—while tracking an intricate web of dependencies, interactions, and failure modes.

Formal modeling equips designers with a precise, unambiguous language to describe system behavior and structure, surfacing interactions that informal prose and mental models routinely miss. Rather than remaining abstract, a model makes a design concrete enough to probe and manipulate. Vanlightly views a formal model simultaneously as a **communication medium**, an **executable and verifiable diagramming tool**, and a **simulator** for probing behavior across scenarios.

### Properties vs. Principles

System designers rely on both **principles** and **properties**, which play complementary roles:

- **Principles** are qualitative architectural north stars that guide trade-offs but cannot be mechanically verified—for example, *"keep as many components decentralized and stateless as possible for resilience,"* or *"the system should self-heal rather than rely on manual intervention."*
- **Properties** are concrete, machine-checkable statements that a system either satisfies or violates—for example, *"the system remains available as long as at least one server is running,"* *"clients always read their own writes,"* or *"distributed deadlocks are eventually detected."*

Formal verification splits the work into two parts: a **formal model** of the system and the **properties** it must uphold. Bugs are uncovered by discovering behaviors that violate those properties.

### Proof vs. Model Checking

Properties can be verified in two main ways:
- **Mathematical proof** (rigorous and general, but labor-intensive);
- **Bounded model checking** (brute-force exploration of reachable interactions to flag violations).

Vanlightly primarily uses model checking because its effort-to-value ratio fits naturally into busy day-to-day engineering work.

## A Concise Guide to TLA+

A TLA+ specification models a system's **design**—what the system should do—rather than its implementation. Because clarity and shared understanding are primary goals, engineers pick an appropriate level of abstraction and omit optimizations and low-level plumbing.

Three core building blocks define behavior in TLA+:
- **Constants**: fixed parameters such as the set of participants or numeric thresholds;
- **Variables**: mutable system state such as stored data or whether each server is online or offline;
- **Actions**: state transitions that update variable values, such as sending/receiving a message or writing/deleting data.

### States, Steps, and Discrete Time

In TLA+, a **state** is an assignment of values to variables. For a 24-hour clock with variables `hour`, `minute`, and `second`, state `s1` might be `hour=10, minute=23, second=38` and state `s2` might be `hour=10, minute=23, second=39` (*Figure 1 in the original post*). Across a day, this clock has 86,400 unique states.

A **step** is a transition from one state to the next (`s1 -> s2`). Time in TLA+ is discrete—measured in states rather than continuous real time:

```
s1 -> s2 -> s3 -> s4 ... sN
```

The specification defines one or more initial states (`Init`) and actions (`Next`) that advance the system from each state to its successors.

### Properties: Safety and Liveness

Properties divide into two fundamental categories:

- **Safety** ("nothing bad ever happens"): Most commonly expressed as an **invariant**—a predicate that must hold in every reachable state (e.g., every item placed in a bag remains in the bag; a hole in the bag breaks the invariant immediately). Safety can also constrain transitions across consecutive states, such as *"a bag cannot transition directly from `FULL` to `RECYCLED` without first being `EMPTY`,"* or *"the clock in state `s+1` must be exactly one second ahead of state `s`."*
- **Liveness** ("something good eventually happens"): For instance, *"if Bob mails a postcard to Alice, Alice eventually receives it,"* or *"if items are continuously added to a bag, the bag eventually fills."* Dropping the postcard in transit—or items falling out through a hole as fast as they are added—violates liveness.

### Model Checking with TLC

TLA+ ships with two verification tools: the bounded model checker **TLC** and the proof assistant **TLAPS**. Vanlightly focuses on TLC for its practical ROI.

TLC performs a brute-force breadth-first search (BFS) over all reachable states. Because many specs have enormous or infinite state spaces, bounding the model's parameters is essential to make checking tractable.

### Example 1: Two Counters

Consider two counters where each step increments one counter by 1. Unbounded, the state space is infinite; capping each counter at 2 produces **9 unique states** (*Figure 2 in the original post*) and **6 distinct paths** through the state graph (*Figure 3*). In TLA+, each path is called a **behavior**.

The specification defines two constants—`C = {c1, c2}` and `Limit = 2`—and a single variable `counters` (a TLA+ **function**, equivalent to a dictionary/map whose key set is its `DOMAIN`). Initially both counters are `0`. Each step uses existential quantification (`\E`) to nondeterministically pick a counter below `Limit` and increment it.

Three TLA+ idioms tend to surprise programmers at first:
- `/\` denotes logical AND (like `&&`).
- A prime (`'`) denotes a variable's value in the *next* state; states are immutable, and next-state assignments are written as equalities (`=`).
- `EXCEPT` is shorthand for constructing an updated function identical to the previous one at every key except the specified one. Without `EXCEPT`, one writes the function explicitly:

```tla
counters' = [ctr \in C |->
                 IF ctr = c
                 THEN counters[c] + 1
                 ELSE counters[c]]
```

TLC evaluates `Init` and repeatedly applies `Next` until all 9 states are explored.

### Example 2: The 24-Hour Clock

The clock spec has three variables (`hour`, `minute`, `second`), starts at `00:00:00`, and has a `Next` formula with a single action `Tick` advancing the time by one second (*Figure 4 in the original post*).

### Bounding the State Space

The `hh:mm:ss` clock is naturally finite (86,400 states). Adding an unbounded date variable would make the state space infinite unless TLC is constrained to stop after a fixed number of days.

### States Form a Graph

A specification's state space is a directed graph whose vertices are states and whose edges are steps:

- **Standard Clock**: Each state has exactly one successor, forming a linear chain of **86,400 vertices** and **86,399 edges** (*Figure 5*). Single-threaded TLC explores it in **4 seconds** (mostly startup and parsing overhead).
- **JumpyClock**: Allowing the clock to skip forward to any later time of day (e.g., `10:37:00` to `10:37:02`, or `00:00:00` to `23:59:59`) leaves the vertex count unchanged at **86,400**, but explodes the edge count from **86,399** to **3,732,436,800** (*Figure 6*). Even with 8 worker threads, TLC takes **40 minutes** to finish.

`JumpyClock` replaces the deterministic `IF` logic with existential quantification (`\E`) over valid future `(hour, minute, second)` triples, and TLC exhaustively branches on every satisfying choice. Real distributed-system specs routinely span billions or trillions of states and can run for days.

### Writing Properties

For the two-counters example, we can state one safety invariant (all counters remain non-negative) and one liveness property (all counters eventually reach `Limit` and stay there):

```tla
AlwaysNonNegative == \A c \in C : counter[c] > -1
AllAtLimit == \A c \in C : counter[c] = Limit
EventuallyAllAtLimit == <>[]AllAtLimit
```

Here `<>` means "eventually" and `[]` means "always." While an invariant is evaluated on each individual state, liveness is evaluated over complete state sequences (**behaviors**, also called **histories** outside TLA+): a single state alone cannot falsify liveness because future transitions might still fulfill it. Whenever TLC finds a state violating an invariant or a behavior violating a temporal property, it halts and prints the **error trace** leading to the failure.

### Running the Clock Spec in TLA+ Toolbox

1. Download `Clock.tla` (from the linked GitHub Gist).
2. In TLA+ Toolbox, open **File -> Open Spec -> Add New Spec** and select `Clock.tla`.
3. Choose **TLC Model Checker -> New Model** and name the model.
4. Click the green Run button; TLC explores all 86,400 distinct states.

To observe an invariant violation, add:

```tla
SillyInvariant == second /= 30
```

Register `SillyInvariant` under **Invariants** in Model Overview and re-run. TLC reports `Invariant SillyInvariant is violated` and prints a 31-state error trace reaching `second = 30`. Although many developers find Toolbox clunky, Vanlightly still prefers its error-trace viewer.

### Running the Clock Spec in VS Code

Install the VS Code TLA+ extension (`alygin.vscode-tlaplus`) and create a `Clock.cfg` configuration file:

```tla
\* CONSTANTS

INIT Init
NEXT Next

\* PROPERTY
\* Uncomment the previous line and add property names

\* INVARIANT
\* Uncomment the previous line and add invariant names
```

Right-click inside `Clock.tla` and select *Check Model with TLC*. Adding `SillyInvariant` under `INVARIANT` in `Clock.cfg` reproduces the exact same violation, with a smoother editing experience and a built-in debugger.

### When to Use TLA+

Vanlightly uses TLA+ when designing distributed systems, designing changes to existing distributed systems, or reverse-engineering poorly documented distributed systems. He notes it also extends well beyond low-level protocols—to microservice coordination, business workflows, or security models (e.g., checking whether a malicious user can interleave order and cancellation actions to obtain free goods or duplicate refunds).

Conversely, he would skip TLA+ for a straightforward CRUD application backed by a database. The sweet spot is high-risk systems whose complexity stems from concurrency among multiple participants—a point captured well by Markus Kuppe's talk *"Weeks of debugging can save you hours of TLA+."*

### Further Reading

Vanlightly started with Leslie Lamport's YouTube TLA+ video course, then practiced while reading (and re-reading) *Specifying Systems*—spending roughly two weeks of evenings on his first non-trivial spec. He recommends Hillel Wayne's LearnTLA site as an approachable engineer-friendly starting point, Wayne's blog for fairness and liveness, and the welcoming TLA+ Google Group.

## Changing How You Think, Write, and Talk About Systems

As part of designing Apache Kafka's KIP-966, Vanlightly reverse-engineered Kafka's replication protocol into TLA+. Without a complete prose specification, he worked primarily from source code plus scattered KIPs, then layered on the proposed changes. Because the protocol had evolved organically over a decade, the resulting spec was the largest and most complex he had ever written.

Yet the most valuable artifact from the exercise turned out to be the prose protocol specification he wished had existed at the start. Because the TLA+ model was organized around explicit properties (such as *Leader Candidate Completeness* and *Replication Quorum Superset*), the English design document anchored every rule and mechanism directly to the safety properties it supports (*Figure 7 in the original post maps the dependency graph of Kafka's replication safety properties*).

Every property exists for a concrete reason: violating it breaks a promise the system makes to its users. Just as design patterns gave software engineering a shared vocabulary for code structure, explicit **properties** give teams a shared vocabulary to justify design decisions and guard against regressions over time—especially vital in open-source projects or high-turnover teams where tribal knowledge erodes.

These mental habits carry far beyond TLA+ itself, and accessible tools like Alloy and P allow practicing engineers to apply property- and principle-driven thinking without needing a dedicated formal-methods group.
