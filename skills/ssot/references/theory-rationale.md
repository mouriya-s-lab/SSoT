# SSoT Design Rationale and Formal Foundations

This appendix collects SSoT's conceptual foundations, `specification determinacy` hierarchy, refinement laws, and formal-methods background for reference when understanding why rules exist; for daily authoring and review, follow the core manual and carrier manuals directly. See `references/sources.md` for literature references.

## RAT-1 `specification determinacy` and the Two-Level Model

See `SSOT-1` for definitions, resolution owners, and notation of the four states; this section explains why the split is necessary.

- **Two levels cannot be flattened**: Under `supervaluation`, `vagueness` is a set of sets of allowed values—one per candidate `precisification`—strictly above single-interpretation `underspecification`. Never flatten `vagueness` in any of three ways:
  - **Union**: Silently turns a user design decision into an implementer build-time choice (`implementation-defined`).
  - **Intersection**: The common core across candidate options can be empty, making the specification unsatisfiable.
  - **Runtime feature flag**: Forces the system to implement every competing option at once.
- **Why a `precisification family` is mandatory**: All three flattenings erase decision ownership. Therefore `vagueness` must never be written as a `token` or guessed as `determined`; it must live in parallel `@<precisification>` files.
- **Dependency propagation**: Any downstream promise depending on a `vague` choice is itself `vague` on that question, whereas `underspecification` propagates as "holds for every allowed value." Conclusions valid across every `precisification` remain valid after the user runs `resolve`.

## RAT-2 Specification Evolution Laws and `selective formalization`

As understanding matures, specifications undergo evolution moves that preserve different classes of prior conclusions (automatically classified by `ssot changes` into 10 categories / 11 enum values; see `CLI-3`):

| Evolution move | Meaning | Triggered by | Preserved conclusions | Recheck requirement |
|---|---|---|---|---|
| **`refinement`** | Narrows the allowed value set of one interpretation | Designer or implementer | Conclusions holding for all allowed values | Recheck `non-uniqueness witness pair`s of `spec.loose` |
| **`precisification-resolved`** | Deletes eliminated `precisification` branches | User | Conclusions holding across all `precisification`s | None |
| **`weakening`** | Weakens a promise (tightens `pre` or relaxes `post`/`inv`) | New requirement | Preserves no downstream conclusions | Recheck every downstream module listed in `affected` |
| **`precisification-added`** | Opens a new candidate branch | New requirement | Existing branches' conclusions; new branch has none yet | Not listed in `affected`; review the owning slice and downstream under the new `precisification` (`ITER-1`) |

- **`selective formalization` and `intentional underspecification`**: SSoT neither proves perfection nor acts as a form to fill out completely. Where boundaries are still shifting and neither a concrete `falsifiable hazard` nor a fix hotspot exists, over-specifying locks in wrong guesses; off-hazard locations stay at C4, and unrelated details stay `token` or `is not yet specified`.
- **Current state only**: Formal carriers represent only the active `precisification family` and current promises—never historical decision logs or rejected options.

## RAT-3 One-Way Verifiable `top-down DAG` and Categorical Intuition

SSoT chains three carriers in a `top-down DAG` (`structure -> theory -> contract -> behavior`): a lower layer exists only when written and is verified solely against upper layers; local formalization is reliable only when upstream boundaries are clear.

1. **Structure layer (LikeC4)**: Establishes what units compose the system, who calls whom, where units deploy, and where trust boundaries lie.
2. **Theory and contract layer (VDM-SL)**: Separates two strict module roles:
   - **`theory module` (`design/theory/<M>.vdmsl`, `Span(Set)`)**: Lives in the base category before introducing stateful feedback, carrying stateless multi-module value algebras, `type invariant`s, `explicit function`s, and falsifiable `law_*`; zero `state` and zero `operations`, never pretending to be a runtime process or inventing fake C4 elements.
   - **`contract module` (`design/contract/<fqn>.vdmsl`, `Span(Graph)`)**: Maps strictly 1:1 to leaf `#contract` elements. `exported operation`s and `exported function`s define the module boundary, `module state` is the module's owned feedback state (stateless modules omit `state`), `ext rd`/`ext wr` declare `frame condition`s, and `pre`/`post`/`inv` express boundary promises.
3. **Behavior layer (Quint, `String Diagram`)**: Organizes cross-module interactions and state transitions around one `falsifiable hazard`, using `orthogonal state decomposition` to separate `contract state variable`s, crash-wiped local state, and crash-surviving `in-flight message channel`s.
   - Theoretical basis: Di Lavore et al., *Span(Graph): a Canonical Feedback Algebra of Open Transition Systems* (arXiv:2010.10069)—"Theory of Processes + Feedback = Theory of Stateful Processes." Each open unit is defined by boundary predicates, state arises through feedback, and systems compose along shared boundaries instead of hard-coding a global state space upfront.

## RAT-4 `information hiding` and Eliminating `fudge factor`s

- **`information hiding`**: Record only facts that continue to hold whenever interfaces and boundary promises remain unchanged; keep pure internal mechanics, scratch data structures, and promise-preserving refactors in code.
- **Eliminating `fudge factor`s**: Following Michael Jackson's warning on `Fudge Factor`s, never accept `caller-asserted boolean predicate`s (such as `isValid: bool` or `alreadyPaid: bool`) in operation or function parameters to bypass real value constraints; validity must follow from real domain data, `type invariant`s, or the target module's own state.

## RAT-5 Legacy Distillation, `abstraction & de-biasing checks`, and Closed-World Verification

When building specifications backwards from a running legacy codebase, SSoT enforces stricter admission and distillation gates while preserving the handwritten conceptual-specification boundary:

- **Handwritten conceptual distillation, never source transpilation or code conformance**: Legacy code, configs, and git history serve only as clues to boundaries and fault hotspots. Never introduce automated source transpilation, AST extraction, dynamic invariant mining, or model-to-code conformance checking—doing so freezes historical bugs, storage layouts, and concurrency patches into specifications.
- **`dual-signal triage` and peripheral pruning**: Low churn does not imply low risk. Admission combines two signals: `churn-hotspot` traces brittle boundaries that repeatedly drift out of sync, while the three `architectural locus` classes catch stable core pivots (`source-of-truth store`, shared `value algebra`, `fault/concurrency boundary`); routine CRUD, adapter glue, and peripheral paths stop at C4 or stay in code.
- **Why 5 extra checks sit above `bias-free` (`JUDGE-2`)**: Legacy code loses intent over iterations; many historical compromises, cache caps, and serialization orders become externally observable, so observability alone never proves a behavior is an intended requirement.
- **`closed-world reachability`**: Admitted behavior modules must satisfy `zero dead-action closure` (`behavior.dead-action` blocks `dead action`s); never gag the environment to manufacture a `vacuous pass` (`vacuity`).
- **`environment abstraction`**: Model pruned peripheral subsystems as a per-step `nondeterministic environment` or monotonic `message soup`, never an `operational clone`; IF `environment complexity inversion` occurs, THEN redraw the `misplaced abstraction boundary` or pull back to the upper layer.
