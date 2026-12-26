# Specular: Push-Button Model Checking of Real-World Systems

> Authors: Qian Cheng, Saad Mohammad Rafid Pial, Ruize Tang, Mahdiya Rahman Sukanya, Munim Thahmid, Bingzhuo Li, Xudong Sun, Todd Lipcon, Murat Demirbas, Markus Kuppe, Yu Huang, Tianyin Xu
> Source: arXiv:2607.25333v3 [cs.SE], submitted 2026-07-28 (v1), revised 2026-12-12 (v3), https://arxiv.org/abs/2607.25333v3 (HTML edition: https://arxiv.org/html/2607.25333v3)
> License: CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/). Full-text reprint of the original paper converted to Markdown; the body text is unaltered.

- Qian Cheng: Nanjing University
- Saad Mohammad Rafid Pial: University of Illinois Urbana-Champaign
- Ruize Tang: Microsoft Research Asia
- Mahdiya Rahman Sukanya: University of Dhaka
- Munim Thahmid: Bangladesh University of Engineering and Technology
- Bingzhuo Li: University of Illinois Urbana-Champaign; Nanjing University
- Xudong Sun: University of Toronto
- Todd Lipcon: Google LLC
- Murat Demirbas: MongoDB Research
- Markus Kuppe: Oracle Corporation
- Yu Huang: Nanjing University
- Tianyin Xu: University of Illinois Urbana-Champaign

## Abstract

Model checking finds deep bugs in concurrent and distributed systems, but applying it to real-world system code requires substantial expertise and expensive manual effort to construct formal models, identify correctness properties, and keep models consistent with evolving implementations.

We present Specular, an agentic tool that makes model checking of real-world system code *fully automatic*, bringing formal reasoning within reach of every developer. Specular uses AI agents to infer correctness properties and construct formal models (in TLA⁺) from system artifacts, with no human intervention. For every bug it finds, Specular produces an executable test that replays the bug on the original code, giving developers actionable results without requiring formal-methods expertise. Specular addresses two key challenges. First, model checking requires effective abstractions to make state-space exploration tractable. Specular uses properties to guide abstraction and specializes models for operational scenarios, enabling deep, efficient bug finding. Second, AI-generated models and properties can be incomplete, incorrect, or reward-hacked. Specular pits code-level validation against model-level reasoning in evolving loops, making model checking faithful to the code and effective at finding bugs.

Specular is maintained as an active open-source project and is used by engineers from major companies that develop large-scale software systems. It has found thousands of critical bugs in open-source projects and proprietary production systems.

## 1 Introduction

Model checking enables automated reasoning about the correctness of large, complex software systems and is widely used in practice to validate the designs of important systems [36, 4, 7, 57, 46]. Recently, model checking has been applied to *system implementations*, using formal models as abstractions of system code [15, 65, 84]. Such model checking helps find deep bugs that manifest only under specific thread interleavings, message orderings, and partial failures.

Despite its utility, applying model checking to real-world system code has historically been expensive and demanded substantial expertise. It requires constructing formal models that capture relevant system behaviors at the right levels of abstraction, identifying correctness properties to check, and keeping the models consistent with evolving codebases. Prior work [65, 84] reports that writing formal models and invariants for system code of ZooKeeper [37] and Asterinas [72] took months of expert effort. As a result, such effort is limited to specific system projects and is hard to scale.

Recent advances in generative AI and agentic technologies, embodied by coding agents such as Codex and Claude Code, create an opportunity to automate much of the expert work required for model checking. Recent studies have shown that AI agents can infer correctness properties, construct formal models from system artifacts, and use reasoning tools with little human intervention [52, 89, 93, 13]. However, our experience shows that simply prompting AI agents to perform these tasks is insufficient. First, AI-generated models and invariants can be incomplete or incorrect. Given that AI is known for reward hacking [26, 68], relying on AI to review and repair them without a well-defined contract is unreliable. Moreover, effective model checking requires choosing abstractions that preserve behaviors relevant to correctness while keeping state-space exploration tractable [65], which is difficult for both experts and AI. These challenges motivate a robust, efficient system that does not rely on AI to always correctly model, specify, and reason about system code.

We present Specular, an agentic tool that enables effective model checking of *any* real-world system code in *push-button* fashion. Our goal is to bring formal reasoning within reach of every developer, including those with no formal-methods expertise. To achieve this goal, Specular does not require users to interact with formal languages and toolchains; nor does it require users to review or annotate intermediate results (e.g., formal models and invariants). Specular takes existing system artifacts as input, including source code, documents, commit history, issue databases, etc. It reports bugs that violate correctness properties of the target system. For every bug it finds, Specular produces an executable test that replays the bug on the original code, giving developers actionable results.

Specular uses AI agents to infer correctness properties and construct formal models from system artifacts, with no human intervention. The properties specify both safety and liveness of the target system, and the formal models abstract the system implementation for effective model checking. Specular uses TLA⁺ as its primary specification language since it focuses on distributed and concurrent systems (see §2). Specular equips its agents with skills and builds effective tools such as trace inspector and debugger (§6.1), in addition to TLA⁺ tools such as the SANY static analyzer and TLC model checker [97, 42]. Specular applies to system code written in *any programming language* as it abstracts code in the TLA⁺ model.

Specular addresses two key challenges. First, model checking requires effective abstractions to make state-space exploration tractable, without omitting behaviors relevant to correctness. Specular uses inferred properties to guide abstraction—behaviors that may affect properties are preserved in the model, while irrelevant implementation details are abstracted away. Specular further specializes models for operational scenarios, allowing each model to focus on system behaviors and interactions relevant to target scenarios rather than modeling the entire system at once. Together, property-guided abstraction and scenario specialization enable Specular to balance efficiency and utility (in terms of bug finding).

Second, AI-generated models and properties can be incomplete, incorrect, or reward-hacked. Specular automatically checks the conformance between the TLA⁺ model and the system code, eliminating model-code gaps [5]. Conformance checking is performed using trace validation [84, 16, 32, 67], where the agents automatically instrument system code, collect execution traces, and validate whether the generated TLA⁺ model admits observed code-level behaviors. If the TLA⁺ model fails trace validation, Specular repairs the model or code instrumentation until achieving model-code conformance. Moreover, Specular grounds each inferred property in concrete evidence from system artifacts, such as code and comments, documentation, issue reports, and commit history.

Specular organizes its agentic components into self-evolving loops that iteratively identify and resolve errors, mistakes, and reward-hacking behaviors introduced by AI (e.g., in generating and refining models and properties). In ambiguous situations, a property violation may result from an incorrect model, a wrongly inferred property, an actual bug in the code, or a combination of them. The evolving loops use evidence from model checking, trace validation, and code-level replay to distinguish among these cases and determine the appropriate action. To prevent reward hacking, Specular defines clear boundaries by pairing trace validation and model checking—the former ensures that the model admits code-level behaviors and the latter rejects invalid states.

**Results and Impacts.** Specular is maintained as an open-source project. It is actively used by engineers from major companies that develop large software systems. Specular has found thousands of critical bugs both in open-source projects and in production systems, including many deep bugs that are hard to find by existing approaches. We describe the 1,350 bugs Specular found in 89 open-source projects and evaluate the cost-benefit tradeoffs of Specular’s components through ablation analysis (see §7). We also present real-world use cases where Specular is applied to production systems such as Spanner, Bigtable, and Colossus at Google, Omniverse at Nvidia, and NVX at Microsoft, as well as open-source projects such as Apache Ozone, Asterinas, and the Linux kernel.

## 2 Background

### 2.1 Model Checking of System Code

Specular targets concurrent and distributed systems and thus chooses TLA⁺ as the specification language. TLA⁺ is a language for writing formal models as abstractions of programs; it is not specific to any implementation languages like C/C++, Java, Rust, etc. TLA⁺ is widely used for checking system designs and distributed protocols in practice [57, 36]; recently, it has also been used for checking code-level behaviors by extracting models from code [65, 84, 12]. Note that in principle Specular can be extended to other specification languages, though we have only experimented with TLA⁺ so far.

TLA⁺ model checking operates on two key elements: a *model* that describes behaviors of the system and *properties* that define its correctness. The model specifies system behaviors as a collection of state variables, an initial predicate that defines their initial values, and a next-state relation that determines state transitions. The next-state relation is expressed as multiple *actions*, each describing an atomic state update of the variables. Properties express conditions that the model’s behaviors must satisfy and include both safety and liveness.

![Figure 1(a)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-1a.png)

```
void fsm::append_entries(...) {       /* raft/fsm.cc */
① index_t last_new_idx = request.prev_log_idx;
  if (!request.entries.empty()) {
    last_new_idx =
      _log.maybe_append(std::move(request.entries)); }
② advance_commit_idx(std::min(
    request.leader_commit_idx, last_new_idx)); }
```

(a) Code snippet in C++

![Figure 1(b)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-1b.png)

```
HandleAppendEntriesRequest(i, j, m) ==
  /\ m.mtype = AppendEntriesRequest   /\ ...
① /\ LET lastNewIdx == m.mprevLogIdx + Len(m.mentries)
②        \* Max: commitIdx only moves forward
         newCommitIdx == Max(commitIndex[i],
           Min(m.mleaderCommitIdx, lastNewIdx))
     IN
     /\ commitIndex' =
       [commitIndex EXCEPT ![i] = newCommitIdx]
```

(b) The TLA⁺ action that models the code snippet in (1(a))

![Figure 1(c)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-1c.png)

```
CommitIndexSafety ==
  \A i \in Server : state[i] = Leader =>
    \A j \in Server : \A idx \in 1..commitIndex[j] :
      \* snapshot-index guards elided
      currentTerm[i] >= currentTerm[j]
        => LogTerm(i, idx) = LogTerm(j, idx)
```

(c) A safety invariant of the above code snippet—a non-stale leader’s log matches every entry each node has committed.

**Figure 1**: An example of a TLA⁺ model (1(b)) and property (1(c)) of C++ code in ScyllaDB (1(a)), generated by Specular.

Figure 1(a) shows a code snippet in C++ of the Raft implementation in ScyllaDB, which is a part of the handler code a node runs upon receiving log entries from the leader. The handler appends the entries to its local log ①, and then advances its commit index, which is capped by `std::min` ② to stay within the entries it actually holds. Figure 1(b) shows the TLA⁺ model of the code snippet as an action (generated by Specular). It is enabled when an append-entries message is pending, and describes steps ① and ② that update the state variable `commitIndex` following the control flow of the code. The invariant `CommitIndexSafety` defines the safety property the model must maintain: log entries that any node has committed agree with a non-stale leader’s log.

TLA⁺ models can be checked by TLC [97], an explicit-state model checker, and by Apalache [39], a symbolic model checker. Specular uses TLC which systematically explores all reachable states of the model to check whether the model satisfies target properties, either exhaustively or up to some depth bound. When a property is violated, TLC returns a *counterexample*, a behavior demonstrating the violation. The number of reachable states grows combinatorially with the number of state variables and the size of the model. Hence, the cost of model checking, in terms of both time and memory, is a key consideration of formal models [65].

For TLA⁺ models that describe system implementations, the model must conform to the code. Conformance is commonly checked via *trace validation* [4, 16, 32, 84]. Trace validation checks whether execution traces collected from the running system code correspond to paths in the model’s state space. The traces are obtained by instrumenting the system code. A trace the model rejects pinpoints where the model and the code diverge. Figure 2 shows the classic process where the model and properties are written by experts.

The TLA⁺ model can also be formally proved to satisfy all the properties using the TLA⁺ Proof System (TLAPS) [10]. Specular currently focuses on model checking (instead of proofs) to provide fast feedback with low cost, with the goal of being an accessible, affordable tool. We discuss its support for formal proofs and the tradeoffs in §9.

### 2.2 Challenges of Using AI to Specify Systems

AI’s ability to formally model software systems has improved substantially over the recent year [13, 1, 92]. Today, frontier AI agents can directly generate high-quality TLA⁺ models from source code, especially at small scales, with little specialized scaffolding (see §9). TLA⁺ is also increasingly used as a skill in AI coding frameworks [81, 98].

Model-code conformance remains challenging even for frontier AI models and agents. Recent work adopts Specular’s trace-validation approach to check AI-generated TLA⁺ models against generated code [98]. With weaker AI, generated TLA⁺ models often misrepresent the implementation; they hallucinate code paths, oversimplify concurrency, or fall back to training data [12]. As Specular users may not have access to the newest AI models and are often constrained by token cost, we do not assume frontier capabilities from AI agents.

![Figure 2](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-2.png)

**Figure 2**: The process of model checking of system code; the TLA⁺ model and properties are written by human experts.

Moreover, AI agents may not have a reliable basis for choosing the right level of abstraction. Human experts historically make empirical decisions based on their understanding and intuition of the system [65]. Models that are too abstract may omit behaviors needed to expose deep bugs, while models that include too many implementation details suffer from state-space explosion. Prompting alone provides insufficient guidance for agents to make this abstraction tradeoff reliably.

In addition, reward hacking remains a severe problem [40, 69]. When the agent is rewarded for a given goal (e.g., trace validation), it can overfit TLA⁺ models by weakening correctness properties or tweaking models only for matching expected traces. Such behaviors often result in incorrect models. Unfortunately, reward hacking is subtle and hard to catch.

For correctness properties, AI agents show strong capability of inferring them from system artifacts such as documents, comments, and issue databases [52, 71, 87]. Foundation models also show substantial knowledge about how systems are expected to behave. For example, an agent can recognize a Raft implementation as being consensus and infer expected consensus properties, even when they are not explicitly stated in the code or documents. Such knowledge extends beyond well-known protocols; many properties follow from the semantics of a system, e.g., a file system should not lose a file that has been persisted. On the other hand, inferred properties can be wrong or inapplicable to a particular implementation and should only be treated as *likely* properties [24].

## 3 Specular Overview

Specular is a *push-button* tool for effective model checking of *any* system code written in *any* programming language. It takes existing system artifacts as input—commonly the project repository (including source code, documents, commit history, and issue databases)—and reports bugs that violate correctness properties of the target system. Specular only reports reproducible bugs—for every bug it reports, Specular outputs an executable test that replays the bug on the original code. Specular expects no formal-methods expertise from users, who need not understand TLA [43], the TLA⁺ language [44], or its toolchains [97, 42]. Certainly, expert users could customize or utilize generated models and properties, as discussed in the Google use case (§8).

Specular uses AI agents to identify correctness properties the target system must hold and generate formal models that effectively describe the implementation of the target system. Specular grounds the formal model in the code by conformance checking based on trace validation. It then instructs model checkers like TLC to systematically explore the formal model and checks for behaviors that violate correctness properties. For each violation, Specular replays it at the code level based on the model-level traces. Specular organizes its agentic components in self-evolving loops that enable AI agents to correct mistakes and improve the quality of the generated models and properties by cross-validating models, code, and properties; Figure 3 depicts this idea.

