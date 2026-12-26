# Using Formal Methods at Work: Premises, Six Practical Entry Points, and When Not to Specify

These reading notes are distilled from Hillel Wayne's blog post *"Using Formal Methods at Work"* (published March 11, 2019, https://www.hillelwayne.com/post/using-formal-methods/). Writing from his experience teaching corporate formal-methods workshops, Wayne targets engineers who have already learned a specification language but do not know how to apply it in short-sprint day jobs where they are not building greenfield systems from scratch. The post answers four practical questions: what makes a specification useful at work; which working premises keep specifications lightweight; six incremental entry points ordered from low to high effort; and when formal specification is not worth the investment. Wayne discloses upfront that he teaches formal methods professionally, so the essay carries an inherent pitch; readers new to the subject are directed first to his overview of formal methods' history and limitations or his practical talks.

## Working Premises

By "formal specification," Wayne means languages capable of expressing high-level properties in a form machine-checkable for conformance—such as TLA+, Alloy, and Event-B—explicitly excluding Coq, decision tables, and Gherkin.[^1]

The guide assumes a typical commercial or infrastructure system that can tolerate minor bugs but must prevent catastrophic failures. Six rules of thumb govern how specifications are written (each breakable when warranted):

### Specifications Are High-Level

Consider a component that receives and processes messages, diverting malformed or misrouted messages to error handling. Validation, formatting, and auditing could each be full subsystems, yet if they are not the focus of inquiry, they collapse into a single nondeterministic choice. In Wayne's Alloy illustration, `handle_message` simply chooses between normal processing and error handling—covering "every message succeeds," "every message fails," "the first ten fail and the rest succeed," and every other combination. All such paths are valid in the spec and possible in production, and the model checker explores all of them.

### Specifications Are Partial

A specification need not cover an entire system. If a system does A, B, and C, it is usually faster to write three focused specs—each assuming the other two components behave properly—plus a fourth integration spec modeling their interaction with less internal detail.

Partial specs trade total fidelity for four concrete advantages:
1. Each spec stays laser-focused on the specific risks of its component.
2. Partial specs pay off before the entire system design is finished.
3. Model checking runs dramatically faster.
4. Composing specifications is far harder than writing standalone ones and often forces weakening component specs—partly due to the **frame problem**: spec X does not state how variables in spec Y behave, and vice versa, leaving naive compositions ill-defined.[^2]

### Specifications Are Short

As a corollary of being high-level and partial, a design specification is orders of magnitude smaller than production code.

### Specifications Are Imperfect

Investing more effort makes a specification more complete, but returns diminish sharply: going from 95% to 99% accuracy costs far more than going from 85% to 95%. Wayne deliberately stops in the highest-ROI zone. Specifications written this way do not eliminate all bugs, but they yield dramatically higher quality than having no specification at all.

### Specifications Are Not Code

Most specification languages cannot be automatically refined into code, making line-by-line code conformance difficult to prove. While a limitation in some respects, this brings an unexpected advantage: specifications live outside the codebase and are not a runtime dependency. Trying formal specification does not incur technical debt, maintenance drag, or code changes—making adoption harder than swapping a monitor, yet far easier than adding Elixir to the stack or persuading teammates to pair program.

### Specifications Are Not Tests

Software defects split into **implementation bugs** and **design bugs**. Tests excel at verifying that code matches your expectations, but perform poorly at checking whether your expectations are sound; specifications do the opposite. Both are required. Nor do specifications replace documentation, code review, static analysis, or production telemetry—they strengthen those practices rather than supplanting them. (In specialized domains, specifications can replace some code tests, but such specifications are substantially harder to write.)

## Six Practical Ways to Use Specifications

Specifications serve three primary purposes:
1. Precisely documenting requirements, behavior, and properties.
2. Clarifying your own understanding of the system.
3. Uncovering subtle, high-severity bugs.

Only the third is unique to formal methods and yields the most dramatic business case, yet the first two carry immense value. Entry-level projects primarily deliver the first two benefits—which engineers often overlook when assuming formal methods only pay off if you jump straight into the deep end.

The six projects below progress roughly from lowest to highest effort and skill requirement (a menu of comfort zones, not a mandatory syllabus):

### 1. Document an Existing System

Pick a familiar system you already know well and write separate, uncomposed high-level specs for several interesting parts of its architecture or behavior. If your spec exhibits behavior absent from the real system, it usually signals a modeling mistake—though occasionally it reveals a misunderstanding of the system or even a latent bug. Starting with a familiar system isolates modeling errors from domain misunderstandings. Even as a learning exercise, it creates concrete business value: unambiguous documentation of assumptions and invariants that helps explain the system to colleagues, and a ready-made baseline for future changes.

### 2. Demonstrate a Known Bug

Take a subtle bug you already fixed, model the buggy version, and reproduce the bug in the model. This builds skill in writing invariants and identifying the weakest property the bug violated. It also builds a compelling internal business case by contrasting how long the bug lurked and took to diagnose in production (e.g., weeks) against how fast the model exposes it (e.g., half an hour).

### 3. Find an Active Bug

Model an existing system exhibiting an undiagnosed bug. If the model reproduces the failure, the model checker produces a concrete counterexample trace showing where behavior diverges, guiding code-level localization.

