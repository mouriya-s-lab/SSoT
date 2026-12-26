# Event-B Closed-System Modeling: Controlling Cars on a Bridge and Refinement, Decomposition, and Instantiation of Discrete Systems

> Authors: Jean-Raymond Abrial; Stefan Hallerstede (co-author of the 2007 paper)
> Source: *Modeling in Event-B: System and Software Engineering*, Cambridge University Press (2010), Ch. 2 "Controlling Cars on a Bridge", DOI: `10.1017/CBO9781139195881`; foundational paper: J.-R. Abrial & S. Hallerstede, *Refinement, Decomposition, and Instantiation of Discrete Models: Application to Event-B*, *Fundamenta Informaticae* 77(1–2), pp. 1–28 (2007), ACM DL: `10.5555/2366448.2366450`
> Type: Technical reading notes (original copyright belongs to the authors/publishers)

These notes synthesize the **closed-system modeling** principle established in Chapter 2 ("Controlling Cars on a Bridge") of Jean-Raymond Abrial's *Modeling in Event-B: System and Software Engineering* (2010), together with the foundational scaling architecture presented by Abrial and Stefan Hallerstede in *Refinement, Decomposition, and Instantiation of Discrete Models: Application to Event-B* (2007). Together they lay out the complete arc from a single closed abstract model through proof-driven stepwise refinement to decomposition and generic reuse.

These two works specifically answer three questions:
- Why formal modeling must never model an "open software controller" in isolation, and must instead enclose the controller, its physical/external environment, and its interface channels inside one mathematical model;
- How the "Controlling Cars on a Bridge" development progresses from initial model `m0` through three refinements (`m1` → `m2` → `m3`) to unfold capacity bounds, a one-lane bridge, traffic lights, starvation-preventing variants, and the closed feedback loop between physical sensors and the controller's in-memory copies;
- How Event-B manages large discrete systems via proof obligations, shared-variable/shared-event decomposition, and generic instantiation while preserving global safety invariants.

## 1. The Closed-System Modeling Axiom: Why Environment and System Belong in One Universe

When confronting an embedded or interactive control system, a programmer's instinct is to model only the "software controller that will eventually be coded", treating external inputs as arbitrary arriving events. Abrial rejects this open-system reflex at the start of Chapter 2, stating Event-B's central methodological axiom: **build a closed model**.

A closed model is a joint discrete state-machine simulation of the **software controller**, the **external physical/business environment**, and the **communication interfaces (sensors and actuators)** linking them. Closure is mandatory for three inescapable reasons:

1. **Core safety invariants are stated over the environment**: what the system must genuinely guarantee (e.g., "total cars on the bridge and island never exceed $d$", "cars never travel both ways simultaneously on the one-lane bridge") are properties of physical cars in the world, not integers in controller RAM.
2. **A controller cannot ensure safety without explicit environment assumptions**: software guarantees physical safety only under explicit domain assumptions (e.g., "drivers obey red lights", "sensors trigger reliably when cars pass") and by acting back on the environment through actuators (traffic lights).
3. **Invariants must withstand both controller and environment events**: only by placing controller events and autonomous environment events inside the same model—and proving invariant preservation for *both* sides—can we confirm before coding that "control logic + environment assumptions" actually closes the safety loop.

Accordingly, before writing any model, Abrial mandates a three-way requirements taxonomy used as a traceability checklist across refinements:
- **Functional requirements (FUN)**: macro-level goals of the system (regulate traffic between mainland and island, cap total vehicles, enforce one-way traffic on the bridge);
- **Environment assumptions (ENV)**: given physical laws and external agent rules (the bridge is one-lane; drivers respect traffic lights);
- **Equipment requirements (EQP)**: hardware interface between controller and environment (red/green traffic lights at both ends; vehicle detection sensors at entrances and exits).

## 2. Four-Layer Refinement of Cars on a Bridge: From One Counter to a Closed Hardware–Software Feedback Loop