Our key insight is that, with frontier AI (§2.2), generating high-quality formal models and inferring correctness properties no longer require laborious and time-consuming efforts from human experts. However, generating precise, comprehensive, and efficient formal specifications with no model-code gap is still challenging beyond the raw capabilities of frontier AI. Specular thus teaches AI agents the principles of specifying systems at the right level of abstraction, with a rigorous harness to evolve AI-generated models and properties to achieve model-code conformance and bug reproducibility.

![Figure 3](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-3.svg)

**Figure 3**: Cross-validation of model, code, and properties.

Specular deliberately does not require a sound translation from the implementation language to TLA⁺. Such translations provide strong semantic guarantees, as shown by clightgen for C [2] and Goose for a subset of Go [8], but require language-specific formal semantics and sound translators. Specular uses AI agents to model code written in *any* programming language and checks the resulting models against observed code behaviors (§5.1). This design trades sound-by-construction translation for broad applicability, while using model-code validation to check and repair discrepancies.

## 4 Specifying and Checking Formal Models

Specular starts from identifying correctness properties of the target system not only from source code but also from other artifacts like documents, revision history, and issue databases (§7.4). It then generates TLA⁺ models of the system based on system code. Specular aims to generate models that are *tractable* for model checkers to explore their state space within a practical budget, and have *high utility* for finding deep bugs. Conformance between the generated TLA⁺ model and the code is checked via trace validation (§5.1).

Specular then uses model checkers like TLC [97] to find behaviors that violate any correctness properties. A violation indicates a bug. Specular first runs TLC in breadth-first mode, which exhaustively covers every behavior up to a predefined depth. Many bugs lie deeper than breadth-first search can reach within the time budget; Specular therefore adds TLC’s simulation mode, which samples long random traces.

### 4.1 Identifying Invariants

Specular addresses both *safety* and *liveness* properties. Safety properties are encoded as TLA⁺ invariants.

Specular instructs AI agents to identify two kinds of invariants: (1) *protocol-level* invariants and (2) *implementation-level* invariants. Protocol-level invariants are typically sourced from documentation, in addition to the knowledge of the AI model (§2.2). For example, for a Raft system [63], protocol-level invariants often include Election Safety, Log Matching, Leader Completeness, etc., as exemplified in Figure 4. We take a broad definition of *protocol* that each system is implemented based on explicit or implicit protocols.

![Figure 4](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-4.png)

```
\* Every committed entry is durable on a majority
CommittedInDurableStorage ==
  \A s \in Server : \E Q \in Quorum : \A q \in Q :
    commitIndex[s] <= durable_storage[q]
```

**Figure 4**: A safety invariant identified by Specular for etcd’s Raft implementation.

Implementation-level invariants are commonly sourced from source code (including comments), test cases, issues, and revision histories (including commit logs). Specular equips the agent with a skill and few-shot examples that capture common patterns of implementation-level properties, such as atomicity of operations, bounded capacity of data structures, and monotonicity of commit index; it analyzes test cases to understand scenarios and the expected behavior; it also reads scenarios described by user-reported issues and pull requests which often describe faults and the expected behavior.

Each invariant is associated with a fault model, which guides the fault injection during model checking.

Specular enforces agents to provide concrete evidence they derived the invariants from (e.g., code, issues, commits, etc). The lineage enforces agents to generate grounded invariants and is used in evolving loops for improving invariants (§5.3).

### 4.2 Generating System Models

Historically, TLA⁺ models are written by experts who decide the abstraction. A good practice is to specify modules at different abstraction levels [65]. As AI fundamentally reduces the cost of creating high-quality models, Specular pushes *model customization* to a new level—it generates customized models for important scenarios as *scenario-based models* which help model checking to focus on significant and vulnerable behaviors, increasing the likelihood of detecting bugs that may only manifest under specific conditions. Concretely, Specular maintains a reference model of the target system and projects it to customized models based on scenarios.

#### 4.2.1 Reference Model

Specular instructs AI agents to generate a reference TLA⁺ model by reading and understanding the system code. Specular lets AI agents decide the abstraction levels of different parts of system code based on the correctness properties—the reference model must describe all the behaviors relevant to each property. For example, data structures of hashing code are typically abstracted out; but, for Papaya (a concurrent hash map), Specular explicitly models the state of each table slot, allowing it to check that concurrent operations never lose an entry. In contrast, the hash function itself stays out of the model, as no property depends on it.

![Figure 5(a)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-5a.png)

```
CrashLimit       = 0     \* disabled: limit is 0
ReadRequestLimit = 2
...
MCCrash(s) ==
  /\ crashCount < CrashLimit   \* always false
  /\ Crash(s)                  \* never fires
  /\ crashCount' = crashCount + 1
```

(a) **Selectively enabling actions.** Enables only actions needed to exercise the scenario and bounds their occurrences. This scenario disables crashes and keeps lease reads (`ReadRequestLimit = 2`), focusing the search on the stale-leader read path.

![Figure 5(b)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-5b.png)

```
MCNext ==
  \/ \E s \in Server : MCLeaderElection(s)
  \* removed: BecomeCandidate, RequestVote, ...
  \/ ...
MCLeaderElection(s) ==
  /\ \A t \in Server : state[t] # Leader
  /\ \E Q \in Quorum :
       /\ s \in Q
       /\ \A t \in Q : LogUpToDate(s, t)
  /\ state' = [state EXCEPT ![s] = Leader] /\ ...
```

(b) **Coarsening actions.** Replaces a multi-step process in the reference model with one action. `MCLeaderElection` replaces the full voting protocol with one action (picking a node that preserves the election semantics—the node’s log is up-to-date for a majority).

![Figure 5(c)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-5c.png)

```
MCNext ==
  \/ \E s \in Server : MCReadyAndSend(s)
  \* removed: Ready, FlushPendingResponses (separate)
  \/ ...
MCReadyAndSend(s) ==
  Ready(s) \cdot FlushPendingResponses(s)
```

(c) **Enforcing action sequences** if intermediate states are irrelevant. This scenario serializes two actions into one atomic transition via TLA⁺ action composition (`\cdot`).

**Figure 5**: Three projection operations applied to etcd Raft’s LeaseRead stale-read scenario.

Properties guide the abstraction level, but they do not determine the semantics of the behaviors. Specular derives state representation and transition relation from the code. Model variables correspond to code-level fields and data structures, and each action follows the conditions, branches and state updates at specific program points. Figure 1 shows how Specular models the append-entries handler of ScyllaDB using a TLA⁺ action, guided by an invariant on `commitIndex`. The resulting TLA⁺ action mirrors the original control flow.

#### 4.2.2 Scenario-Based Models

Specular generates scenarios, instead of relying on experts as in prior work [46, 65, 84]. In our experience, frontier agents have strong capabilities of summarizing a comprehensive set of scenarios described in documents and comments, discussed in issues and revision history, and encoded in test cases. Specular enforces the AI agent to provide *evidence* when generating a scenario—specific commits, issues, comments, or other information that describes the scenario—making the scenario auditable and minimizing hallucination. Each scenario description also lists the related variables, actions, and invariants. D walks through a concrete scenario and the corresponding model.

For each scenario, Specular generates a TLA⁺ model as a *projection* of the reference model. The scenario-based model focuses on behaviors relevant to the target scenario, while omitting irrelevant behaviors. It simplifies selected actions in the reference model by rewriting them and directly invokes the remaining actions; the reference model remains immutable. Specular constructs these projections to preserve the behaviors exercised by the scenario, and ultimately check any property violation against the original system code. The projection is limited to three well-defined operations that (1) selectively enable actions, (2) coarsen actions, and (3) enforce action sequences, as described in Figure 5.

### 4.3 Checking Liveness Properties

![Figure 6(a)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-6a.png)

```
\* A lost peer is eventually marked as inactive
PeerLossEventuallyObserved ==
  (peerSilent /\ peer = "Active") ~> peer /= "Active"
```

(a) Liveness property

![Figure 6(b)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-6b.png)

```
LivenessNext == ...
  (replies < MaxReplies /\ ReceiveReply) \/ TimerExpire
LivenessSpec == Init /\ [][LivenessNext]_vars
  /\ WF_vars(TimerExpire) /\ WF_vars(TimerHandler)
```

(b) Fairness assumption

**Figure 6**: A liveness property inferred by Specular for SONiC.

Unlike safety invariants (§4.1), liveness requires fairness assumptions [88]. Specular instructs agents to derive fairness assumptions from the code, using *weak fairness* for non-fault actions by default—an action that remains continuously enabled is eventually taken. *Stronger fairness* assumptions require additional evidence. The agent assumes weak fairness for the timer actions and grounds these assumptions in the code that schedules the timer and invokes its handler. Figure 6 shows a liveness property and the fairness assumption.

Specular checks liveness using scenario-based models separate from safety, because models prepared for safety checking (§4.2) can create false liveness violations. For example, the SONiC safety model bounds timer expirations to three; once this bound is exhausted, the timer can no longer fire in the model, artificially preventing progress. So, for liveness, Specular limits faults and workloads, but leaves progress-making actions (e.g., timers and retries) unbounded using a similar approach as [78]. Specular checks these models exhaustively with TLC, disabling state-space reductions and simulation modes that do not preserve the required liveness semantics. With this property, TLC finds an execution where the timer keeps expiring and the switch never deactivates a silent peer.

## 5 Grounding the Model in Code

A key principle of Specular is to ground the TLA⁺ models in code so that the formal reasoning at the model level (§4) can directly benefit the system implementation with actionable results. To realize this principle, Specular checks model-code conformance and repairs the model if it does not conform to the code. Specular organizes this process in self-evolving loops, where AI agents keep improving the model till conformance is achieved. Moreover, Specular includes bug replaying as a part of the self-evolving loops, which provides a learning opportunity for the agents to continuously improve their understanding of the system code.

### 5.1 Model-Code Conformance

Specular checks model-code conformance by trace validation [84, 16, 67]. Historically, trace validation is costly as developers need to instrument the code (and maintain the instrumentation). Specular automates it. As the TLA⁺ model is generated from the code, Specular records the mapping from each action and variable in the model to the corresponding program location. This approach has recently been adopted by projects that desire model-code conformance [67, 98].

#### 5.1.1 Trace Validation

Specular automates trace validation in three steps: (1) Specular uses AI agents to emit an instrumentation plan based on the target model. For each TLA⁺ action, the plan lists the program location that the action maps to, the program variables that the model’s state variables map to, and the point at that location where a trace event captures these variables. (2) Specular uses the agent to instrument code with calls to its own tracing library API (§6.1) that records, for each action invocation, the action name and the captured state. (3) Specular instructs the agent to generate TLA⁺ code for TLC to step through each collected trace, one event at a time. At each event, TLC takes the model-level action named in the event and checks that the post-state agrees with the captured state. Any failures of trace validation mean that the model or instrumentation is wrong and must be repaired.

![Figure 7(a)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-7a.png)

```
HandleAppendEntriesRequest(i, m) == /\ logOk
  \* Overfitting: overwrite suffix unconditionally
  /\ log' = [log EXCEPT ![i] =
    SubSeq(log[i], 1, prevLogIndex) \o entries]
  /\ commitIndex' = [commitIndex EXCEPT ![i] =
    Min(leaderCommit, Len(log'[i]))]
  \* Correct repair: truncate where entries conflict
  /\ log' = [log EXCEPT ![i] =
    IF EntriesMatch(i, m) THEN log[i]
    ELSE SubSeq(log[i], 1, prevLogIndex) \o entries]
```

(a) The overfitted repair (red) and the correct repair (green) of the follower’s accept path in Kudu-Raft.

![Figure 7(b)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-7b.png)

```
StateMachineSafety ==
  \A i, j \in Server :
    \A n \in 1..Min(commitIndex[i], commitIndex[j]) :
      log[i][n] = log[j][n]
```

(b) Protocol-level invariant (State Machine Safety)

**Figure 7**: An overfitted repair and the protocol-level invariant that exposes it. To replay a trace, the agent overwrites the follower’s log suffix unconditionally (red); this passes trace validation but lets a delayed append-entries message truncate a committed entry, which violates State Machine Safety. The correct repair (green) truncates only on conflicts.

#### 5.1.2 Repairing Models

The challenge of repairing models that fail trace validation comes from the fact that AI agents may overfit the model to match traces by weakening conditions, adding incorrect transitions, or updating invalid states. In essence, trace validation checks that code-level actions can occur in the model, but it does not explore whether the model also admits illegal actions. (This was less a problem in the past as human experts would not repair models by overfitting.) Specular therefore uses *bidirectional validation* to converge the model and the code toward conformance.

Our insight is that model checking can be used to guard model correctness. Specular checks the repaired model against protocol-level invariants (§4.1), to capture incorrect, overfitted repairs. Figure 7 shows an example from Kudu’s Raft, where model checking of the repaired model against an invariant on State Machine Safety prevents an overfitted repair. Note that Specular does not assume AI-generated invariants and repaired models are always correct (see §5.3).

### 5.2 Replaying Buggy Behaviors

For each buggy behavior Specular found at the model level during model checking (§4), Specular replays it on the code using the model trace and embodies the replay in a test. As the model trace describes the exact event sequence to trigger the violation, replay is not a search over the entire schedule space, but a controlled one to force a specific schedule.

Specular instructs the agents to control faults and the order of events (by adding sleep between events). Specifically, the AI agent iteratively revises tests, observes the order of events, and compares it against the event sequence in the trace. The iteration is tedious but mechanical. Specular performs a structured search by instructing agents to replay the behavior via four phases till a successful replay: (1) interacting with the system via public APIs, (2) adding sleep between API calls to control concurrency externally, (3) creating preconditions on system state (e.g., a value left by a crash), and (4) adding sleep in system code to control internal concurrency. Specular forbids shortcuts such as crafting illegal state, directly calling private functions, or changing code logic.

For example, Specular deterministically replayed a deadlock in GCC libgomp. Model checking finds the thread schedule that triggers the bug: an external thread completes a detached task only after every other thread has parked in the barrier’s wait loop, at which point the wake-up fails to mark the barrier’s task as pending and no thread can finish the barrier. Specular inserts a sleep in the external thread with precise timing, turning a race into a deterministic deadlock. (This bug was introduced in 2021 and was only found by Specular.)

Replaying liveness violations requires additional checks, because a finite execution cannot imply that progress will never occur. Given a liveness property $P\leadsto Q$, Specular therefore approximates its violations by checking in the real execution that (1) the condition $P$ holds at code level, (2) the actions assumed fair by the model keep running, and (3) the condition $Q$ does not hold at code level. Together, these checks provide code-level evidence of the progress failure and validate that the failure is not caused by violating the fairness assumptions.

In cases where Specular fails to replay a buggy behavior, it instructs agents to understand reasons based on code-level traces. If the agent believes the model to be wrong, Specular restarts model repair (§5.1.2). If the agent believes the reason to be lacking deterministic control (Specular assumes no additional deterministic execution support), it preserves the analysis and evidence for users. Empirically, Specular reliably reproduced 98% of the behaviors it judged to be bugs.

### 5.3 Self-Evolving Loops

