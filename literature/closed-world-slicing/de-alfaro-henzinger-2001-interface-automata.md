# Interface Automata: Optimistic Composition, Helpful Environments, and Two-Player Safety Games

> Authors: Luca de Alfaro, Thomas A. Henzinger
> Source: *Proceedings of the 8th European Software Engineering Conference / 9th ACM SIGSOFT International Symposium on Foundations of Software Engineering (ESEC/FSE-9)*, ACM SIGSOFT Software Engineering Notes 26(5), pp. 109–120 (2001), DOI: `10.1145/503209.503226`
> Type: Technical reading notes (original copyright belongs to the authors/publishers)

These notes summarize Luca de Alfaro and Thomas A. Henzinger's foundational ESEC/FSE 2001 paper *Interface Automata*. In component-based software engineering, conventional static type systems verify method signatures but miss **temporal interaction protocols** governing call and callback ordering. Classical I/O automata and closed process algebras, meanwhile, mandate that components be *input-enabled* (prepared to receive any input in every state) and evaluate composition pessimistically across all conceivable environments.

de Alfaro and Henzinger invert both conventions with **Interface Automata**, rebuilding component compatibility and substitutability around **optimistic composition** and **alternating refinement**. The paper answers four core questions:
- How non-input-enabled automata compactly encode both *input assumptions* on the environment and *output guarantees* to the environment in one minimal formalism;
- Why two components are compatible not because they are error-free in *every* environment, but because **there exists at least one helpful environment**;
- How a two-player safety game prunes illegal states from the product automaton and automatically synthesizes the most general legal environment;
- How **alternating simulation** (contravariant in inputs, covariant in outputs) defines sound interface refinement.

## 1. Formal Definition: Non-Input-Enabled Automata and Encoded Environment Assumptions

Traditional I/O automata (e.g., Lynch & Tuttle) require every state to define a transition for every input action, forcing specifiers to clutter models with error handlers or silent-drop self-loops for unexpected inputs. Interface automata intentionally drop input-enabledness, turning missing input transitions into a clean representation of **environment preconditions**.

An interface automaton $P$ is a six-tuple:

$$P = (V_P,\; V^{\text{init}}_P,\; A^I_P,\; A^O_P,\; A^H_P,\; \delta_P)$$

where:
- $V_P$ is a finite set of states;
- $V^{\text{init}}_P \subseteq V_P$ is the set of initial states (containing at most one state; empty represents an empty/unrealizable interface);
- $A^I_P$ is the set of **input actions** (calls or signals from the environment, written `a?`);
- $A^O_P$ is the set of **output actions** (calls or signals emitted to the environment, written `a!`);
- $A^H_P$ is the set of **internal (hidden) actions** (unobservable internal steps, written `a;`); the three sets are pairwise disjoint, with $A_P = A^I_P \cup A^O_P \cup A^H_P$;
- $\delta_P \subseteq V_P \times A_P \times V_P$ is the transition relation (input-deterministic at each state $v$).

The fundamental semantic innovation is **non-input-enabledness**: if state $v \in V_P$ has no outgoing transition labeled with input $a \in A^I_P$, that does *not* mean $a$ is ignored; it explicitly asserts an environment assumption—the component assumes a legal environment will **never** supply input $a$ in state $v$.

### Classic Example: Interaction Protocol Between `User` and `Comp`

The paper illustrates these semantics with two tiny communication components:

| Automaton | Input Actions ($A^I$) | Output Actions ($A^O$) | Behavior and Implicit Environment Assumption |
|---|---|---|---|
| **`Comp`** (message transmission service) | `msg?`, `ack?`, `nack?` | `send!`, `ok!`, `fail!` | Upon `msg?`, emits `send!`; on `ack?`, returns `ok!`; on a first `nack?`, retransmits `send!`; on two consecutive `nack?`s, returns `fail!` |
| **`User`** (client caller) | `ok?` | `msg!` | Emits `msg!` and accepts only `ok?`—**never accepts `fail?`**, implicitly assuming transmission will not permanently fail |

## 2. Optimistic Composition and Two-Player Safety Games: Compatibility via a Helpful Environment

Two interface automata $P$ and $Q$ are **composable** iff they share no input actions ($A^I_P \cap A^I_Q = \emptyset$), share no output actions ($A^O_P \cap A^O_Q = \emptyset$), and neither's internal actions overlap any action of the other. Their shared actions are:

$$\text{Shared}(P, Q) = (A^I_P \cap A^O_Q) \cup (A^O_P \cap A^I_Q)$$

### 1. The Product Automaton $P \otimes Q$ and Illegal States $\text{Illegal}(P, Q)$

First form the synchronous product $P \otimes Q$: shared actions synchronize one component's output with the other's input and become internal hidden actions $A^H_{P \otimes Q}$; non-shared actions interleave asynchronously.

Because components are not input-enabled, a product state $(v, u)$ can exhibit a **protocol mismatch**: one component (say $P$) can emit a shared output $a \in A^O_P \cap A^I_Q$ from $v$, while the partner ($Q$) has no enabled input transition for $a$ from $u$ (or symmetrically). The set of all such mismatched product states is the **illegal state set $\text{Illegal}(P, Q)$**.