Rather than dumping sensors, traffic lights, and registers into the first draft, Abrial introduces complexity gradually via an initial model `m0` plus three proof-driven refinements (`m1`–`m3`):

| Model Layer | Added Modeling Perspective | Core State Variables | Key Safety Invariants / Convergence Mechanisms |
|---|---|---|---|
| `m0` (initial abstraction) | Ignore bridge and hardware; treat bridge + island as one black box | $n$ (total cars on bridge and island), constant $d > 0$ | $n \le d$; events `ML_out`, `ML_in`; deadlock-freedom proved |
| `m1` (1st refinement) | Introduce the one-lane bridge and spatial zones | $a$ (on bridge to island), $b$ (on island), $c$ (on bridge to mainland) | Gluing invariant $a+b+c=n$; one-way exclusion $a=0 \lor c=0$; new events `IL_in`/`IL_out` proved convergent via variant |
| `m2` (2nd refinement) | Introduce traffic-light actuators; drivers observe lights | Traffic lights `ml_tl`, `il_tl`; passage flags `ml_pass`, `il_pass` | Green light guarded by capacity and opposite-lane emptiness; variant over `ml_pass`/`il_pass` prevents livelock/starvation from endless light flipping |
| `m3` (3rd refinement) | Strictly separate physical ground truth from controller memory | Physical counts $A, B, C$, four sensors `*_SR`; software copies $a, b, c$ and four processing flags `*_10` | Sensor presence invariants + conditional gluing invariants linking $(A, B, C)$ and $(a, b, c)$ across async sensor lag |

### 1. Initial Abstract Model `m0`: Locking Down the Top-Level Capacity Invariant

The top abstraction omits the bridge, lights, and sensors entirely, retaining only constant $d \in \mathbb{N}_1$, single variable $n \in \mathbb{N}$, invariant $n \le d$, and two events:
- `ML_out` (car leaves mainland for bridge/island): guard $n < d$, action $n := n + 1$;
- `ML_in` (car returns from bridge/island to mainland): guard $0 < n$, action $n := n - 1$.

Because $d > 0$, the disjunction of guards $n < d \lor 0 < n$ is always true, proving both **invariant preservation** and **deadlock freedom** at the very top level.

### 2. First Refinement `m1`: Unfolding the Narrow Bridge and One-Way Exclusion

`m1` introduces the physical bridge, refining $n$ into $a$ (on bridge toward island), $b$ (on island), and $c$ (on bridge toward mainland) via the **gluing invariant** $a + b + c = n$, while adding one-way mutual exclusion:

$$a = 0 \lor c = 0$$

`ML_out`'s guard strengthens to $a + b < d \land c = 0$ (action $a := a + 1$), `ML_in`'s guard strengthens to $0 < c$ (action $c := c - 1$), and two new events invisible to `m0` (leaving $n$ unchanged) are added: `IL_in` (entering island: $0 < a \to a := a - 1, b := b + 1$) and `IL_out` (leaving island onto bridge: $0 < b \land a = 0 \to b := b - 1, c := c + 1$). To prevent these new events from executing forever (divergence / livelock), Abrial supplies a natural-number **variant** (e.g., $2a + b$) and proves every new event strictly decreases it, guaranteeing convergence.

### 3. Second Refinement `m2`: Introducing Traffic Lights and an Anti-Starvation Variant

Real drivers cannot read global counters $a, b, c$; they see only traffic lights at each end. `m2` introduces mainland and island traffic lights `ml_tl`, `il_tl` $\in \{\text{red}, \text{green}\}$:
- **Environment/driver events** (`ML_out`, `IL_out`): guards switch to checking the local green light (encoding environment assumption ENV that drivers enter only on green);
- **Controller light events** (`ML_tl_green`, `IL_tl_green`, etc.): turn green only when capacity and opposite-direction clearance permit, and flip red once the last permitted car enters.

