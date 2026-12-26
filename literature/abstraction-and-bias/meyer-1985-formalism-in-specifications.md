# On Formalism in Specifications ("The Seven Sins of the Specifier" and the Text-Formatting Case Study)

> Author: Bertrand Meyer (companion ADT minimality foundation: Barbara H. Liskov, Stephen N. Zilles)
> Source: *IEEE Software*, Vol. 2, No. 1, January 1985, pp. 6–26, DOI: `10.1109/MS.1985.229776` (author's public PDF: `https://se.ethz.ch/~meyer/publications/ieee/formalism.pdf`); companion minimality criterion foundation: B. H. Liskov & S. N. Zilles (1975), *Specification Techniques for Data Abstractions*, *IEEE Transactions on Software Engineering*, Vol. SE-1, No. 1, pp. 7–19, DOI: `10.1109/TSE.1975.6312816`
> Type: Technical reading notes (original copyright belongs to the authors/publishers)

Bertrand Meyer's 1985 essay is one of the most enduring classics on writing software specifications. Challenging the widespread industrial assumption that careful prose alone suffices to guide design, Meyer does not attack a sloppy corporate requirements document; instead, he dissects line by line a "model" natural-language specification of a tiny toy problem (text line-breaking) that had already been refined across two rounds by renowned experts. He catalogues **The Seven Sins of the Specifier**, rewrites the specification using elementary set theory and relational composition, and demonstrates how taking a detour through formalism yields a *shorter, clearer, contradiction-free natural-language specification* as well. Meyer emphasizes from the outset that **formal specifications do not replace natural language; they serve as its complementary layer and quality whetstone**. A decade earlier, Barbara Liskov and Stephen Zilles (1975) established six evaluation criteria for data-abstraction specifications—above all **minimality**—forming the direct theoretical precursor to Meyer's critique of noise and overspecification. These notes answer four questions: why even painstaking natural-language specifications systematically fall into seven structural sins; how noise, silence, and overspecification induce contradictions in the text-formatting example; how relational composition strips away implementation bias and turns error conditions into theorems; and how minimality serves as a razor for pruning legacy requirements and specifications.

## 1. The Seven Sins of the Specifier

In Table 1 of the paper, Meyer classifies the seven most pervasive and destructive specification defects across industry and academia:

| Sin | Exact Definition | Typical Variants and Harm |
|---|---|---|
| **1. Noise** | The presence in the text of an element that does not carry information relevant to any feature of the problem | Includes **redundancy** (restating a concept in different words—e.g., "non-empty sequence of characters" vs. "one or more characters"—tricking readers into assuming a new concept was introduced) and **remorse** (omitting a constraint where a concept is defined, then belatedly sneaking in a qualifier like "output text (if any)"). |
| **2. Silence** | The existence of a feature of the problem that is not covered by any element of the text | Unstated assumptions familiar to domain insiders (e.g., assuming ASCII where `NL` is an ordinary character rather than an IBM/EBCDIC record boundary, or leaving the normal-exit value of `Alarm` unspecified). |
| **3. Overspecification** | The presence in the text of an element that corresponds not to a feature of the problem, but to features of a possible solution | A programmer's most frequent sin—smuggling programming-language limitations, internal state variables, or execution steps into the spec, unnecessarily locking out valid implementations and often breeding silence alongside it. |
| **4. Contradiction** | The presence in the text of two or more elements that define a feature of the system in an incompatible way | Commonly triggered by ad-hoc prose patches: describing input first as a character stream and later asserting that output is "the same sequence of words as input" creates type and boundary clashes. |
| **5. Ambiguity** | The presence in the text of an element that makes it possible to interpret a feature of the problem in at least two different ways | E.g., failing to specify whether "up to the point of an error" truncates at the `MAXPOS`-th character of an oversized word or the end of the preceding complete word, or leaving "as many words as possible per line" ambiguous between greedy line-filling and global minimum line count. |
| **6. Forward reference** | The presence in the text of an element that uses features of the problem not defined until later in the text | Especially unannounced implicit forward references, forcing readers to wade through exception handling before core concepts such as `MAXPOS` or "line" have been defined. |
| **7. Wishful thinking** | The presence in the text of an element that defines a feature of the problem in such a way that a candidate solution cannot realistically be validated with respect to this feature | Stating unverifiable or undecidable requirements (the only sin absent from the text-formatting example). |

## 2. Dissecting the Classic Case: The Naur–Goodenough/Gerhart Text-Formatting Problem

Meyer's target is Peter Naur's (1969) classic line-breaking problem as revised by John Goodenough and Susan Gerhart (1975/1977) after exposing seven bugs in Naur's original program. Naur's original statement took four lines: given text consisting of words separated by `BLANK` or `NL`, reformat it into lines so that (1) line breaks occur only where the input had `BLANK` or `NL`, (2) each line is filled as full as possible, provided (3) no line exceeds `MAXPOS` characters.

Trying to plug every loophole in Naur's prose (such as consecutive breaks), Goodenough and Gerhart quadrupled the text (Figure 2, 26 lines). Yet Meyer's sentence-by-sentence audit uncovers **six of the seven sins** inside those 26 lines:

1. **Overspecification smuggling language limitations**: the very first sentences mandate a unique terminating sentinel `ET` at the end of the input stream. Meyer points out this existed purely because Naur's Algol 60 lacked end-of-file detection; baking it into the abstract specification elevates a compiler quirk into a data contract and ensures the output (lacking `ET`) cannot be piped into another text processor as in Unix. Likewise, setting a variable `Alarm` to `TRUE` on an oversized word drags program variables into a specification, and discussing error termination at line 16—ten lines before defining the `MAXPOS` limit at lines 25–26—inverts normal logic and exception handling.
2. **Noise and remorse breeding contradiction**: line 1 defines input as a stream of characters; line 10 adds a "clarifying" remark ("thus the input may be viewed as a sequence of words separated by breaks"); line 12 then declares that output shall be "the same sequence of words as input"—a type error (`seq[CHAR]` vs. `seq[seq[CHAR]]`) that also drops leading/trailing break bits. Meanwhile, line 11 simultaneously states that input "may have trailing breaks" and "ends with `ET`", a literal contradiction.
3. **Silence and broken patch definitions**: only at line 24, in a parenthetical remorse clause, is a "line" defined as "characters between two consecutive `NL` characters". Taken literally, the first line, the last line, and any input with fewer than two `NL`s are not "lines" at all and may therefore be infinitely long! Normal-case behavior of `Alarm` is left completely silent.
4. **Ambiguity vs. intentional nondeterminism**: for `MAXPOS = 10` and input `WHO WHAT WHEN`, "as many words as possible per line" admits two equally minimal two-line layouts (`WHO WHAT / WHEN` and `WHO / WHAT WHEN`). Is this intentional nondeterminism, or an unstated greedy-fill overspecification? Similarly, "up to the point of an error" leaves unclear whether truncation stops at the last legal character or the last legal word.

## 3. Detour Through Formalism: Reconstructing the Problem via Relational Composition

Meyer next specifies the problem cleanly using only elementary set theory, sequences (partial functions $1..n \to X$), binary relations, and relational composition. He first models a nondeterministic contract as a binary relation `goal` satisfied by an implementing function `sol: INPUT → OUTPUT` whenever:
$$\mathrm{dom}(goal) \subseteq \mathrm{dom}(sol) \quad \land \quad sol \subseteq goal$$
Any valid implementation need only return *some* output permitted by `goal` on every input in its domain—naturally embracing nondeterminism while cleanly separating normal behavior (the domain of `goal`) from error handling (`exceptional_goal` outside that domain).

He then factors the entangled requirements into **two independent relations plus a minimization selector**:

1. **Compacting consecutive breaks (`short_breaks`)**: let `SINGLE_BREAKS(a)` be the set of subsequences of character sequence $a$ containing no two adjacent breaks (`blank` or `new_line`), and let `COMPACTED(a) = MAX_SET(SINGLE_BREAKS(a), length)` pick those of maximum length. Then `short_breaks(a, b)` holds iff $b \in \mathrm{COMPACTED}(a)$—preserving all non-break characters while collapsing each run of consecutive breaks to a single break.
2. **Enforcing maximum line length (`limited_length`)**: let `EQUIVALENT(b)` be the set of equal-length sequences differing from $b$ only by interchanging `blank` and `new_line`. Crucially, Meyer **abandons the treacherous concept of a "line"** and defines the everywhere-defined function `max_line_length(s)`:
   $$\mathrm{max\_line\_length}(s) \triangleq \max \big\{\, j - i \mid 0 \le i \le j \le \mathrm{length}(s) \land (\forall k \in i+1..j,\; s(k) \neq \mathit{new\_line}) \,\big\}$$
   Because $i = j = 0$ always contributes $0$, the set is never empty—even for empty strings or all-newline inputs. Setting `TRIMMED(b)` to the subset of `EQUIVALENT(b)` satisfying `max_line_length(s) ≤ MAXPOS`, we define `limited_length(b, c)` iff $c \in \mathrm{TRIMMED}(b)$.
3. **Minimizing line count (`FEWEST_LINES`)**: compose the two relations $tr = \mathrm{limited\_length} \circ \mathrm{short\_breaks}$, let $\mathrm{TRANSF}(i) = \{s \mid tr(i, s)\}$, and select those with the fewest `new_line` characters:
   $$goal(i, o) \iff o \in \mathrm{FEWEST\_LINES}(\mathrm{TRANSF}(i))$$

This formalization yields two immediate payoffs:
- **Error boundaries emerge as theorems**: unsolvable inputs (oversized words) are no longer bolted on as ad-hoc prose clauses; one proves directly that $\mathrm{dom}(goal)$ consists precisely of all sequences in which every `MAXPOS + 1` consecutive characters contain at least one break.
- **Superior natural language as a byproduct (Figure 5)**: translating the mathematical insight back into English cuts Goodenough and Gerhart's specification in half, eliminates the fragile definitions of "word" and "line", and reduces the specification to three crystal-clear rules—replace each run of one or more breaks by a single break; ensure every `MAXPOS + 1` consecutive characters contain a `new_line`; minimize total `new_line`s—followed by a clean separate paragraph for the exceptional domain when `MAXPOS + 1` consecutive non-breaks occur.

## 4. Companion Foundation: Liskov & Zilles (1975) Six Criteria for Data Abstraction Specifications

Ten years prior to Meyer, Barbara Liskov and Stephen Zilles (*Specification Techniques for Data Abstractions*, 1975) surveyed five specification techniques (fixed formal domains, arbitrary known formal domains, state-machine models, implicit axioms, and algebraic specifications) and established **six fundamental criteria** for judging any specification method:

1. **Formality**: mathematically rigorous notation enabling correctness proofs and equivalence analysis.
2. **Minimality**: stating *only* constraints strictly necessary to define the desired behavior, excluding extraneous assumptions or representation detail so implementers are not needlessly bound.
3. **Wide range of applicability**: able to specify diverse abstractions uniformly rather than only specialized structures.
4. **Constructibility**: feasible for designers to write at reasonable cognitive cost without obscure implicit axioms.
5. **Comprehensibility**: clear and readable for both clients and implementers as a reliable contract.
6. **Extensibility**: localized edits accommodate evolving requirements or new operations without rewriting the whole specification.

Liskov and Zilles's **minimality** directly underpins Meyer's critique of **noise** and **overspecification**: extraneous prose is not merely verbose—it shrinks the set of valid implementations or breeds internal contradictions.

## 5. Methodological Implications for Specification Design and Legacy Reverse Modeling

Combining Meyer's Seven Sins (1985) with Liskov–Zilles minimality (1975) yields a **two-blade pruning test** for specification reviews and legacy reverse admission:

1. **Noise-Elimination Blade**: inspect each candidate rule or field note and ask: **if we delete it, does the set of legal implementations grow?** If not (it is merely a logical consequence of existing clauses, a synonym restatement, or background implementation commentary), it is **noise** and must be deleted.
2. **Overspecification-Elimination Blade (Counterexample-Driven Minimality Gate)**: if deleting or relaxing a rule *does* enlarge the set of legal implementations, ask immediately: **do the newly admitted implementations represent genuinely unacceptable business failures, or merely alternative algorithms, pipelines, or representations that still fulfill the contract?** Every rule admitted from legacy code must supply a **concrete unacceptable counterexample (bad implementation or bad trace) that deleting the rule would permit**; without one, the rule is **overspecification** and must be removed or relaxed.
3. **Define the Normal Partial Relation First, Derive Exceptions Second**: following Meyer's split of `goal` and `exceptional_goal`, establish the minimal, bias-free relation over the normal domain first and derive boundary/error domains systematically, preventing remorse clauses and contradictions.