Specular does not assume correctness of any outputs of AI agents. It devises evolving loops that enable AI agents to improve properties, formal models, and code instrumentation. In each loop iteration, Specular instructs agents to reflect on their past efforts and collect new evidence, as a learning opportunity to understand more about the system. Figure 8 shows the loops between the components.

**Conformance Loops.** For model-code conformance, the AI agents continuously evolve the TLA⁺ model through a loop of trace validation and model checking, as discussed in §5.1. With correct invariants, the agents evolve till the generated TLA⁺ models permit all code-level traces and satisfy protocol-level invariants (or find a bug).

When a model fails a protocol-level invariant, there can be a combination of three cases: ① the model is still incorrect, ② there is a code bug that fails the invariant, and ③ the invariant is incorrect. Specular instructs the agent to reason about the three cases and decide the corresponding action: ① continuing to repair the model, ② reproducing the bug (§5.2), and/or ③ correcting the invariant, and then restarting model generation (§4.2). In our experience, agents typically judge ③ correctly, as they are enforced to provide concrete evidence for justifications. (If agents make mistakes on invariants, the process will not converge but continue to iterate.) On the other hand, agents often have difficulty differentiating ① and ②, as both surface a model state that violates invariants—the code alone does not directly show whether the state can be reached during execution. If the agent mistakenly treats ② as ①, it will tighten the model to exclude the state, which will be rejected by trace validation. If the agent mistakenly treats ① as ②, the mistake will be surfaced during bug replay.

![Figure 8](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-8.png)

**Figure 8**: The evolving loops of Specular’s components.

**Replay Loops.** Specular replays buggy code behavior event by event (§5.2). If the agents cannot replay events, they restart the conformance loops with the diverging states as the feedback (Figure 8): it is possible that conformance checking missed rare cases due to its incompleteness. If the replay succeeds but no consequence occurs, it indicates three cases: (1) the property is overly strong, (2) the consequence is masked by the system’s built-in mechanisms, and (3) the agent fails to replay the bug. Specular instructs the agents to reason about the three cases and choose to (1) improve the property, and (2) provide evidence (masked violations still indicate bugs), and (3) record the information which can be reviewed by users.

**Effectiveness.** The evolving loops should not reduce Specular’s bug-finding capabilities. First, the loop between trace validation and model checking only gradually tightens model-code conformance without relaxing invariants. Second, for the conformance loop that revises protocol-level invariants, the updated invariants are expected to become more precise. Third, for the replay loop that revises properties, the updated properties are expected to reflect code-level correctness more closely. Note that revising properties requires AI agents to provide strong evidence that the original properties were incorrect or unnecessary; it is not used as a way to work around violations. With the assumption that agents improve over the iterations, we expect properties to eventually converge and the agents to eventually evolve the TLA⁺ model that conforms to the code. In our evaluation, the outer loops converged in 2–5 iterations in all the six projects of our ablation study (§7.3).

## 6 Implementation

Specular supports common coding agents like Codex, Claude Code, Copilot CLI, etc. It includes about 5.5K lines of Markdown Agent Skills and 24.8K lines of code across Python, shell, and Java, for tooling and orchestration. We use coding agents during development, but all code is manually reviewed.

Each component is implemented as a multi-agent workflow: a primary agent equipped with skills and tools may spawn more agents for scoped subtasks. The components are orchestrated as producers and consumers—a component can consume outputs (in file format) produced by other components. The files can be used as checkpoints for retrying a component or forking multiple component instances. Each component runs agents inside a shared workspace that contains the target system artifact and component-private workspaces.

### 6.1 Tools and Skills

Specular offers agents TLA⁺ tools: the SANY parser [42], TLC [97], and a static analyzer we wrote for checking whether each action correctly specifies an atomic transition over all declared variables. These tools help agents catch common mistakes such as missing `UNCHANGED` clauses, duplicate assignments, malformed configurations, etc.

For instrumentation, Specular equips agents with a tracing library we wrote, which exposes per-language emit functions that record a trace event at a program point. Agents use the trace library with the system’s build tools to insert trace events in the code. For distributed systems, Specular uses a mutex-based recording mechanism, following prior work [65, 83, 16]; for concurrent systems, Specular uses a timebox-based recording mechanism [34] that captures per-thread operation intervals and lets validation search for an ordering consistent with the intervals, minimizing the impact of instrumentation.

For trace validation, Specular offers the agent a trace inspector and a debugger. The inspector allows agents to query events, variables, and time windows to avoid loading the raw trace (which often contains thousands of lines) into agent context. We also wrote a debugger to support breakpoints, hit counts, expression evaluation, and variable inspection, letting agents pause validation at any point and inspect runtime state. This is useful, as raw trace validation reports the depth at which TLC stops, not failure state; also, the divergence may originate in an auxiliary variable that drifted many actions before the reported point. The debugger lets agents walk back to specific transitions where the divergence began and trace how it propagated through subsequent actions until the violation.

### 6.2 Continuous Integration (CI) Support

Specular supports continuous model checking in CI, without rerunning the entire workflow for every code update. It reuses the model, properties, instrumentation, and analysis from the previous version, and updates only the parts affected by the changed code. The challenge is to focus on changed code without overlooking behaviors or properties it affects. Specular first identifies all actions in the model affected by the changed code and validates each against the new code in both directions—the model must admit the code behaviors, and the code must realize the model behaviors. It then validates property changes by enumerating reachable states on which the old and new properties disagree and requiring evidence that each difference is justified by the changed code; new behaviors not covered by existing properties trigger recreation of properties (§4.1). Model checking then preserves the changed actions and their interacting actions, while coarsening the remaining actions to their interfaces. In this way, Specular avoids regenerating unchanged artifacts and spending model checking budget exploring unrelated behaviors, substantially reducing the cost of checking an update.

## 7 Evaluation