Proof obligations immediately expose a deep liveness bug: without further constraint, the controller could toggle the mainland and island lights back and forth indefinitely without letting a single car cross (divergence / starvation). Abrial therefore adds binary passage flags `ml_pass`, `il_pass` $\in \{0, 1\}$, requiring at least one car to pass before yielding green to the opposite side, and proves convergence using a variant built on `ml_pass + il_pass`.

### 4. Third Refinement `m3`: Complete Separation of Physical World and Controller Software

Up through `m2`, the controller could still read exact vehicle counts instantaneously. `m3` takes the decisive closed-system step of splitting physical ground truth from software memory:
- **Environment physical state**: uppercase variables $A, B, C$ track true physical car counts; four physical sensor variables `ML_OUT_SR`, `ML_IN_SR`, `IL_OUT_SR`, `IL_IN_SR` $\in \{\text{on}, \text{off}\}$ are triggered by actual car passages (constrained by physical invariants such as `ML_IN_SR = on => C > 0`).
- **Controller internal state**: lowercase variables $a, b, c$ become the controller's local cached copies; four processing flags `ml_out_10`, `ml_in_10`, `il_out_10`, `il_in_10` track whether the controller has read and processed each pending sensor input.
- **Gluing invariants across asynchronous lag**: because physical passage and controller ingestion are asynchronous, physical truth and software copies are linked by conditional gluing invariants—for example, once both endpoints' input signals have been processed:

$$\text{il\_in\_10} = \text{TRUE} \land \text{ml\_out\_10} = \text{TRUE} \implies A = a$$

while whenever a sensor signal is still in flight, the discrepancy is bounded precisely to $A = a + 1$ or $A = a - 1$. Environment (cars obeying lights and tripping sensors) and controller (reading sensors, updating local copies, switching lights) now form a complete, self-contained closed feedback loop.

## 3. Scaling to Large Systems: Refinement, Decomposition, and Generic Instantiation (2007)

In their 2007 paper *Refinement, Decomposition, and Instantiation of Discrete Models: Application to Event-B*, Abrial and Hallerstede establish three structural pillars for scaling closed-system modeling to large discrete systems:

1. **Proof-driven stepwise refinement**: decomposes verification into small proof obligations discharged mechanically by theorem provers (e.g., Rodin)—invariant preservation, guard strengthening, action simulation, convergence variants for new events, and relative deadlock freedom. Core safety invariants are locked at the minimal top layer and mathematically preserved downward.
2. **Correctness-preserving model decomposition**: once a single closed model refines to encompass multiple subsystems (controllers, physical plants, communication channels) and grows large, Event-B splits it into sub-models that can be refined independently without re-proving global invariants. Two complementary styles are formalized:
   - **Shared-variable decomposition**: partitions events across sub-models communicating via shared state variables; each sub-model introduces abstract external events representing partner updates while keeping shared variables fixed during independent refinement;
   - **Shared-event decomposition**: partitions state variables into disjoint sets across sub-models that interact solely through synchronized shared events—naturally matching distributed message passing and hardware–software boundaries.
3. **Generic instantiation**: packages an entire verified refinement chain parameterized by abstract carrier sets, constants, and axioms (a *Context*) as a reusable template; instantiating it with concrete sets and constants requires discharging the context axioms once to inherit all proved theorems without re-proof.

## 4. Methodological Implications for Local Slicing and Closed-World Modeling

Abrial's closed-system paradigm sets three core guidelines for behavioral slicing:

1. **Never model an open controller in isolation**: any slice intended to verify externally observable safety invariants must enclose the core logic under test, autonomous environment events, and interface channels inside a single closed model so invariants face transitions from both sides.
2. **Strictly separate external ground truth from local knowledge copies**: under asynchronous sensing, network delay, or in-flight messages, never let a component peek directly at global ground truth; model explicit in-flight state and boundary gluing invariants bounding stale local perception.
3. **Use proof obligations to audit slice boundaries**: if a core safety invariant fails to close under environment events, the cut is wrong—either an essential sensing/feedback channel (environment assumption ENV) was omitted, or the slice cut right through the middle of an internal implementation pipeline where end-to-end safety cannot be stated in boundary vocabulary.
