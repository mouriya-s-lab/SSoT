# Don't Let Alloy `fact`s Make Your Specs a Fiction: Separating Domain Axioms, Environment Assumptions, and Explicit Error Handling

This reading note summarizes Hillel Wayne's April 10, 2024 essay *"Don't let Alloy facts make your specs a fiction"* (<https://www.hillelwayne.com/post/alloy-facts/>). Wayne teaches and consults widely on lightweight formal methods including Alloy and TLA+. The post zeroes in on one of the subtlest and most damaging traps in formal modeling—especially when abstracting real-world software: whenever a model checker surfaces an inconvenient "illegal state" or "bad input" counterexample, the modeler's knee-jerk reflex is to add a global axiom (in Alloy, a `fact`) that erases those states from the state space altogether. This note answers four specific questions: what Alloy's `fact` does semantically; why abusing `fact` detaches specifications from real software and breeds vacuous green lights; how to separate inviolable physical/domain laws from bad inputs or corrupted states that the software itself must reject; and how replacing global axioms with named predicates (`pred`) and explicit error handling constrains legacy reverse modeling and in-model validation loops.

## 1. The Seductive Trap: Erasing Illegal States with One `fact`

In Alloy, a `fact` is an unconditionally active global hard axiom. Any instance violating a `fact` is pruned outright by the Alloy Analyzer—as far as the solver is concerned, worlds violating a `fact` simply do not exist.

Beginners—and plenty of experienced modelers—routinely fall into writing `fact`s like this when modeling real systems. Consider a package-manager dependency graph with `Package` and `depends_on`: on the first run, the solver outputs a counterexample where a package depends on itself or forms a dependency cycle. The instinctive fix is adding a global `fact` banning self-dependencies or cycles:

```alloy
fact no_self_deps {
    all p: Package | p not in p.depends_on
}
```

On the surface, the model instantly looks tidier and stops producing "absurd" instances. Yet Wayne argues that habitually erasing unwanted states via `fact` is the fastest way to turn a specification into a work of **fiction** divorced from reality.

## 2. Why Global Axioms Turn Specifications into Fiction

Encoding "things we wish would not happen" as global `fact`s inflicts three compounding layers of damage during formal verification:

1. **Substituting "the world never misbehaves" for real fault tolerance**: Production reality does not obey your `fact`s. Users hand-edit broken config files, upstream feeds publish malicious cyclic packages, databases hit half-corrupted states, and networks deliver malformed payloads or drop mid-flight. Making bad inputs **unrepresentable** via `fact` silently assumes an eternally benevolent, well-behaved environment.
2. **Blinding verification to rejection and error-handling paths**: Once the solver prunes every branch containing bad input, the model never executes "what happens when the system receives a cyclic graph or corrupted data." Even if your actual software infinite-loops on a self-dependent package or silently corrupts state on bad input, the model checker stays blissfully green because it never sees that world.
3. **Silent drift into vacuity**: Under multiple stacked `fact`s, over-tightened global constraints can contradict each other or prune away legitimate reachable paths too. Finding no counterexample no longer proves safety—it merely means your `fact`s ruled out every risky scenario (or the entire valid universe) a priori.

## 3. Drawing the Right Boundary: Inviolable Laws vs. Testable Inputs and States

Wayne clarifies that `fact` is not banned outright; rather, modelers must draw a strict line between two classes of constraints:

- **What truly belongs in a `fact`**: Physical or mathematical laws of the problem domain that cannot possibly be violated (e.g., "a single physical room cannot occupy two locations simultaneously," or foundational order/time structure definitions)—never lazy patches to hide edge cases or skip input validation.
- **Bad states and abnormal inputs that must remain representable**: Any malformed data, reordered event, or crash state that callers, networks, disks, or external dependencies *could* deliver in reality must remain expressible and reachable in the model. Verification should not pretend they cannot arrive; instead, `assert`/`check` must verify that **when they do arrive, the system explicitly detects, rejects, or recovers safely**.

In idiomatic Alloy, Wayne and community practice recommend **replacing hidden global `fact`s with explicit named predicates (`pred`)**:

- Encapsulate environment premises and well-formedness assumptions as named `pred`s rather than silently active global axioms;
- When checking core properties under nominal inputs, reference the relevant `pred` explicitly in the antecedent of `check` or `assert`, keeping every assumption visible and independently checkable for non-emptiness (preventing vacuity);
- When verifying resilience to malformed inputs or fault boundaries, simply toggle off or negate an environment `pred` to drive bad inputs straight into system actions and verify that rejection and recovery paths close cleanly.

## 4. Direct Mapping to Legacy Reverse Modeling and SSoT Validation Gates

Though framed in Alloy syntax, Wayne's lesson directly echoes Michael Jackson's boundary between *domain properties* and *machine specifications*, yielding three hard rules for legacy reverse modeling and behavioral verification:

1. **Never encode environment assumptions as system invariants or global axioms**: When reverse-modeling existing code, implicit assumptions such as "callers never pass invalid parameters," "peers never duplicate or reorder messages," or "external services never time out" must never become global invariants or preconditions that prune away fault worlds. Instead, express observable rejection/failure outcomes explicitly as contract variants and let the **nondeterministic environment** actively inject faults and malformed inputs in the behavior module.
2. **Before trusting a green check, ask whether axioms pruned away the bad world**: If a modeled slice passes model checking effortlessly while rejection variants or recovery actions have zero hits, suspect overly strong `fact`-style restrictions in initial conditions, invariants, or environment actions that turned the model into a fictional closed world.
3. **Pair explicit reachability witnesses with zero dead-action closure**: Only when malformed inputs and fault scenarios remain live in the environment—and both nominal paths and error-handling paths are actually reached with zero dead actions while preserving safety invariants—does a formal specification rise above self-deceiving fiction.