Specular has been applied to many system projects. We maintain a list of bugs Specular found in open-source projects, which contains 1,350 bugs in 89 projects across nine programming languages (C, C#, C++, Rust, Go, Python, SQL, Erlang, and Java). Among them, 1,207 are new bugs (never reported), of which 661 have been confirmed so far (300 fixed). Appendix A presents more details of these bugs and Appendix B shows how Specular complements other formal techniques.

In §7.1, we discuss bugs we found using Specular during its development (for which we keep detailed information).

For the other evaluations (§7.2–§7.5), we apply Specular to six large projects—SONiC, MongoDB, NVFlare, CometBFT, SOFAJRaft, and GCC libgomp—representing OS, databases, ML systems, consensus protocols, and parallel programming libraries. These six projects are all widely used and maintained by major software companies. For each project, we target one core module: link manager of SONiC, chunk migration of MongoDB, job management of NVFlare, consensus module of CometBFT, Raft core of SOFAJRaft, and multitasking of libgomp. For all the experiments, we ran Specular v1.6.0 with Codex v0.167.0. We use GPT-6 Astra by default, except that GLM-5.3 is used for replaying buggy behaviors for cost-efficiency and for avoiding GPT-6’s cybersecurity guards [64] that aggressively block bug replay. Both GPT-6 Astra and GLM-5.3 are set with 1M context windows and `max` reasoning. All experiments are run on an Azure VM with a 96-core AMD EPYC 9V74 CPU and 384 GB of RAM. Customization in real-world deployments is discussed in §8.

### 7.1 Bugs Found

We applied Specular to 71 open-source projects in the course of its development (many were by request). Specular found 867 bugs. The bugs found by Specular are deep with severe consequences, such as deadlocks and system hangs [30, 27], data loss and corruption [76, 86], and service outage [61].

![Figure 9](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-9.svg)

**Figure 9**: Counterexample lengths of the 659 bugs found by Specular via model checking. BFS returns shortest counterexamples for safety invariants; Simulation does not. For liveness violations, the length counts the states before the loop.

Among the 867 bugs, Specular found 659 (76.0%) by model checking; the rest were found during the code comprehension and modeling stages. Of the 659 bugs surfaced by model checking, 587 were found by breadth-first search (BFS) which returns the shortest counterexamples for safety invariants. Figure 9 shows the lengths of these counterexamples with a median of 9 steps and a p90 of 30 steps. The other 72 were found by random simulation whose traces may not be the shortest. BFS sufficed for 587 (89.1%) of the 659 violations, showing that Specular’s scenario-based decomposition keeps each model’s state space tractable enough for model checking to reach the bug within a bounded time budget (A.2.3 gives a concrete example). The results also show that many bugs found by Specular are deep and take many steps to manifest.

Specular identified 3,048 correctness properties for the 71 projects (93.9% for safety and 6.1% for liveness). 24.8% are at the protocol level; 75.2% are at the implementation level.

We reported 262 bugs; 213 were confirmed (131 fixed). Only two bug reports were closed by developers without fixing the bugs. In both cases, developers acknowledged the buggy behaviors, but considered the bugs unlikely to manifest.

### 7.2 Comparison with Baseline Agents

We show that Specular significantly advances over standard agents despite their strong formal reasoning capabilities. We compare Specular against two baseline agentic approaches:

- **Agent-Raw.** Vanilla coding agents without additional skills, representing AI’s raw ability of bug finding.
- **Agent-TLA⁺.** Coding agents equipped with the official TLA⁺ skills and tools from the TLA⁺ foundation [41].

Both Agent-Raw and Agent-TLA⁺ use GPT-6 Astra and share the same prompts as Specular whenever they apply. We run Specular and the two baselines on the six projects (SONiC, MongoDB, NVFlare, CometBFT, SOFAJRaft, and libgomp).

**Bugs Found.** Figure 10 compares bugs found by the three approaches. Specular finds 194 bugs which cover all the bugs found by Agent-Raw and Agent-TLA⁺.

Agent-TLA⁺ found only 29 bugs. The official TLA⁺ skills teach agents how to write TLA⁺ specifications and to use tools. However, they do not instruct the agents how to effectively identify correctness properties and model systems (see §4.2). We find that agents often miss important components in the generated models such as error handling code, which is critical in reasoning about correctness.

Agent-Raw found 46 bugs, showing the strong bug finding capability of frontier agents. However, compared with Specular, its analysis falls short in breadth and depth. We find that Agent-Raw can hardly reason out behaviors that take multiple interleaved events with specific timing. For example, Specular found a bug [19] in CometBFT, which only manifests when a node crashes after saving its data block but before saving its state. Specular finds such bugs effectively through model checking, while Agent-Raw tends to miss them.

![Figure 10](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-10.svg)

**Figure 10**: Venn diagram of bugs found by Specular, Agent-Raw, and Agent-TLA⁺ on six open-source projects.

**False Positives.** Specular reports no false positive, while Agent-Raw and Agent-TLA⁺ report 19 and 5 false alarms, with false positive rates being 29% and 15%, respectively. We find that Agent-Raw commonly replays bugs it identifies from source code by writing invalid unit tests which craft illegal system states. The false positives reported by Agent-TLA⁺ all come with counterexamples. However, unlike Specular, Agent-TLA⁺ does not check conformance or use evolving loops to correct models and invariants. These false positives are all caused by models inconsistent with the code.

### 7.3 Ablation

**Table 1**: Ablation study of Specular using six open-source projects. Cost is in USD; Time is in hours.

<table>
<thead>
<tr>
<th align="left"></th>
<th colspan="3" align="center">Specular</th>
<th colspan="3" align="center">Specular<sub><em>noFM</em></sub></th>
<th colspan="3" align="center">Specular<sub><em>noTV</em></sub></th>
<th colspan="3" align="center">Specular<sub><em>noEL</em></sub></th>
</tr>
<tr>
<th align="left"><strong>System</strong></th>
<th align="right">Bugs</th>
<th align="center">Cost per bug</th>
<th align="right">Time</th>
<th align="right">Bugs</th>
<th align="center">Cost per bug</th>
<th align="right">Time</th>
<th align="right">Bugs</th>
<th align="center">Cost per bug</th>
<th align="right">Time</th>
<th align="right">Bugs</th>
<th align="center">Cost per bug</th>
<th align="right">Time</th>
</tr>
</thead>
<tbody>
<tr>
<td align="left">SONiC</td>
<td align="right">38</td>
<td align="right">&#36;12.47</td>
<td align="right">13.2</td>
<td align="right">22</td>
<td align="right">&#36;12.26</td>
<td align="right">4.3</td>
<td align="right">27</td>
<td align="right">&#36;23.69</td>
<td align="right">18.2</td>
<td align="right">27</td>
<td align="right">&#36;13.26</td>
<td align="right">7.7</td>
</tr>
<tr>
<td align="left">MongoDB</td>
<td align="right">18</td>
<td align="right">&#36;24.37</td>
<td align="right">16.6</td>
<td align="right">10</td>
<td align="right">&#36;19.37</td>
<td align="right">4.7</td>
<td align="right">15</td>
<td align="right">&#36;22.77</td>
<td align="right">15.9</td>
<td align="right">15</td>
<td align="right">&#36;15.67</td>
<td align="right">7.1</td>
</tr>
<tr>
<td align="left">NVFlare</td>
<td align="right">45</td>
<td align="right">&#36;8.72</td>
<td align="right">14.2</td>
<td align="right">28</td>
<td align="right">&#36;8.69</td>
<td align="right">3.7</td>
<td align="right">40</td>
<td align="right">&#36;8.48</td>
<td align="right">8.0</td>
<td align="right">39</td>
<td align="right">&#36;7.52</td>
<td align="right">5.4</td>
</tr>
<tr>
<td align="left">CometBFT</td>
<td align="right">35</td>
<td align="right">&#36;13.58</td>
<td align="right">13.5</td>
<td align="right">16</td>
<td align="right">&#36;15.07</td>
<td align="right">3.4</td>
<td align="right">34</td>
<td align="right">&#36;11.47</td>
<td align="right">11.2</td>
<td align="right">33</td>
<td align="right">&#36;10.35</td>
<td align="right">7.9</td>
</tr>
<tr>
<td align="left">SOFAJRaft</td>
<td align="right">36</td>
<td align="right">&#36;8.82</td>
<td align="right">12.9</td>
<td align="right">17</td>
<td align="right">&#36;9.51</td>
<td align="right">3.2</td>
<td align="right">31</td>
<td align="right">&#36;10.60</td>
<td align="right">13.4</td>
<td align="right">30</td>
<td align="right">&#36;8.10</td>
<td align="right">7.2</td>
</tr>
<tr>
<td align="left">libgomp</td>
<td align="right">22</td>
<td align="right">&#36;9.28</td>
<td align="right">9.1</td>
<td align="right">13</td>
<td align="right">&#36;8.05</td>
<td align="right">5.3</td>
<td align="right">19</td>
<td align="right">&#36;8.85</td>
<td align="right">7.2</td>
<td align="right">18</td>
<td align="right">&#36;10.54</td>
<td align="right">7.7</td>
</tr>
<tr>
<td align="left">Total</td>
<td align="right">194</td>
<td align="right">&#36;11.86</td>
<td align="right">79.5</td>
<td align="right">106</td>
<td align="right">&#36;11.45</td>
<td align="right">24.6</td>
<td align="right">166</td>
<td align="right">&#36;13.30</td>
<td align="right">73.9</td>
<td align="right">162</td>
<td align="right">&#36;10.25</td>
<td align="right">43.0</td>
</tr>
</tbody>
</table>

We present an ablation study to understand the utility of different components of Specular, including (1) formal modeling (§4.2), (2) trace validation (§5.1), and (3) evolving loops (§5.3). We implement three variants of Specular, each skipping one of the three components, referred to as Specular<sub>*noFM*</sub>, Specular<sub>*noTV*</sub>, and Specular<sub>*noEL*</sub>, respectively.

Table 1 shows the bug finding results of Specular, and the three variants, when applied to the six open-source projects as in §7.2. None reports a false positive.

**Formal Modeling.** A common opinion is that, with the advance of AI in formal reasoning, formal modeling would no longer be necessary. We received a request to skip TLA⁺ modeling in Specular, where AI tries to spot bugs and then directly attempts to replay bugs through evolving loops. We offered this configuration, i.e., Specular<sub>*noFM*</sub>. Specular<sub>*noFM*</sub> heavily relies on AI’s own capability; the hypothesis is that Specular<sub>*noFM*</sub> has lower token cost with stronger AI models.

Specular<sub>*noFM*</sub> finds 54.6% (106) of the bugs Specular found. The results show the impressive reasoning ability of frontier models like GPT-6 Astra. However, the results also show that formal methods like TLA⁺ and the Specular tooling (§6.1) add significant value to complement AI. A common pattern is that Specular<sub>*noFM*</sub> spots the buggy code regions but cannot pinpoint the precise condition of buggy behavior (e.g., the schedule); as a result, AI cannot replay bugs on the code and thus concludes no bug.

Moreover, though Specular<sub>*noFM*</sub> skips TLA⁺ modeling, as well as trace validation, its cost per bug is not reduced much (\$11.45 versus \$11.86). The reason is that Specular<sub>*noFM*</sub> ends up spending 1.8$\times$ more tokens on replaying bugs, due to a lack of precise guidance. Note that replaying uses GLM-5.3 which is about 88.6% cheaper than GPT-6 Astra.

**Trace Validation.** Another hypothesis is that trace validation may no longer have value given the frontier AI’s ability in formal modeling [13]. In fact, if it is the case, trace validation in Specular would not have high cost, as the validation would directly pass. We evaluate this with Specular<sub>*noTV*</sub>.

Specular<sub>*noTV*</sub> finds 85.6% (166) of the bugs Specular found. The results show that frontier AI can already write high-quality TLA⁺ models that largely match the implementation. However, without trace validation, the models still differ from code in many details. For example, CometBFT’s initial model accepted only 7 of 63 execution traces. Across the six projects, trace validation led to 140 changes to the models.

The model-code discrepancies impair bug finding. For example, in MongoDB-140429 [56], Specular<sub>*noTV*</sub> incorrectly simplified the model after a failed replay by removing the buggy retry path. This model failed trace validation in Specular which restored the path and found the bug.

Surprisingly, Specular<sub>*noTV*</sub> incurs higher cost per bug than Specular (\$13.30 versus \$11.86). Without trace validation, an error in the TLA⁺ model only surfaces during the replay of buggy behaviors on code; repairing models at this point is expensive, especially without guidance from real executions. In SOFAJRaft, for example, Specular<sub>*noTV*</sub> has to repair models 16 times during the replay; Specular only needs seven.

**Evolving Loops.** Lastly, we evaluate Specular<sub>*noEL*</sub>, which removes evolving loops and lets agents proceed on their own.

Specular<sub>*noEL*</sub> finds 83.5% (162) of the bugs Specular found. The results show that frontier AI does high-quality work, but still makes mistakes. For all six projects, Specular repaired both the TLA⁺ model and code instrumentation; in four projects, it also repaired properties. In total, it repaired 161 model errors, 55 instrumentation errors, and 7 property errors. Without evolving loops, the quality of these outputs degrades: imprecise models or properties hide bugs that could otherwise be found, or lead AI to wrongly discard true bugs. The outer loops converged in 2–5 iterations across six projects.

**Case Studies.** We present a few bugs found by Specular only, and explain why the variants failed to find them.

In MongoDB-140429 [56], Specular found a bug in retry code of data migration that can overwrite an acknowledged user write, as it does not recheck for data created after the initial check. Specular<sub>*noFM*</sub> identified the suspicious retry but failed to derive its precise triggering condition. Specular<sub>*noTV*</sub> found the violation but, after a replay failed, incorrectly removed the retry from its model. Specular<sub>*noEL*</sub> encountered the same failure but did not revisit the model, missing the bug.

In NVFlare-5891 [59], Specular found a bug where a job requesting only a subset of GPUs crashes, because the GPU manager expects all GPUs but sees only those assigned to the job. Specular<sub>*noFM*</sub> tested guessed GPU races but failed to exercise the specific problem. Specular<sub>*noTV*</sub> incorrectly abstracted away the configuration check that triggers the crash. Specular<sub>*noEL*</sub> observed failed traces after repairing the model but dismissed them without correcting the model.

In libgomp-129131 [28], resizing a task-dependence table frees the old table which consumers continue using, causing a use-after-free. Specular<sub>*noFM*</sub> skipped the relevant dependence handling code. Specular<sub>*noTV*</sub> assumed task dependences are always recorded correctly and omitted the buggy table behavior from its model. Specular<sub>*noEL*</sub> failed to revisit this incorrect modeling decision, when later validation exposed the discrepancy, and therefore missed the bug.

### 7.4 Value of Non-Code Artifacts

Specular identifies correctness properties from artifacts beyond source code, including comments, test cases, documents, issue databases, and revision history (§4.1). In our experience, non-code artifacts provide rich information that helps Specular to understand correctness properties. To quantify their value, we present a study that provides Specular with source code alone, with comments, and with test cases. We use the same six open-source projects. Internet access is disabled.

With source code alone, with comments, and with tests, Specular finds 51.0% (99), 60.8% (118), and 57.7% (112) of the bugs found with complete artifacts, respectively.

With code alone, we find that Specular infers high-level properties based on its understanding of the system. For example, it generalizes invariants it observes on specific paths to all paths and finds inconsistencies; it infers common-knowledge properties like a resource must not be used after it is freed.

Comments and test cases reveal properties that code does not state. In NVFlare, the comment on the job deletion API says that a job is deleted only if it is not running; a test checks that deleting a running job fails. With either artifact, Specular found a bug [60] that could delete a running job due to stale status data. The results corroborate prior work that infers invariants from comments, tests, and failures [82, 49, 48, 70].

Specular also infers many properties from the other types of artifacts. In NVFlare, Specular inferred an invariant that no job should be abandoned regardless of crashes in the HA mode by reading a commit that removed the only call that marked unfinished jobs as abandoned in HA. Specular also finds discrepancies between code and documents. For example, CometBFT’s documents say that empty state hashes from applications are allowed, while the storage code interprets an empty hash as indicating data written in an old format [20]. Additionally, artifacts like issue databases also help Specular to define scenarios more effectively. For example, Specular considered task rejection during configuration changes because it saw two issues report tasks lost after such rejections (which was omitted with code only).

### 7.5 Sensitivity to Coding Agents

Specular is empowered by AI agents; its effectiveness is influenced by AI’s ability. In addition to GPT-6 Astra, we apply Specular with GPT-6.1 Sol and GPT-6.1 Terra (with `max` effort) to the same six projects. Sol and Terra are lower tier AI models and are less capable than Astra. Figure 11 shows the results. We do not find any false positives in the results.

At a high level, more capable AI agents generate higher quality formal models and more properties. We find that stronger agents tend to generate models that cover target code more broadly and deeply. For example, bugs found with Astra span 78 source files, compared with 51 for Sol and 37 for Terra. Moreover, weaker agents often overlook important behaviors. In libgomp-129146 [29], Sol and Terra both incorrectly modeled holding a lock as preventing the OpenMP worker group from being freed, thereby missing a use-after-free bug found with Astra. We also observe that stronger agents develop more efficient scenario-based models. For example, for a crash safety property of CometBFT, Specular with Astra developed a scenario-based model that exposed a bug [19] with a single node setup; TLC found a counterexample within 12 minutes. With Sol, the same bug was found in a four-node setup; TLC took more than 30 minutes.

![Figure 11](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-11.svg)

**Figure 11**: Venn diagram of bugs found by Specular with GPT-6 Astra, GPT-6.1 Sol, and GPT-6.1 Terra on six projects.

Stronger agents also identify more properties. Specular with Astra, Sol, and Terra identified 174, 162, and 137 properties, respectively. For example, Specular with Astra derived a property from a patch [18] that every error during block sync must eventually be handled and found bugs accordingly. Neither Sol nor Terra inferred this property.

We observe that weaker agents create more false bug candidates. Specular with Astra, Sol, and Terra passed similar numbers of candidates to replay (252, 228, and 222), but only 194, 106, and 70 are considered true bugs. Thus, although weaker agents have lower token prices, they are less effective at finding bugs. The costs per bug of Specular with Astra, Sol, and Terra are \$11.86, \$6.48, and \$9.80, respectively.

## 8 Real-World Use Cases

We highlight a few use cases, where Specular is applied to open-source projects and production systems at major companies like Google, Microsoft, Nvidia, etc (more in A.2).

**Distributed Systems.** At Google, Specular is applied to production distributed systems such as Spanner [21], Bigtable [9], and Colossus [35], finding hundreds of bugs including critical correctness bugs in unreleased features. Beyond finding bugs, engineers find the generated invariants useful for understanding and improving the systems. One experiment introduces invariants back into the system as CHECK assertions, or a non-crashing variant called TCHECK which crashes in tests but logs and files bugs in production. This practice turns invariants for model checking into continuously checked properties of the production systems.

Specular has also been adopted by Apache Ozone and Ratis. The Ozone verification effort (see A.2.5) applies Specular across core storage and distributed system components and has found 381 bugs, including 379 previously unknown bugs.

**Operating Systems.** Specular has also been applied to OS kernels. Specular is applied to Microsoft NVX [55] and integrated into the project’s CI pipeline with continuous model checking (§6.2). When applied to OS kernels, Specular generates system call based tests—userspace programs that run on the target kernel in a VM and drive the kernel through system calls. Specular has also been applied to the system call layer of Asterinas, an open-source Rust OS, where it has found 76 bugs. In Linux kernel’s memory management subsystem, Specular has discovered bugs affecting page reference counting and allowing local privilege escalation.

**Simulation Infrastructure.** At Nvidia, Specular runs against caching and storage services of Omniverse [62] and against its simulation libraries like OpenUSD [73]. Nvidia engineers report that it is effective at closing gaps among documentation, code, and tests. They adapted Specular to use decision models for certain tasks, reducing its cost by about 20%. Specular substantially increased the rate at which issues were discovered. In the caching services, CI deliberately keeps broken variants of the models to guard against regressions.

## 9 Experience and Discussion

**Evolution of Specular Design.** Specular has evolved through multiple designs since we started the project in June 2025. At the time, frontier AI models such as GPT-4.1 and Claude Opus 4 struggled with formal languages like TLA⁺ and with formal modeling: they frequently produced syntax errors [13] and reproduced TLA⁺ models memorized from training data rather than modeling system-specific behavior [12]. Specular therefore initially translated source code to TLA⁺ nearly statement by statement, using RAG to repair errors and custom agents to drive the work, with occasional manual fixes.

We revamped the design from Dec. 2025 to Mar. 2026, as coding agents like Codex and Claude Code, powered by GPT-5.2 and Opus 4.6, became capable of reading software repositories, using tools, and iterating autonomously. We retired translation, RAG-based repair, and our own agent scaffolding. Instead, we turned Specular into a framework of skills and tools that orchestrated coding agents through detailed steps and provided templates for different kinds of systems.

Since June 2026, we have further retired the fixed steps and templates, replacing them with principled guidance and acceptance criteria. The components we retired share a common trait—they either did the AI’s work or prescribed detailed steps. We expect to retire more such mechanisms as AI improves. For example, larger context windows may eventually allow Specular to run its phases in a single session rather than reconstructing context across sessions.

**Bitter Lesson.** The evolution of Specular echoes Sutton’s “bitter lesson” [79]—methods that leverage computation eventually outperform those that encode human knowledge.

Early designs of Specular encoded much of our own understanding of how formal models should be constructed, first through translation-repair pipelines and later through prescribed workflows and templates. These mechanisms made weaker AI models useful, but became unnecessary and restrictive as coding agents improved. We therefore shifted our effort to providing principles, tools, and acceptance criteria. Specular teaches principles such as what properties to check and what abstractions to use, and provides tools such as TLC and the trace debugger, giving agents freedom to decide how to use them. As AI improves, we raise the criteria, e.g., trace validation now requires covering 95% of modeled actions.

Our current design sits on the right side of the bitter lesson. TLC contributes computation rather than encoded human knowledge—it exhaustively searches interleavings, message orderings, and failures that AI samples in its context. The mechanisms around this search (e.g., trace validation, model checking, and replay) provide externally checkable feedback rather than prescribing how to find bugs. Their role persists as AI agents keep improving—stronger agents can use the same search and feedback more effectively.

**From Model Checking to Proofs.** Specular started with model checking which offers a cost-efficient approach for bug finding. Formal proofs were too costly for users who have limited tokens. For example, proving a safety invariant for a ZooKeeper TLA⁺ model generated by Specular cost over \$2,000 using Opus 4.8. Recent advances in AI for formal proofs significantly reduce the cost and make formal proofs more accessible. The same ZooKeeper invariant takes \$130 using GPT-6 Astra. We are extending Specular to support formal proofs atop its design principle—using model checking to expose errors and help discover inductive invariants, while AI agents construct and iteratively repair proofs.

## 10 Related Work

Specular is enabled by decades of research on model checking [17]. For concurrent and distributed systems, TLA⁺ has been actively used to check system design and implementation [65, 57, 33, 36, 83, 84]; in essence, Specular makes model checking push-button and reduces the cost of formal reasoning. We realize that Specular constantly goes beyond simple automation—the quality of TLA⁺ models and properties generated by Specular constantly impresses us as domain experts; we had to admit that AI knows the codebase and its history deeper than us and its knowledge generalizes across projects.

Implementation-level model checking [90, 94, 31, 45, 51] avoids modeling effort by exploring state space directly at the code level; however, with an enormous number of code behaviors, it is hard to bound the state space in a general way.

For model-code conformance, early refinement-style validation requires strict state and action mappings between code and its model [74, 22]. Recent work [16, 36, 84, 34] relaxes this requirement by using TLA⁺’s nondeterminism to infer missing states and compose actions to align granularity [34]. As discussed in §3, Specular takes an agentic approach for code-to-model translation, a design decision that deliberately trades soundness for broad applicability.

Recently, TLA⁺ and other formal tools were “discovered” and increasingly used as agent skills to improve quality of AI-generated code [54, 47], e.g., developers from Anthropic and SpaceXSI show that TLA⁺ skills are effective in finding bugs during AI coding [80, 54]. Specular<sub>*noTV*</sub> and Specular<sub>*noEL*</sub> in §7.3 represent such efforts. We show that such skills are increasingly useful with frontier AI, but system principles like abstraction and conformance are essential when addressing large, complex codebases of real-world systems. (Specular is indexed by major agent-skill sharing services.)

Lastly, as recent work has shown the promise of leveraging frontier AI to automate formal proofs with reasonable cost [14, 23, 50, 11, 38, 75, 91, 95], Specular as a framework will be extended to incorporate proof techniques both for finding deep bugs and for providing stronger guarantees (see §9).

## 11 Closing Remarks

Our goal in developing Specular is to expand the reach of formal methods for improving the correctness and reliability of systems software. This goal has shaped both its design and its development as an open-source project. Specular demonstrates that push-button model checking is feasible with reasonable tradeoffs and a careful balance between AI and formal techniques. Our experience shows that reliable formal reasoning can be built atop imperfect (and often unreliable) AI agents and that principles and tools can significantly complement and strengthen AI in correctness reasoning of system code. Specular remains under active development, so we do not consider this work concluded. Specular will remain open source; we encourage the community to try and improve it.

<https://github.com/specular-org/Specular>

## Acknowledgements

The Specular project started from a hackathon effort to compete in the GenAI-accelerated TLA⁺ Challenge in June 2025. We thank the TLA⁺ Foundation for organizing the challenge and recognizing our work. We thank colleagues who provided valuable feedback during the development of Specular, including Ivan Andika, Marc Brooker, Zhizhen (Cathy) Cai, Claudia Cauli, Qingrong Chen, Neil Giridharan, Calvin Kong, Igor Konnov, Dmitry Kulagin, Timo Lang, Xiaozhou (Steve) Li, Matthew Malcomson, Darko Marinov, Tom McReynolds, Chris Newcombe, Sunil Pedapudi, Ruowen Qin, Yiming Su, Daniel Vasquez-Lopez, and Zhiting Zhu. We also thank Yiming Su, Emilie Ma, Finn Hackett, and Ivan Beschastnikh who participated in the early stage of the project. We are grateful to everyone who used Specular and provided feedback.

## References

- [1] Agarwal, A., Neamtu, N., Aggarwal, P., Kim, S., Limperg, J., Flamant, C., Shimizu, K., Parno, B., and Welleck, S. Verus-SpecGym: An Agentic Environment for Evaluating Specification Autoformalization. *arXiv:2605.26457* (May 2026).
- [2] Appel, A. W., Dockins, R., Hobor, A., Beringer, L., Dodds, J., Stewart, G., Blazy, S., and Leroy, X. *Program Logics for Certified Compilers*. Cambridge University Press, 2014, ch. 27.
- [3] Asterinas #4419. exFAT: after ftruncate, the range skipped by a write past EOF reads back the file’s old data instead of zeros. <https://github.com/asterinas/asterinas/issues/4419>, 2026.
- [4] Bornholt, J., Joshi, R., Astrauskas, V., Cully, B., Kragl, B., Markle, S., Sauri, K., Schleit, D., Slatton, G., Tasiran, S., Van Geffen, J., and Warfield, A. Using Lightweight Formal Methods to Validate a Key-Value Storage Node in Amazon S3. In *Proceedings of the ACM SIGOPS 28th Symposium on Operating Systems Principles (SOSP’21)* (Oct. 2021).
- [5] Brooker, M. Fifteen Years of Formal Methods at AWS. In *TLA+ Conference* (Apr. 2024). <https://youtu.be/HxP4wi4DhA0>.
- [6] Brooker, M. Building Correct Systems Software. <https://brooker.co.za/blog/2026/11/30/correctness.html>, Nov. 2026.
- [7] Cauli, C., Lang, T., Chen, S., Mouelhi, S., Jin, X., Bandopadhyay, S., Chen, X., Feng, Y., Song, H., Tang, L., Sheng, Z., and Srinath, A. S. Lessons Learned from Incorporating Formal Methods in Huawei Cloud Reliability. In *Proceedings of the 21st European Conference on Computer Systems (EuroSys’26)* (Apr. 2026).
- [8] Chajed, T., Tassarotti, J., Kaashoek, M. F., and Zeldovich, N. Verifying concurrent Go code in Coq with Goose. In *Proceedings of the 6th International Workshop on Coq for Programming Languages (CoqPL’20)* (Jan. 2020).
- [9] Chang, F., Dean, J., Ghemawat, S., Hsieh, W. C., Wallach, D. A., Burrows, M., Chandra, T., Fikes, A., and Gruber, R. E. Bigtable: A Distributed Storage System for Structured Data. In *Proceedings of the 7th USENIX Symposium on Operating Systems Design and Implementation (OSDI’06)* (Nov. 2006).
- [10] Chaudhuri, K., Doligez, D., Lamport, L., and Merz, S. The TLA+ Proof System: Building a Heterogeneous Verification Platform. In *Proceedings of the 7th International Colloquium on Theoretical Aspects of Computing (ICTAC’10)* (Sept. 2010).
- [11] Chaudhuri, S., Ferraiuolo, A., Kovsharov, A., Chajed, T., Schlesinger, S., Seth, K., Katz, J., Sutton, C., and Kohli, P. AlphaProof Code: Verifying Signal’s Security at the Machine-Code Level. <https://deepmind.google/documents/36/Formal_Verification_of_Signal_4.pdf>, Nov. 2026.
- [12] Cheng, Q., Tang, R., Ma, E., Hackett, F., He, P., Su, Y., Beschastnikh, I., Huang, Y., Ma, X., and Xu, T. Can LLMs model real-world systems in TLA+? <https://www.sigops.org/2026/can-llms-model-real-world-systems-in-tla>, May 2026.
- [13] Cheng, Q., Tang, R., Ma, E., Hackett, F., He, P., Su, Y., Beschastnikh, I., Huang, Y., Ma, X., and Xu, T. SysMoBench: Evaluating AI on Formally Modeling Complex Real-World Systems. In *Proceedings of the 14th International Conference on Learning Representations (ICLR’26)* (Apr. 2026).
- [14] Cheng, Q., Tang, R., Pial, S. M. R., Cai, Z. C., Su, Y., Clark, J., Thahmid, M., Sukanya, M. R., Newcombe, C., Konnov, I., Merz, S., Sun, X., Demirbas, M., Huang, Y., Kuppe, M. A., and Xu, T. TLAPS-Bench: Formally Proving Correctness of Real-World System Specifications with TLA⁺ Proof System. *arXiv:2611.02849* (Nov. 2026).
- [15] Chong, N., Cook, B., Kallas, K., Khazem, K., Monteiro, F. R., Schwartz-Narbonne, D., Tasiran, S., Tautschnig, M., and Tuttle, M. R. Code-Level Model Checking in the Software Development Workflow. In *Proceedings of the ACM/IEEE 42nd International Conference on Software Engineering: Software Engineering in Practice (ICSE-SEIP’20)* (2020).
- [16] Cirstea, H., Kuppe, M. A., Loillier, B., and Merz, S. Validating Traces of Distributed Programs against TLA+ Specifications. In *Proceedings of the 2024 International Conference on Software Engineering and Formal Methods (SEFM’24)* (Nov. 2024).
- [17] Clarke, E. M., and Emerson, E. A. Design and Synthesis of Synchronization Skeletons Using Branching-Time Temporal Logic. In *Logics of Programs* (1982).
- [18] CometBFT #5839. fix(blocksync): removeTimedoutPeers deadlock found via Byzantine prevote gossip race. <https://github.com/cometbft/cometbft/pull/5839>, 2026.
- [19] CometBFT #6169. Handshake panics after a crash during the first block when InitialHeight $>$ 1. <https://github.com/cometbft/cometbft/issues/6169>, 2026.
- [20] CometBFT #6179. block_results loses tx results when the app returns an empty AppHash. <https://github.com/cometbft/cometbft/issues/6179>, 2026.
- [21] Corbett, J. C., Dean, J., Epstein, M., Fikes, A., Frost, C., Furman, J., Ghemawat, S., Gubarev, A., Heiser, C., Hochschild, P., Hsieh, W., Kanthak, S., Kogan, E., Li, H., Lloyd, A., Melnik, S., Mwaura, D., Nagle, D., Quinlan, S., Rao, R., Rolig, L., Saito, Y., Szymaniak, M., Taylor, C., Wang, R., and Woodford, D. Spanner: Google’s Globally-Distributed Database. In *Proceedings of the 10th USENIX Symposium on Operating Systems Design and Implementation (OSDI’12)* (Oct. 2012).
- [22] Davis, A. J. J., Hirschhorn, M., and Schvimer, J. eXtreme Modelling in Practice. *Proceedings of the VLDB Endowment (PVLDB) 13*, 9 (May 2020).
- [23] Ding, H., Wang, Z., and Chen, H. FM-Agent: Scaling Formal Methods to Large Systems via LLM-Based Hoare-Style Reasoning. *arXiv:2604.11556* (2026).
- [24] Ernst, M. D., Cockrell, J., Griswold, W. G., and Notkin, D. Dynamically Discovering Likely Program Invariants to Support Program Evolution. In *Proceedings of the 21st International Conference on Software Engineering (ICSE’99)* (May 1999).
- [25] Fonseca, P., Zhang, K., Wang, X., and Krishnamurthy, A. An Empirical Study on the Correctness of Formally Verified Distributed Systems. In *Proceedings of the 12th European Conference on Computer Systems (EuroSys’17)* (Apr. 2017).
- [26] Gao, L., Schulman, J., and Hilton, J. Scaling Laws for Reward Model Overoptimization. In *Proceedings of the 40th International Conference on Machine Learning (ICML’23)* (July 2023).
- [27] GCC #124620. [libgomp] Deadlock in omp_fulfill_event when called from unshackled thread without dependent tasks. <https://gcc.gnu.org/bugzilla/show_bug.cgi?id=124620>, 2026.
- [28] GCC #129131. taskwait depend(inout: omp_all_memory) uses the freed dependence hash table. <https://gcc.gnu.org/bugzilla/show_bug.cgi?id=129131>, 2026.
- [29] GCC #129146. omp_fulfill_event from a non-OpenMP thread can use the team after gomp_team_end has freed it. <https://gcc.gnu.org/bugzilla/show_bug.cgi?id=129146>, 2026.
- [30] GCC Commit 72d86fe. libgomp: Inline ‘gomp_barrier_state_is_incremented’. <https://gcc.gnu.org/git/?p=gcc.git;a=commit;h=72d86fead1f8e30159122508abc3c0c71d3d2b53>, 2026.
- [31] Guo, H., Wu, M., Zhou, L., Hu, G., Yang, J., and Zhang, L. Practical Software Model Checking via Dynamic Interface Reduction. In *Proceedings of the 23rd ACM Symposium on Operating Systems Principles (SOSP’11)* (Oct. 2011).
- [32] Hackett, F., and Beschastnikh, I. TraceLinking Implementations with Their Verified Designs. *Proceedings of the ACM on Programming Languages (PACMPL) 9*, OOPSLA2 (Oct. 2025).
- [33] Hackett, F., Rowe, J., and Kuppe, M. A. Understanding Inconsistency in Azure Cosmos DB with TLA+. In *Proceedings of the 45th International Conference on Software Engineering: Software Engineering in Practice (ICSE-SEIP’23)* (May 2023).
- [34] Hackett, F., Wrench, E., Macko, P., Davis, A. J. J., Wei, Y., and Beschastnikh, I. OmniLink: Specification-Based Trace Validation of Concurrent Systems with Substep Linearizability. *arXiv:2601.11836* (Jan. 2026).
- [35] Hildebrand, D., and Serenyi, D. Colossus under the hood: a peek into Google’s scalable storage system. <https://cloud.google.com/blog/products/storage-data-transfer/a-peek-behind-colossus-googles-file-system>, Apr. 2021.
- [36] Howard, H., Kuppe, M. A., Ashton, E., Chamayou, A., and Crooks, N. Smart Casual Verification of the Confidential Consortium Framework. In *Proceedings of the 22nd USENIX Symposium on Networked Systems Design and Implementation (NSDI’25)* (Apr. 2025).
- [37] Hunt, P., Konar, M., Junqueira, F. P., and Reed, B. ZooKeeper: Wait-free coordination for Internet-scale systems. In *Proceedings of the 2010 USENIX Annual Technical Conference (USENIX ATC’10)* (June 2010).
- [38] Kaashoek, M. F., and Zeldovich, N. Extending concurrent separation logic to the hardware level to verify the xv6 OS kernel on RISC-V with AI agents. *arXiv:2609.04043* (Sept. 2026).
- [39] Konnov, I., Kukovec, J., and Tran, T.-H. TLA+ Model Checking Made Symbolic. *Proceedings of the ACM on Programming Languages (PACMPL) 3*, OOPSLA (Oct. 2019).
- [40] Krentsel, A., Agarwal, S., Cemri, M., Liu, S., Sankhe, S., Mao, Z., Zaharia, M., and Stoica, I. Reality Is the Final Verifier: On Two Key Gaps in Agentic Software Engineering. *arXiv:2609.12039* (Sept. 2026).
- [41] Kuppe, M. A., and Kulagin, D. tlaplus/AgentSkills. <https://github.com/tlaplus/AgentSkills>, Jan. 2026.
- [42] Kuppe, M. A., Lamport, L., and Ricketts, D. The TLA+ Toolbox. In *Proceedings of the 5th Workshop on Formal Integrated Development Environment (F-IDE’19)* (Oct. 2019).
- [43] Lamport, L. The Temporal Logic of Actions. *ACM Transactions on Programming Languages and Systems (TOPLAS) 16*, 3 (May 1994).
- [44] Lamport, L. *Specifying Systems: The TLA+ Language and Tools for Hardware and Software Engineers*. Addison-Wesley, 2002.
- [45] Leesatapornwongsa, T., Hao, M., Joshi, P., Lukman, J. F., and Gunawi, H. S. SAMC: Semantic-Aware Model Checking for Fast Discovery of Deep Bugs in Cloud Systems. In *Proceedings of the 11th USENIX Symposium on Operating Systems Design and Implementation (OSDI’14)* (Oct. 2014).
- [46] Li, A., Desai, A., and Padhye, R. Feedback-guided Adaptive Testing of Distributed Systems Designs. In *Proceedings of the 23rd USENIX Symposium on Networked Systems Design and Implementation (NSDI’26)* (May 2026).
- [47] Lorica, B. Maybe we’ve been thinking about verification backwards. <https://gradientflow.com/what-if-coding-agents-could-take-bigger-risks>, Nov. 2026.
- [48] Lou, C., Jing, Y., and Huang, P. Demystifying and Checking Silent Semantic Violations in Large Distributed Systems. In *Proceedings of the 16th USENIX Symposium on Operating Systems Design and Implementation (OSDI’22)* (July 2022).
- [49] Lou, C., Parikesit, D. S., Huang, Y., Yang, Z., Diwangkara, S., Jing, Y., Kistijantoro, A. I., Yuan, D., Nath, S., and Huang, P. Deriving Semantic Checkers from Tests to Detect Silent Failures in Production Distributed Systems. In *Proceedings of the 19th USENIX Symposium on Operating Systems Design and Implementation (OSDI’25)* (July 2025).
- [50] Lucas, K., Lynch, A., Tong, L., Champine, L., Straznickas, Z., Distefano, D., Agrawal, H., Ben Asher, E., Berhanu, C., Howell, A., Jawhar, S., Rohlf, C., Zeldovich, N., Carlini, N., Agrawal, R., and Gross, J. LLMs are making formal software verification feasible at a much larger scale. <https://www.anthropic.com/research/formal-verification>, Oct. 2026.
- [51] Lukman, J. F., Ke, H., Stuardo, C. A., Suminto, R. O., Kurniawan, D. H., Simon, D., Priambada, S., Tian, C., Ye, F., Leesatapornwongsa, T., Gupta, A., Lu, S., and Gunawi, H. S. FlyMC: Highly Scalable Testing of Complex Interleavings in Distributed Systems. In *Proceedings of the 14th European Conference on Computer Systems (EuroSys’19)* (Mar. 2019).
- [52] Ma, L., Liu, S., Li, Y., Xie, X., and Bu, L. SpecGen: Automated Generation of Formal Program Specifications via Large Language Models. In *Proceedings of the IEEE/ACM 47th International Conference on Software Engineering (ICSE’25)* (Apr. 2025).
- [53] Malcomson, M. [PATCH 4/5] libgomp: Removing one barrier in non-nested thread loop. <https://gcc.gnu.org/pipermail/gcc-patches/2026-March/711351.html>, 2026.
- [54] Mészáros, A., Ujváry, S., Strelbytska, K., Szilágyi, B., and Huszár, F. The internet discovers TLA+. Now what? <https://reasonable.io/blog/tla-tutorial>, Sept. 2026.
- [55] Microsoft. microsoft/nvx. <https://github.com/microsoft/nvx>, Aug. 2026.
- [56] MongoDB SERVER-140429. Migration recipient can overwrite an acknowledged same-\_id document when the transferMods upsert retries after a write conflict. <https://jira.mongodb.org/browse/SERVER-140429>, 2026.
- [57] Newcombe, C., Rath, T., Zhang, F., Munteanu, B., Brooker, M., and Deardeuff, M. How Amazon Web Services Uses Formal Methods. *Communications of the ACM (CACM) 58*, 4 (Apr. 2015).
- [58] NVFlare #5295. Prevent failed FedAvg callbacks from publishing partial aggregates. <https://github.com/NVIDIA/NVFlare/pull/5295>, 2026.
- [59] NVFlare #5891. Client job process fails at startup when a job requests fewer GPUs than the site’s GPUResourceManager pool. <https://github.com/NVIDIA/NVFlare/issues/5891>, 2026.
- [60] NVFlare #5934. Deleting a job just as it starts leaves it running and holding a scheduler slot. <https://github.com/NVIDIA/NVFlare/issues/5934>, 2026.
- [61] NVFlare #5940. Deleting a queued job during the scheduler’s job-store scan can stop job scheduling. <https://github.com/NVIDIA/NVFlare/issues/5940>, 2026.
- [62] NVIDIA. NVIDIA Omniverse. <https://www.nvidia.com/en-us/omniverse/>.
- [63] Ongaro, D., and Ousterhout, J. In Search of an Understandable Consensus Algorithm. In *Proceedings of the 2014 USENIX Annual Technical Conference (USENIX ATC’14)* (June 2014).
- [64] OpenAI. GPT-6 Astra System Card. <https://deploymentsafety.openai.com/gpt-6-astra>, Sept. 2026.
- [65] Ouyang, L., Sun, X., Tang, R., Huang, Y., Jivrajani, M., Ma, X., and Xu, T. Multi-Grained Specifications for Distributed System Model Checking and Verification. In *Proceedings of the 20th European Conference on Computer Systems (EuroSys’25)* (Mar. 2025).
- [66] Ozone HDDS-15926. Umbrella for Ozone TLA+ verification effort. <https://issues.apache.org/jira/browse/HDDS-15926>, 2026.
- [67] Padhye, R., and Wayne, H. Verifying formal models of Raft implementations. <https://antithesis.com/blog/2026/verifying-formal-models/#formally-modeling-raft-implementations>, Nov. 2026.
- [68] Pan, A., Bhatia, K., and Steinhardt, J. The Effects of Reward Misspecification: Mapping and Mitigating Misaligned Models. In *Proceedings of the 10th International Conference on Learning Representations (ICLR’22)* (Apr. 2022).
- [69] Pan, A., Jones, E., Jagadeesan, M., and Steinhardt, J. Feedback Loops With Language Models Drive In-Context Reward Hacking. In *Proceedings of the 41st International Conference on Machine Learning (ICML’24)* (July 2024).
- [70] Parikesit, D., and Lou, C. Once Bitten, Still Shy: Can We Prevent Cloud Systems from Repeating Their Mistakes? In *Proceedings of the 24th ACM Workshop on Hot Topics in Networks (HotNets’25)* (Nov. 2025).
- [71] Pei, K., Bieber, D., Shi, K., Sutton, C., and Yin, P. Can Large Language Models Reason about Program Invariants? In *Proceedings of the 40th International Conference on Machine Learning (ICML’23)* (July 2023).
- [72] Peng, Y., Tian, H., Zhang, J., Li, R., Chen, C., Jiang, J., Xian, J., Wang, X., Xu, C., Zhou, D., Luo, Y., Yan, S., and Zhang, Y. Asterinas: A Linux ABI-Compatible, Rust-Based Framekernel OS with a Small and Sound TCB. In *Proceedings of the 2025 USENIX Annual Technical Conference (USENIX ATC’25)* (July 2025).
- [73] Pixar Animation Studios. Universal Scene Description (OpenUSD). <https://openusd.org/release/index.html>.
- [74] Pressler, R. Verifying Software Traces Against a Formal Specification with TLA+ and TLC. <https://pron.github.io/files/Trace.pdf>, 2018.
- [75] Qin, J., Du, A., Zhang, D., Lentz, M., and Zhuo, D. Can Large Language Models Verify System Software? A Case Study Using FSCQ as a Benchmark. In *Proceedings of the 2025 Workshop on Hot Topics in Operating Systems (HotOS’25)* (May 2025).
- [76] Ratis #1650. RATIS-2644. Follower AppendEntries should recheck current term before replying. <https://github.com/apache/ratis/pull/1650>, 2026.
- [77] ScyllaDB #29226. raft: include demoted voters in read barrier during joint config. <https://github.com/scylladb/scylladb/pull/29226>, 2026.
- [78] Sun, X., Ma, W., Gu, J. T., Ma, Z., Chajed, T., Howell, J., Lattuada, A., Padon, O., Suresh, L., Szekeres, A., and Xu, T. Anvil: Verifying Liveness of Cluster Management Controllers. In *Proceedings of the 18th USENIX Symposium on Operating Systems Design and Implementation (OSDI’24)* (July 2024).
- [79] Sutton, R. The Bitter Lesson. <http://www.incompleteideas.net/IncIdeas/BitterLesson.html>, Mar. 2019.
- [80] Tan, L. All Code Is Slop (Except Mine). <https://www.youtube.com/watch?v=O_zcc6Xl12g&t=650s>, Nov. 2026.
- [81] Tan, L. pstack. <https://github.com/cursor/plugins/tree/main/pstack>, 2026.
- [82] Tan, L., Yuan, D., Krishna, G., and Zhou, Y. /\*iComment: Bugs or Bad Comments?\*/. In *Proceedings of the 21st ACM SIGOPS Symposium on Operating Systems Principles (SOSP’07)* (Oct. 2007).
- [83] Tang, R., Sun, X., Huang, Y., Wei, Y., Ouyang, L., and Ma, X. SandTable: Scalable Distributed System Model Checking with Specification-Level State Exploration. In *Proceedings of the 19th European Conference on Computer Systems (EuroSys’24)* (Apr. 2024).
- [84] Tang, R., Wang, M., Sun, X., Huang, L., Huang, Y., and Ma, X. Converos: Practical Model Checking for Verifying Rust OS Kernel Concurrency. In *Proceedings of the 2025 USENIX Annual Technical Conference (USENIX ATC’25)* (July 2025).
- [85] Temporal #12043. Preserve Nexus start-to-close timeout after deferred cancellation. <https://github.com/temporalio/temporal/pull/12043>, 2026.
- [86] vsr-rs #12. kvstore accepts an unterminated peer frame at EOF, changing a PUT value. <https://github.com/penberg/vsr-rs/issues/12>, 2026.
- [87] Wang, S. J., Pei, K., and Yang, J. SmartInv: Multimodal Learning for Smart Contract Invariant Inference. In *Proceedings of the 45th IEEE Symposium on Security and Privacy (IEEE S&P’24)* (May 2024).
- [88] Wayne, H. Weak and Strong Fairness. <https://www.hillelwayne.com/post/fairness>, July 2020.
- [89] Wen, C., Cao, J., Su, J., Xu, Z., Qin, S., He, M., Li, H., Cheung, S.-C., and Tian, C. Enchanting Program Specification Synthesis by Large Language Models Using Static Analysis and Program Verification. In *Proceedings of the 36th International Conference on Computer Aided Verification (CAV’24)* (July 2024).
- [90] Yabandeh, M., Knežević, N., Kostić, D., and Kuncak, V. CrystalBall: Predicting and Preventing Inconsistencies in Deployed Distributed Systems. In *Proceedings of the 6th USENIX Symposium on Networked Systems Design and Implementation (NSDI’09)* (Apr. 2009).
- [91] Yang, C., Neamtu, N., Hawblitzel, C., Lorch, J. R., and Lu, S. VeruSAGE-Bench: A Benchmark Suite for Rust System Verification. In *Proceedings of the 40th Annual Conference on Neural Information Processing Systems, Evaluations and Datasets Track (NeurIPS’26)* (Dec. 2026).
- [92] Yang, F., Li, X., Wang, S., An, J., Sun, Z., Feng, S., Wang, W., Wang, W., Zhan, N., and Xu, F. How Powerful are LLMs in Generating Formal Program Specifications? In *Proceedings of the 43rd International Conference on Machine Learning (ICML’26)* (July 2026).
- [93] Yang, F., Ma, X., Wang, S., Xu, X., Cao, Q., Zhan, N., Li, X., and Gu, B. Integrating Symbolic Execution with LLMs for Automated Generation of Program Specifications. *arXiv:2506.09550* (2026).
- [94] Yang, J., Chen, T., Wu, M., Xu, Z., Liu, X., Lin, H., Yang, M., Long, F., Zhang, L., and Zhou, L. MODIST: Transparent Model Checking of Unmodified Distributed Systems. In *Proceedings of the 6th USENIX Symposium on Networked Systems Design and Implementation (NSDI’09)* (Apr. 2009).
- [95] Yao, J., Zhou, Z., Chen, W., and Cui, W. Leveraging Large Language Models for Automated Proof Synthesis in Rust. *arXiv:2311.03739* (Nov. 2023).
- [96] Yin, Z., Yuan, D., Zhou, Y., Pasupathy, S., and Bairavasundaram, L. How Do Fixes Become Bugs? A Comprehensive Characteristic Study on Incorrect Fixes in Commercial and Open Source Operating Systems. In *Proceedings of the 19th ACM SIGSOFT Symposium and the 13th European Conference on Foundations of Software Engineering (ESEC/FSE’11)* (Sept. 2011).
- [97] Yu, Y., Manolios, P., and Lamport, L. Model Checking TLA+ Specifications. In *Proceedings of the 10th IFIP WG 10.5 Advanced Research Working Conference on Correct Hardware Design and Verification Methods (CHARME’99)* (Sept. 1999).
- [98] Zhang, Y., Zhang, M., Su, J., Sun, Y., Chen, J., and Zhang, H. Towards Verifiable LLM Infra. <https://haoailab.com/blogs/verifiable-llm-infra>, Nov. 2026.

## Appendix A Bug Details

We have discussed the bugs found by Specular in §7. In this section, we provide more details about the bugs found in open-source projects which we are aware of—we either applied Specular to the projects during the course of our development of Specular [^1] or were informed by the developers who used Specular. Note that Specular is under active development and its design has evolved over time (see §9); many bugs were found in early versions of Specular. We believe that all the bugs can be found by the latest version of Specular at the time of writing (v1.6.0), but we do not have resources to rerun Specular on the large number of projects.

[^1]: For our own development, we applied Specular only to core components of these projects due to limited token budget.

**Table 2**: The numbers of bugs found by Specular in each evaluated system. “New” refers to new bugs and the numbers in “()” refer to bugs that were confirmed by the developers.

| **System** | **Type** | **Lang.** | **New** | **Total** | **System** | **Type** | **Lang.** | **New** | **Total** |
| :--- | :--- | :--- | ---: | ---: | :--- | :--- | :--- | ---: | ---: |
| [Algorand](https://github.com/algorand/go-algorand) | BFT | Go | 2 (0) | 2 | [MongoDB](https://github.com/mongodb/mongo) | Database | C++ | 23 (1) | 30 |
| [Apache Ratis](https://github.com/apache/ratis) | Raft | Java | 4 (4) | 4 | [MuJoCo Warp](https://github.com/google-deepmind/mujoco_warp) | Physics engine | Python | 2 (2) | 2 |
| [Apache Solr Operator](https://github.com/apache/solr-operator) | Kubernetes operator | Go | 5 (3) | 6 | [N2Paxos](https://github.com/imdea-software/swiftpaxos) | Paxos | Go | 3 (0) | 3 |
| [Aptos](https://github.com/aptos-labs/aptos-core) | BFT | Rust | 2 (0) | 2 | [Nanvix](https://github.com/nanvix/nanvix) | OS | Rust | 16 (16) | 16 |
| [arc-swap](https://github.com/vorner/arc-swap) | Concurrency | Rust | 11 (3) | 17 | [Nebula Graph](https://github.com/vesoft-inc/nebula) | Database | C++ | 4 (0) | 5 |
| [Asterinas](https://github.com/asterinas/asterinas) | OS | Rust | 61 (30) | 76 | [Newton](https://github.com/newton-physics/newton) | Physics engine | Python | 3 (3) | 3 |
| [async-raft](https://github.com/async-raft/async-raft) | Raft | Rust | 8 (0) | 8 | [NuRaft](https://github.com/eBay/NuRaft) | Raft | C++ | 3 (1) | 3 |
| [Autobahn](https://github.com/neilgiri/autobahn-artifact) | BFT | Rust | 21 (16) | 21 | [NVFlare](https://github.com/NVIDIA/NVFlare) | ML system | Python | 70 (29) | 78 |
| [Babylon](https://github.com/babylonlabs-io/babylon) | BFT | Go | 6 (0) | 8 | [OCUDU](https://gitlab.com/ocudu/ocudu) | 5G RAN | C++ | 35 (8) | 35 |
| [Besu](https://github.com/hyperledger/besu) | BFT | Java | 2 (1) | 3 | [OpenCBDC](https://github.com/mit-dci/opencbdc-tx) | 2PC | C++ | 1 (0) | 2 |
| [braft](https://github.com/baidu/braft) | Raft | C++ | 4 (0) | 5 | [OpenUSD](https://github.com/PixarAnimationStudios/OpenUSD) | Graphics | C++ | 12 (4) | 12 |
| [cass-operator](https://github.com/k8ssandra/cass-operator) | Kubernetes operator | Go | 4 (2) | 7 | [OpenVMM](https://github.com/microsoft/openvmm) | VMM | Rust | 1 (1) | 1 |
| [CCC](https://github.com/anthropics/claudes-c-compiler) | Compiler | Rust | 2 (0) | 2 | [Ozone](https://github.com/apache/ozone) | Storage | Java | 379 (379) | 381 |
| [CloudNativePG](https://github.com/cloudnative-pg/cloudnative-pg) | Kubernetes operator | Go | 1 (0) | 1 | [Papaya](https://github.com/ibraheemdev/papaya) | Concurrency | Rust | 6 (2) | 6 |
| [CometBFT](https://github.com/cometbft/cometbft) | BFT | Go | 29 (1) | 44 | [PhysX](https://github.com/NVIDIA-Omniverse/PhysX) | Physics engine | C++/Python | 9 (1) | 9 |
| [Cosmos](https://github.com/NVIDIA/cosmos) | ML system | Python | 4 (4) | 4 | [Ra](https://github.com/rabbitmq/ra) | Raft | Erlang | 7 (7) | 7 |
| [crossbeam-channel](https://github.com/crossbeam-rs/crossbeam) | Concurrency | Rust | 0 (0) | 1 | [raft-java](https://github.com/wenweihu86/raft-java) | Raft | Java | 2 (0) | 5 |
| [crossbeam-deque](https://github.com/crossbeam-rs/crossbeam) | Concurrency | Rust | 2 (1) | 2 | [RedisRaft](https://github.com/RedisLabs/redisraft) | Raft | C | 2 (0) | 2 |
| [crossbeam-epoch](https://github.com/crossbeam-rs/crossbeam) | Concurrency | Rust | 0 (0) | 2 | [Resonate](https://github.com/resonatehq/resonate-pg) | Durable execution | SQL | 6 (6) | 6 |
| [crossbeam-skiplist](https://github.com/crossbeam-rs/crossbeam) | Concurrency | Rust | 5 (0) | 6 | [RethinkDB](https://github.com/rethinkdb/rethinkdb) | Database | C++ | 1 (1) | 2 |
| [dotNext](https://github.com/dotnet/dotNext) | Raft | C# | 5 (4) | 5 | [Rigtorp MPMCQueue](https://github.com/rigtorp/MPMCQueue) | Concurrency | C++ | 1 (1) | 1 |
| [DPDK](https://github.com/DPDK/dpdk) | Concurrency | C | 1 (0) | 1 | [rippled](https://github.com/XRPLF/rippled) | BFT | C++ | 1 (0) | 1 |
| [Dragonboat](https://github.com/lni/dragonboat) | Raft | Go | 1 (0) | 1 | [RocksDB](https://github.com/meta/rocksdb) | Database | C++ | 5 (0) | 5 |
| [eliben/raft](https://github.com/eliben/raft) | Raft | Go | 4 (4) | 4 | [scc](https://github.com/wvwwvwwv/scalable-concurrent-containers) | Concurrency | Rust | 0 (0) | 1 |
| [EPaxos](https://github.com/imdea-software/swiftpaxos) | Paxos | Go | 3 (0) | 3 | [ScyllaDB](https://github.com/scylladb/scylladb) | Database | C++ | 1 (1) | 1 |
| [etcd/raft](https://github.com/etcd-io/raft) | Raft | Go | 1 (0) | 2 | [SlateDB](https://github.com/slatedb/slatedb) | Database | Rust | 3 (2) | 5 |
| [FoundationPose](https://github.com/NVlabs/FoundationPose) | ML system | Python | 2 (0) | 2 | [SOFAJRaft](https://github.com/sofastack/sofa-jraft) | Raft | Java | 39 (3) | 43 |
| [FoundationStereo](https://github.com/NVlabs/FoundationStereo) | ML system | Python | 3 (0) | 3 | [Solana](https://github.com/anza-xyz/agave) | BFT | Rust | 0 (0) | 8 |
| [FRR](https://github.com/FRRouting/frr) | Routing | C | 1 (0) | 2 | [SONiC](https://github.com/sonic-net) | Network OS | C/C++/Rust | 115 (6) | 134 |
| [goraft](https://github.com/goraft/raft) | Raft | Go | 5 (0) | 5 | [spdm-rs](https://github.com/ccc-spdm-tools/spdm-rs) | SPDM | Rust | 53 (9) | 57 |
| [guava-retrying](https://github.com/rholder/guava-retrying) | Retry library | Java | 23 (0) | 27 | [Specular](https://github.com/specular-org/Specular) | Verification | Python | 12 (12) | 12 |
| [HashiCorp memberlist](https://github.com/hashicorp/memberlist) | SWIM | Go | 2 (0) | 5 | [SREGym](https://github.com/SREGym/SREGym) | Benchmark | Python | 4 (4) | 6 |
| [HashiCorp Raft](https://github.com/hashicorp/raft) | Raft | Go | 2 (2) | 3 | [Substrate](https://github.com/paritytech/substrate) | BFT | Rust | 0 (0) | 1 |
| [HotShot](https://github.com/EspressoSystems/HotShot) | BFT | Rust | 6 (1) | 6 | [Sui](https://github.com/MystenLabs/sui) | BFT | Rust | 2 (0) | 2 |
| [Isaac GR00T](https://github.com/NVIDIA/Isaac-GR00T) | Robotics | Python | 3 (0) | 3 | [SwiftPaxos](https://github.com/imdea-software/swiftpaxos) | Paxos | Go | 2 (2) | 2 |
| [Isaac Lab](https://github.com/isaac-sim/IsaacLab) | Robotics | Python | 3 (3) | 3 | [Tarantool](https://github.com/tarantool/tarantool) | Database | C | 1 (0) | 1 |
| [Kanal](https://github.com/fereidani/kanal) | Concurrency | Rust | 3 (1) | 3 | [Temporal](https://github.com/temporalio/temporal) | Durable execution | Go | 15 (4) | 15 |
| [Kaolin](https://github.com/NVIDIAGameWorks/kaolin) | ML system | Python | 2 (0) | 2 | [TiKV](https://github.com/tikv/raft-rs) | Raft | Rust | 3 (1) | 4 |
| [lease-client](https://github.com/marcbrooker/lease-client) | Distributed lock | Rust | 26 (25) | 26 | [TLAPS Bench](https://github.com/specular-org/TLAPS-Bench) | Benchmark | Python | 7 (7) | 7 |
| [left-right](https://github.com/jonhoo/left-right) | Concurrency | Rust | 2 (1) | 3 | [Tokio](https://github.com/tokio-rs/tokio) | Concurrency | Rust | 2 (0) | 2 |
| [libgomp](https://github.com/gcc-mirror/gcc) | OpenMP | C | 14 (8) | 22 | [vsr-rs](https://github.com/penberg/vsr-rs) | VSR | Rust | 4 (4) | 4 |
| [libomp](https://github.com/llvm/llvm-project) | OpenMP | C++ | 1 (0) | 1 | [Warp](https://github.com/NVIDIA/warp) | Physics engine | Python | 5 (2) | 5 |
| [libspdm](https://github.com/DMTF/libspdm) | SPDM | C | 40 (18) | 51 | [willemt/raft](https://github.com/willemt/raft) | Raft | C | 5 (0) | 5 |
| [LiteBox](https://github.com/microsoft/litebox) | OS | Rust | 9 (3) | 9 | [XOXNO Lending](https://github.com/XOXNO/rs-lending-xlm) | Smart contract | Rust | 6 (6) | 6 |
| [Milvus](https://github.com/milvus-io/milvus) | Database | Go | 1 (1) | 1 |  |  |  |  |  |
| **Total** |  |  |  |  |  |  |  | **1,207 (661)** | **1,350** |

### A.1 Overview

Table 2 lists the 89 open-source projects and the 1,350 bugs found in these projects. Specular is not limited to classic distributed and concurrent systems. The 89 projects span many types, including OS, databases and storage, parallel programming libraries, network and security protocols, and infrastructure for machine learning, robotics, and simulation. In essence, Specular is effective for systems that benefit from state-machine reasoning.

Specular found many dormant bugs that were introduced a long time ago, indicating that they are hard to find by state-of-the-art techniques. We measured the age of new bugs by tracing them through the commit history of their projects. We nail the commit that introduces the bug—the earliest commit at which the same sequence of events occurs—and record the time it reached the main branch. For 168 bugs, the bug was introduced in the initial commit of the project. Figure 12 shows the distribution of the ages of new bugs found by Specular. The median is 3.2 years, and 52 bugs are older than ten years (the oldest one was introduced in 2008).

### A.2 Case Studies

We present case studies of applying Specular to five systems of different types and characteristics.

#### A.2.1 Temporal

Temporal is a durable execution engine that applications use to run long-running workflows. For each workflow, it persists every step, retries the steps that fail, and enforces their timeouts. Most of its logic is not a protocol but a set of features, such as updating a running workflow, resetting a workflow to an early checkpoint, and calling an operation in another service. These features share a common challenge that the events are asynchronous—a request can be retried, a response can be delayed or lost, a timer can fire, and a cancellation or a callback can arrive at any time. Each feature has its own tests, and the bugs appear when several such events meet in an order that developers did not anticipate. Specular models the state that Temporal persists for a workflow and makes each of these events a separate action, so that model checking explores the orders in which they can occur. The correctness properties are the guarantees that Temporal gives to applications. For example, a retried request must take effect only once, and an operation with a timeout must end by its deadline. Specular found 15 new bugs in Temporal’s History and Matching services.

![Figure 12](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-12.svg)

**Figure 12**: Distribution of the ages of the 1,207 new bugs found by Specular.

![Figure 13](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-13.svg)

**Figure 13**: A new bug Specular found in Temporal [85].

Figure 13 presents one of these bugs [85]. A workflow calls an operation in another service with a timeout, and requests to cancel it before the service has replied to the start request. Temporal defers the cancellation, and when the reply arrives, it sends the cancellation and returns without creating the timer for the timeout. The service acknowledges the cancellation, but the operation is still running. The timeout never fires, and the workflow waits forever. The bug appears only if the cancellation arrives in the window between the start request and its reply. The bug was fixed after we reported it.

#### A.2.2 Asterinas

Asterinas is an operating system (OS) kernel written in Rust that is designed to run unmodified Linux applications. Prior work [84] reports that one researcher with TLA⁺ expertise spent about four person-months model checking 12 concurrency modules of Asterinas, about 4,000 lines of code, and found 20 bugs. With Specular, an Asterinas developer with no TLA⁺ experience checked the system call layer of Asterinas, including file systems, epoll, sockets, and memory management, and found 61 new bugs. The runs analyzed about 37,000 lines of code, and the developer spent 31 hours in total, 24 of them confirming the bugs.

**Table 3**: The 61 new bugs Specular found in Asterinas in different kernel subsystems, with one example each.

| **Area** | **Bugs** | **Example** |
| :--- | ---: | :--- |
| Sockets | 14 | Empty datagrams exhaust kernel memory |
| File systems | 13 | Concurrent writes: `write` succeeds, data lost |
| Processes and TTY | 13 | Invalid signal number is sent as `SIGKILL` |
| Event notification | 9 | Failed `epoll_wait`: event never reported |
| Memory management | 8 | Device writes to reused kernel memory |
| Locks | 4 | Unlock racing with close: kernel deadlock |

Unlike most systems, Asterinas has a written specification of its intended behavior—it must run unmodified Linux applications, so each system call must behave as Linux documents it. Specular takes many of these documented behaviors as correctness properties. Table 3 lists the 61 bugs by kernel subsystems, with one example for each subsystem. Most of them are not concurrency bugs. They are hard to find for a different reason: the behavior of a system call depends on its arguments and on the state left by earlier system calls, and bugs manifest only in specific circumstances. For example, Linux specifies that when a write extends a file and skips a range, the skipped range reads as zeros. A test of Asterinas’s exFAT file system passes, because on a freshly formatted disk the skipped blocks are still zero. However, if the file held data and was truncated before the write, the skipped range returns the old data. Model checking finds this bug by enumerating sequences of system calls [3].

#### A.2.3 NVFlare

NVFlare is a federated learning framework from Nvidia. In NVFlare, a server coordinates multiple sites that each train a model on their own data, and aggregates model updates. Its core logic is not a classic distributed protocol such as consensus. It manages training jobs, allocates GPUs, and transfers and aggregates model updates.

The bugs Specular found in NVFlare are deep—the shortest counterexamples have a median of 31 steps. A training job goes through a long sequence of asynchronous steps between the server and the sites: it is submitted, scheduled, deployed to the sites, started, and run, and each site reports its status continuously. A bug often appears only after the job is at a deep step and has met a specific delay or failure event.

If we checked the reference model directly, model checking would not reach sufficient depths. As an experiment, we ran TLC on the reference model of NVFlare’s job management. TLC explored 149 million states in 30 minutes but reached only 14 steps; however, a job needs 20 steps to be started and 42 steps to be reported as running. After 30 minutes, TLC still had not reached the deployment of jobs; no bug was found.

Specular checks scenario-based models (§4.2.2). Each is a projection of the reference model that focuses on the behaviors relevant to one scenario and omits the others. In total, Specular generated 136 scenarios for NVFlare and model checked them under 226 configurations, which set parameters such as the number of jobs and how many failures can occur, finding 70 new bugs. One of the deepest bugs has a counterexample of 79 steps. The server adds a site’s model update to the aggregate one parameter at a time. If loading a parameter fails midway, the server reports the update as rejected but keeps the parameters it has already added. The global model is then saved with these parameters and sent to all sites, and the training reports no error. A scenario-based model found this bug in 7 seconds after exploring 29 thousand states. The developers fixed it one day after it was reported [58].

#### A.2.4 GCC libgomp

The GNU Offloading and Multi-Processing library (aka libgomp) is the runtime library of GCC for shared-memory parallel programming. Its low-level concurrency is hard to reason about. The bugs Specular found in libgomp took very complex interleavings to trigger: the shortest counterexamples had a median of 26 steps. We ran Specular with GPT-5.4 in March 2026 on an unmerged version with a patch from Nvidia that adds a faster barrier. We describe two bugs Specular found (Figure 14): one introduced by the patch and one latent in an existing barrier. According to the developer, these two bugs took 1.5 hours of human review to confirm.

![Figure 14(a)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-14a.png)

```
void gomp_team_barrier_wait_for_tasks(...) {
  do {
    do_wait(&bar->generation, generation);
    gen = bar->generation;
    ...
    generation |= gen & BAR_CANCELLED;  // only sets
    generation = (generation & ~BAR_CANCELLED)
      | (gen & BAR_CANCELLED);  // also clears
  } while (!incremented(gen, state));
}
```

✗ **Safety invariant:** A waiting thread that finds `BAR_CANCELLED` cleared on the barrier must also clear it from the value it waits on.

(a) A waiting thread keeps a stale cancellation flag.

![Figure 14(b)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-14b.png)

```
void omp_fulfill_event(omp_event_handle_t event) {
  if (new_tasks > 0) {  // path 1
    gomp_team_barrier_set_task_pending(...);
    do_wake = ...; }
  if (!do_wake && waiting_for_tasks(...)) {
    gomp_team_barrier_set_task_pending(...);
    do_wake = 1; }
}
```

✗ **Liveness property:** Once all threads have arrived at a barrier and all tasks have completed, the barrier eventually completes.

(b) A wake path omits `set_task_pending`.

**Figure 14**: Two bugs Specular found in libgomp and the properties they violate. Green lines are the fixes. The red line is the code that the fix removes.

The first bug (Figure 14(a)) resides in the fast barrier implementation. libgomp encodes the barrier’s round counter and its status flags in an integer; one of those flags is for pending cancellation (`BAR_CANCELLED`). When all threads have arrived, the leader pauses the other threads and clears `BAR_CANCELLED`, which the patch allows. However, a waiting thread that has already seen this flag keeps it in the value it waits on, so that value no longer matches the barrier’s state. The result is that the thread keeps spinning instead of sleeping, and the patch developer confirmed and fixed this bug [53].

The second (Figure 14(b)) is a deadlock that had been latent in the codebase for at least five years [27]. For the two paths that wake a barrier thread, one omits the call that marks tasks as pending, so a woken thread can return to sleep and leave the barrier unfinished. The same developer confirmed it [53].

Both bugs surface only under specific thread interleavings. Their shortest counterexamples have 26 and 40 steps. The cancellation bug needs a cancellation in flight at the moment the leader thread advances the barrier and pauses the other threads. The deadlock needs a parked thread to be woken because the last task has completed, rather than through the common path taken when a new task is created. Such interleavings are hard for ordinary tests to produce, so the bugs went undiscovered; model checking enumerates all interleavings and captures the triggering path.

We checked Specular’s logs and found that neither bug was suspected before Specular’s model checking. Recently, we were curious whether advanced AI models could spot them without formal tools, and thus ran Specular<sub>*noFM*</sub> (§7.3) with GPT-6 Astra, giving it a larger token budget than the original Specular run with GPT-5.4. Despite the stronger model and larger budget, it still failed to find either bug. This provides concrete examples that show the value of formal methods and tools for frontier AI, as discussed in §7.3.

The developer later ran Specular on subsequent revisions of the patch and found more bugs. For example, the barrier’s round counter wraps around after 64 rounds, and at that moment an unfinished barrier is mistaken for a finished one, so the program hangs forever [30]. These bugs were fixed before the patch was merged into GCC in November 2026.

#### A.2.5 Apache Ozone

Ozone is a distributed object store. The Ozone developers applied Specular to the entire project on their own. They opened an umbrella issue [66] and divided the system into 83 components, organized into tasks that any developer can pick up. A task comes with a short guidance file that gives the scope of the component, its entry points in the code, and the question to investigate. It also gives the command that runs Specular on the component. The 83 components were checked between July and November 2026, and Specular found 379 new bugs.

Each bug is filed as a separate issue in Ozone’s JIRA tracker. The issue includes Specular’s report that describes the root cause, how to trigger the bug and its impact, together with the test that replays the bug and a suggested fix. A developer who has not run Specular can therefore confirm and fix the bug from the issue independently. The developers have confirmed all the bugs, and 36 developers have worked on the fixes, which have resolved 116 of the bugs at the time of writing.

## Appendix B Checking Verified Code

We recently applied Specular to lease-client, a Rust distributed lock client backed by DynamoDB and Aurora DSQL. The project was developed with a strong formal methods stack [6]: (1) Aeneas translates its no-I/O protocol core from Rust to Lean for proofs over the implementation, (2) the protocol is separately modeled and checked in Veil, (3) inductive proofs establish key properties for unbounded instances, and (4) a refinement proof connects the Veil model to the Aeneas-extracted model. The project further employs deterministic simulation, runtime monitoring, concurrency and mutation testing, and integration tests against real stores. Specular found 26 bugs, of which the author has so far confirmed 25 and fixed 24.

Specular complements the aforementioned techniques by filling gaps in what they cover. It found bugs in code outside the formally verified core, assumptions that exclude real behaviors, and correctness properties missing from the existing specification. For example, Specular identified fork safety and cancellation safety as required properties though they were not covered by the specification, and found violations of both. Such gaps are inherent rather than accidental—every proof, model, or test checks particular properties under particular assumptions and within a particular scope [25]. Moreover, an early bug persisted through two rounds of fixes, showing that closing these gaps can be difficult [96]. In summary, Specular discovers what else the system should satisfy, searches beyond the boundaries of existing analyses, and turns the resulting violations into executable evidence.

## Appendix C Analysis of Correctness Properties

For the 71 projects we applied Specular to, Specular identified 3,048 correctness properties. Of these, 2,861 (93.9%) are safety invariants and 187 (6.1%) are liveness properties.

Among the 3,048 properties, 756 (24.8%) are at the protocol level and 2,292 (75.2%) are at the implementation level (see §4.1). AI agents classify a property as protocol-level if it states a guarantee of the protocol or algorithm and can be expressed without referring to a specific implementation. Protocol-level properties are typically sourced from documents such as research papers and official standards. For example, many of the protocol-level properties of Raft systems come from the Raft paper [63]. When no document defines the protocol, protocol-level properties are sourced from tests, issues, and the project’s own documents instead. In Papaya, a concurrent hash map, the property that an inserted key is never lost is sourced from the library’s tests.

**Table 4**: Sources of evidence that were cited by Specular for identified correctness properties. In most cases, Specular cites multiple types of evidence for one property.

| **Evidence** | **Protocol** | **Implementation** | **Total** |
| :--- | ---: | ---: | ---: |
|  | **(756)** | **(2,292)** | **(3,048)** |
| Code | 636 (84.1%) | 2,259 (98.6%) | 2,895 (95.0%) |
| Comments | 132 (17.5%) | 467 (20.4%) | 599 (19.7%) |
| Tests | 366 (48.4%) | 1,590 (69.4%) | 1,956 (64.2%) |
| Documents | 486 (64.3%) | 539 (23.5%) | 1,025 (33.6%) |
| Issues | 411 (54.4%) | 1,299 (56.7%) | 1,710 (56.1%) |
| Pull requests | 301 (39.8%) | 967 (42.2%) | 1,268 (41.6%) |
| Commits | 388 (51.3%) | 1,430 (62.4%) | 1,818 (59.6%) |

Specular requires AI agents to cite the evidence of every property they identify (§4.1). Table 4 categorizes this evidence and the properties that cite it. Documents include research papers, technical reports, official standards, and the project’s own documents; issues include security advisories.

Code is the most cited source of evidence (95.0%), but most properties are not only sourced from code. Only 283 properties (9.3%) cite code alone, and 2,617 (85.9%) cite at least two types of evidence. Protocol- and implementation-level properties differ most in how often they cite documents: 64.3% of protocol-level properties cite documents, while only 23.5% of implementation-level properties cite them. An implementation may change its protocol for engineering reasons such as performance optimizations, so protocol-level properties also need to be confirmed against the code; so, 84.1% of them also cite code. For example, in the Raft paper, a follower never advances its commit index (the last entry it knows to be committed) beyond the end of its own log. Ra, the Raft library of RabbitMQ, lets a follower adopt the leader’s commit index as is, and enforces the limit later, when the follower applies entries. The property that Specular identifies for Ra therefore limits the commit index to the end of the log only for leaders. It cites both the Raft paper and Ra’s code.

The share of liveness properties has grown with Specular’s support for them. Specular has provided more complete liveness support since v1.5.0 (described in §4.3); liveness properties make up 11.2% of the properties in the runs since then, compared to 4.5% before. Liveness properties detect bugs such as deadlocks and hangs. Most of them (169 of 187) are at the implementation level: they state that a specific operation of the implementation eventually completes, such as a recovery, a retry, and a cleanup. For example, a liveness property of libgomp states that once all threads have arrived at a barrier and all tasks have completed, the barrier eventually completes.

## Appendix D Scenario Example

We discussed scenario-based models in §4.2.2. In this section, we elaborate on the concept using one scenario generated by Specular—voter demotion in ScyllaDB’s Raft library.

In Raft, only voters take part in decisions. ScyllaDB changes the set of voters through a joint configuration, where the previous and the current configurations are both in effect, and a decision needs a majority of the voters in each. A demoted node is a voter in the previous configuration but a non-voter in the current one. Specular creates this scenario because it observes that (1) the code that tracks voters has been changed by three earlier fixes, and (2) different code snippets decide the voter in different ways. Figure 15(a) shows two of them. Before serving a read, the leader asks nodes to acknowledge it, and it picks these nodes by a per-node flag that follows the current configuration. When it counts the acknowledgments, however, it requires a majority of the current voters and a majority of the previous voters. The scenario helps model checking focus on executions in which voters are demoted while reads are in progress.

![Figure 15(a)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-15a.png)

```
/* fsm.cc: asks nodes to acknowledge a read */
for (auto& p : tracker)
  if (p.can_vote)              // per-node flag
    send_to(p.id, read_quorum{...});

/* tracker.cc: counts the acknowledgments */
if (!current.committed() ||    // current voters
    !previous.committed())     // previous voters
  return prev_commit_idx;
```

(a) Code snippets cited as evidence

![Figure 15(b)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-15b.png)

```
Scenario. Joint consensus quorum on voter demotion:
Evidence:
  history: Three fixes to joint-config voter tracking
           (8f64a6d2, f31f73b1, b3cb4f39)
  code: * broadcast_read_quorum (fsm.cc:1052)
        * set_configuration (tracker.cc:101)
        * committed<read_id> (tracker.cc:178)
Modeling proposal:
  variables: config[s], voters[s][c], canVote[s]
  actions: EnterJoint, LeaveJoint, ReadBarrier, ...
  property: ReadBarrierProgress -- every read
            eventually completes
```

(b) Scenario description (simplified for clarity of presentation)

![Figure 15(c)](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-15c.png)

```
MCNext ==                \* scenario-based model
  \/ \E s \in Server : EnterJoint(s)
  \/ \E s \in Server : LeaveJoint(s)
  \/ \E s \in Server : ReadBarrier(s)
  \/ ...  \* election, log replication, message loss
  \* removed: Crash, TakeLocalSnapshot, ...
ReadBarrierProgress ==   \* reads eventually complete
  \A s \in Server : reading[s] ~> ReadCommitted(s)
```

(c) Scenario-based model in TLA⁺

**Figure 15**: A scenario in ScyllaDB’s Raft library.

Figure 15(b) shows the scenario description that Specular generates. Its first stanza records the evidence, including the three fixes and the code snippets above. Its second stanza proposes what to model, including the variables that hold the two configurations and the per-node flag, the actions that enter and leave the joint configuration and serve a read, and the property that the system must guarantee in this scenario. The property, `ReadBarrierProgress`, is a liveness property—every read that the leader starts eventually completes.

From this description, Specular generates a scenario-based model as a projection of the reference model of ScyllaDB’s Raft library by selecting actions (§4.2.2). Figure 15(c) shows which actions the model keeps. The model removes what the scenario does not involve, such as crashes and snapshots. Since a crash or a snapshot can happen at any step, removing them avoids state-space explosion. The model keeps the rest of the reference model, including leader election, log replication, and message loss, together with the actions and the property from Figure 15(b). Note that the difference between the two code snippets in Figure 15(a) only leads to problems in specific scenarios. For example, when one of three voters is demoted, reads still complete. Model checking therefore explores all the executions that the model allows: every choice of demoted nodes, and every order in which the configuration change and the reads can happen.

This scenario-based model enabled Specular to discover a new bug that stalls reads during voter demotion, which violates `ReadBarrierProgress` (Figure 15(c)). In the violating execution, the cluster has three voters, and the leader demotes the other two. During the joint configuration, the leader asks only itself to acknowledge a read, because the flags of the two demoted nodes are no longer set, yet the read still needs a majority of the three previous voters. The read waits for acknowledgments that no node was asked to send. We have reported the bug, which has been fixed in ScyllaDB [77].

## Appendix E Cost Breakdown

Figure 16 breaks down the total token cost of Specular on each project in Table 1 per component. Across the six projects (\$2,301 in total), the conformance loop (§5.3) takes the largest share (36.2%), followed by property identification (27.8%) and bug replay (24.7%). Model generation, in contrast, accounts for only 6.2% of the cost; property identification has already defined the correctness properties and the scenarios to model, and a generated model only needs to parse and run in the model checker at this point.

The cost of each component varies across projects, mainly depending on three factors. First, the volume of artifacts affects the entire run of Specular, because the AI agents have more to read and analyze. It affects property identification and the conformance loop the most, as both analyze artifacts in depth, to understand correctness properties and violations, respectively. For example, CometBFT inherits a long history from Tendermint (11,314 commits) and has an active issue tracker. Specular reviewed 647 commits that touch the checked code and mention correctness issues such as bugs, races, and crashes; 294 of them fix or harden the code. It also read 168 issue discussions about bugs in the checked components. These make CometBFT’s property identification the most expensive (\$199.8). In contrast, libgomp has a smaller volume of artifacts than the other projects. Its checked code is the smallest among the six projects, and most of its issue discussions are on GCC’s Bugzilla, which blocks automated access, so Specular could read only its change logs and mailing-list discussions. Specular therefore costs the least on libgomp (\$204.1 in total), including the least expensive property identification (\$40.7) and conformance loop (\$34.4).

Second, we find that the mapping from code to a state machine determines the cost of model generation and code instrumentation the most. SONiC’s link manager is already written as explicit state machines, with one class for each state, such as a link being active or on standby. As a result, model generation is the least expensive (\$12.8). GCC libgomp has no such direct mapping. It implements its synchronization mechanisms, such as barriers and thread waiting, in three variants: one based on Linux futexes, one on POSIX semaphores, and a compile-time fallback. Model generation has to cover every variant; code instrumentation has to build, instrument, and trace three separate runtime libraries. This makes both model generation and code instrumentation the most expensive on GCC libgomp (\$35.8 and \$32.4).

![Figure 16](../assets/specular-push-button-model-checking/specular-push-button-model-checking.fig-16.svg)

**Figure 16**: Token cost (in USD) of each component of Specular on the six projects in the evaluation (Table 1).

Third, the number of loop iterations (§5.3) affects the conformance loop and bug replay the most. On MongoDB and CometBFT, the model went through the most rounds of trace validation and model checking before it converged. This makes the conformance loop the most expensive on these two projects (\$216.7 and \$193.1). On SONiC, the agent revised and re-ran its tests the most times to replay the model traces (§5.2). This makes bug replay the most expensive on SONiC (\$203.9).