Failure to reproduce the bug usually stems from one of two causes: (1) the spec is too abstract (e.g., error handling was assumed correct, abstracting away the faulty path), or (2) the bug is an implementation **slip** (e.g., `merge(f, g)` instead of `merge(g, f)`, or two swapped lines). Specifications excel at exposing design flaws and "correct-as-designed but unintended" interactions.

Often the specification itself makes the bug obvious before the model checker even finishes—spotting a race condition in 10 lines of spec is vastly easier than in 1,000 lines of code. Beginners sometimes feel frustrated that they understood the bug before finishing the model, yet doing most of the "model checking" in your head is one of specification's greatest benefits. Wayne recounts spending days debugging why a kill-switch failed, only to realize immediately upon writing a spec: *"Oh right, the kill-switch blocks enqueuing jobs, not processing them."*

### 4. Understand an Unfamiliar System

Model a system you want to learn deeply. Unlike modeling a familiar system, spec anomalies here more likely expose gaps in your understanding. Writing a specification forbids hand-waving—every clause must be stated precisely. Running the model checker against observed behavior or walking a domain expert through the spec[^3] pinpoints exactly where your mental model diverges. Curiously, Wayne finds engineers uncover critical bugs *more* often in unfamiliar systems than in their own—though reporting them still requires empathy and tact.

### 5. Modify an Existing System

Given a system, its existing model, and a proposed feature or change: first show that the current model violates the new requirement, then modify the model until it satisfies it. Wayne identifies this as the most common workplace use of formal methods. Because specs are high-level, small changes touch only a few lines while revealing how local tweaks ripple into global invariant violations.

Formalizing a change also sanity-checks requirements. If a stakeholder says *"at least one node must always be online,"* do they mean *"there is a single node that stays online throughout"* ($\exists n \in \text{Nodes}: \square\,\text{Online}(n)$) or *"at every moment, some node is online"* ($\square\,\exists n \in \text{Nodes}: \text{Online}(n)$)?[^4] Quantifier-order ambiguities jump off the page in a spec where they stay hidden in code.

### 6. Build a New System

Design a new system or major feature with a spec from day one. This demands the strongest modeling judgment—especially knowing when to *stop* detailing the spec—but yields the highest payoff by capturing design insights and model-checking guarantees upfront.

A common beginner trap is over-specifying implementation details before writing code. A specification is a *design*, not code; many classes and functions have no place in it because only observable behavior matters. Moreover, specification is iterative, not waterfall: when reality changes, you revise the spec and inspect the consequences.

Wayne notes one major open gap: these practices remain largely individual rather than team-wide, as enterprise-scale formal-methods workflows are still maturing. Most teams live in a "sweet spot" where lightweight specification would help enormously, yet almost nobody uses it.

## When Not to Write a Specification

The same criteria govern both when not to specify at all and when to stop adding lower-level detail to an existing spec:

### Low Cost of Failure

When bugs are obvious, easily isolated, and low-impact—for example, a small batch job generating reports that can be fixed and re-run cleanly—specification delivers little correctness ROI.

### Too Low-Level

Not all code projects an abstract design; sometimes the complexity lives purely in implementation mechanics. Heavy glue code orchestrating ten APIs and reshaping payloads has some high-level concerns (retries, error handling), but most of the work is raw data munging too close to the metal for design specs. Numerical computation is similarly ill-suited: most spec languages cannot practically model-check large integer ranges or floating-point/real arithmetic (PRISM handles some probabilistic/real aspects, but has severe limitations for general modeling).[^5]

### Vague Properties

During early product discovery, when requirements shift rapidly and prototypes exist to learn what users actually want, the prototype itself plays the role of the specification—iterating to uncover customer problems rather than proving system invariants.

### Augmenting Code

Drawing on Graydon Hoare's distinction between batch and interactive computing, Wayne distinguishes software that **automates** a task (running unattended once launched) from software that **augments** a human (with continuous human supervision and correction). Formal specifications provide much higher leverage for automated systems, where invariants must hold without a human in the loop to steer around failures.

## Closing Pitch and Acknowledgments

Wayne concludes that the biggest barrier to adopting formal methods is education—building a modeling mindset and surfacing implicit mathematical skills—which motivates his book, corporate workshops, and 1-on-1 training (citing clients saving six figures annually, much like testing). He thanks Jay Parlar, Lorin Hochstein, and Miikka Koskinen for feedback.

---

### Notes

[^1]: Coq targets code verification in more specialized niches; decision tables are a "flyweight" tool for narrow, focused logic; Gherkin is informal and code-adjacent.
[^2]: The frame problem arises because spec X leaves variables owned by spec Y unconstrained, and vice versa, requiring explicit composition rules.
[^3]: Reading a specification with an author's walkthrough is much easier than writing one from scratch, so domain experts need not be fluent spec authors.
[^4]: Formally, $\exists n \in \text{Nodes}: \square\,\text{Online}(n)$ versus $\square\,\exists n \in \text{Nodes}: \text{Online}(n)$ differ in the order of temporal and existential quantification.
[^5]: PRISM lacks basic structures like arrays, strings, and general functions, making it an interesting but highly niche modeling language.