In the product of `User` and `Comp`, after two consecutive `nack?` signals, `Comp` is ready to emit `fail!` while `User` refuses `fail?`; that product state (state `6` in the paper's diagram) belongs to $\text{Illegal}(User, Comp)$.

### 2. Pessimistic vs. Optimistic Composition: Safety Game and $\text{Comp}(P, Q)$

When an illegal state is reachable, the traditional **pessimistic approach** immediately rejects $P$ and $Q$ as incompatible, demanding error-free execution in *every* environment. de Alfaro and Henzinger observe that this wrongly rejects vast numbers of well-behaved components that work cleanly under reasonable usage assumptions.

Their **optimistic approach** contrasts sharply:

| Dimension | Pessimistic Composition (Classical I/O Automata) | Optimistic Composition (Interface Automata) |
|---|---|---|
| Compatibility criterion | Never reaches an illegal state in **any** environment | **There exists at least one helpful environment** that avoids all illegal states |
| Game-theoretic role | Environment is an adversary inducing worst-case inputs | Environment is a helper (controlling external inputs); components are the opponent (controlling outputs and internal steps) |
| Composition artifact | Boolean verdict only (compatible / incompatible) | Pruned $P \parallel Q$ automatically synthesizes the **most general (weakest) legal environment assumption** |

Optimistic composition corresponds directly to a **two-player safety game** on $P \otimes Q$:
- **Player 1 (Input / Helpful Environment)**: controls external inputs $A^I_{P \otimes Q}$ and tries to stay outside $\text{Illegal}(P, Q)$;
- **Player 2 (Output / Component Composition)**: controls outputs $A^O_{P \otimes Q}$ and internal actions $A^H_{P \otimes Q}$ (including hidden shared synchronizations) and tries to drive the state into $\text{Illegal}(P, Q)$.

Starting from $\text{Illegal}(P, Q)$, backward reachability along **output and internal transitions** marks every state from which the components can autonomously reach an illegal state without environment intervention. Removing those doomed states leaves the environment's winning region—the **compatible state set $\text{Comp}(P, Q)$**.

- If $(v^{\text{init}}_P, u^{\text{init}}_Q) \in \text{Comp}(P, Q)$, then $P$ and $Q$ are **compatible**, and restricting $P \otimes Q$ to $\text{Comp}(P, Q)$ produces the composite interface automaton $P \parallel Q$ characterizing the weakest legal environment. In `User` $\parallel$ `Comp`, pruning the path to state `6` (`fail!`) automatically derives the minimal environment assumption closing the slice: "the underlying channel never returns two consecutive `nack`s" (a `nack` must be followed by an `ack`).
- If the initial state lies outside $\text{Comp}(P, Q)$ (empty winning region), **no helpful environment exists**, and $P$ and $Q$ are genuinely incompatible.

The authors prove that optimistic composition $P \parallel Q$ is associative and computable in linear time in the size of the product graph via backward reachability—making protocol compatibility checking as lightweight and automatic as a type checker for interaction protocols.

## 3. Alternating Simulation: Contravariant-Input, Covariant-Output Refinement

When can a concrete component interface $P$ safely substitute for an abstract specification interface $Q$? Trace containment ($L(P) \subseteq L(Q)$) fails for open interfaces because a valid implementation must **weaken input assumptions** (accepting at least all inputs the spec accepts) while **strengthening output guarantees** (emitting only outputs the spec permits).

de Alfaro and Henzinger formalize this contravariant-input, covariant-output relation using **alternating simulation**. A binary relation $\rho \subseteq V_P \times V_Q$ is an alternating simulation from $P$ to $Q$ iff for every $(v, u) \in \rho$:

1. **Input contravariance (inputs accepted by $Q$ must be accepted by $P$)**: for every input $a \in A^I_Q(u)$ enabled at $u$, $a$ is also enabled at $v$ ($a \in A^I_P(v)$), and every $v'$ reached from $v$ via $a$ matches some $u'$ reached from $u$ via $a$ with $(v', u') \in \rho$;
2. **Output covariance (outputs emitted by $P$ must be allowed by $Q$)**: for every $v'$ reached from $v$ via zero or more internal steps plus an output $a \in A^O_P$, there exists $u'$ reached from $u$ via internal steps plus output $a$ with $(v', u') \in \rho$.

$P$ **refines** $Q$ ($P \preceq Q$) iff $A^I_Q \subseteq A^I_P$, $A^O_P \subseteq A^O_Q$, and their initial states are related by an alternating simulation $\rho$. The authors prove the key **substitutability theorem**: whenever $Q$ is compatible with an environment $E$ and $P \preceq Q$ (under standard action-disjointness conditions), $P$ is also compatible with $E$, and composition preserves refinement.

## 4. Methodological Implications for Local Slicing and Closed-World Modeling

Interface automata supply a crisp, operational mathematical litmus test for auditing local slice boundaries:

1. **Audit slice cuts via existence of a helpful closed environment**: if a sliced component composition has an empty winning region in the optimistic two-player safety game (no helpful environment can steer it clear of protocol mismatch or deadlock), the cut is broken—either the slice is internally contradictory or it severed a tightly coupled call chain mid-protocol.
2. **Use the complexity of the most general legal environment as a boundary alarm**: game pruning computes the exact minimal boundary contract needed to seal a slice; if that minimal environment assumption is larger or more intricate than the core slice itself, the boundary cut through the interior of a cohesive module and must be redrawn.
3. **Maintain contravariant-input, covariant-output discipline during refinement**: when refining a local slice contract, only relax input assumptions and tighten output guarantees so substitutability holds in existing environments.
