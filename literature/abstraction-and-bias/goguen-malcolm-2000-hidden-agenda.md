# A Hidden Agenda: Hidden Algebra, Behavioral Satisfaction, and Coinduction

> Authors: Joseph A. Goguen, Grant Malcolm (companion foundation: Donald Sannella, Andrzej Tarlecki)
> Source: *Theoretical Computer Science*, Vol. 245, No. 1, August 2000, pp. 55–101, DOI: `10.1016/S0304-3975(99)00275-3` (preprint: UCSD Tech Report CS97-538, 1997; online preprint: `https://cseweb.ucsd.edu/~goguen/pps/ha.ps`); companion observational equivalence foundation: D. Sannella & A. Tarlecki (1987), *On Observational Equivalence and Algebraic Specification*, *Journal of Computer and System Sciences*, Vol. 34, No. 2–3, pp. 150–178, DOI: `10.1016/0022-0000(87)90023-7`
> Type: Technical reading notes (original copyright belongs to the authors/publishers)

Classical many-sorted algebraic specification (initial algebra semantics) excels at immutable pure data values and abstract data types (such as natural numbers, Booleans, and mathematical sets), yet repeatedly runs into trouble with **encapsulated mutable state, objects, concurrency, nondeterminism, and implementation refinement**. Demanding that every equational axiom hold *strictly* (literally) in an implementing algebra excludes efficient implementations whose internal memory representations differ even when their external behavior is identical—for example, implementing a single-value storage cell using a list that retains its full write history, or implementing a set using a list with duplicates. Joseph Goguen and Grant Malcolm's comprehensive paper *A Hidden Agenda* (2000) unifies algebraic specification, information hiding, object orientation, concurrency, and **coinduction** around the dual pillars of *visible vs. hidden sorts* and **behavioral satisfaction**. Earlier, Donald Sannella and Andrzej Tarlecki (1987) established the institution-theoretic semantics of observational equivalence and *abstractor implementations*. These notes answer four questions: why pure value *visible sorts* and encapsulated stateful *hidden sorts* require distinct semantics; how behavioral satisfaction relaxes literal equality to restore representational freedom; how hidden coinduction proves behavioral equivalence and refinement without enumerating infinitely many experimental contexts; and how Sannella–Tarlecki's observational abstractors and hidden algebra jointly characterize external observability.

## 1. Platonic Values and Aristotelian States: Visible vs. Hidden Sorts

In Section 2, Goguen and Malcolm draw a distinction that is simultaneously philosophical and practical:

- **Visible sorts ($V$)**: represent pure data values (natural numbers, Booleans, strings, attribute values) with an immutable, "Platonic" character. So that system components can share data, hidden algebra fixes a **data universe** $(V, \Psi, D)$, where $D$ is a fixed data algebra (commonly with initial algebra semantics to support structural induction and inequality reasoning).
- **Hidden sorts ($H$)**: represent the internal state spaces of objects or abstract machines with a mutable, "Aristotelian" character. Elements of hidden sorts cannot be inspected directly from outside; they can only be observed indirectly through operations.

A **hidden signature** $(H, \Sigma)$ extends the visible data signature $\Psi \subseteq \Sigma$ subject to two structural constraints:

- **(S1) Data encapsulation**: every operation whose arguments and result are all of visible sorts must already belong to $\Psi$—a hidden specification may neither add new pure-data operations to the fixed data universe nor include $\Psi$-equations in its hidden theory $E$ that disturb $D$.
- **(S2) Single-object focus (monadicity in hidden sorts)**: each operation takes at most one argument of a hidden sort (note: Section 3.8 cites Roşu and Goguen's extension relaxing this restriction to multi-hidden-argument operations).

Every operation in $\Sigma \setminus \Psi$ therefore falls into one of three roles:
1. **Attributes**: take one hidden state (plus optional visible arguments) and return a **visible** value (external observation);
2. **Methods**: take one hidden state (plus optional visible arguments) and return a **hidden** state (state transition);
3. **Generalized hidden constants**: take only visible arguments (or none) and return a hidden state (initial state selection).

## 2. Experimental Contexts and Behavioral Satisfaction

How do we decide whether two hidden states are "the same" using only externally observable phenomena? The paper formalizes this through **contexts** (experiments):

- **$\Sigma$-context**: a $\Sigma$-term $c[z]$ of **visible** sort containing a single occurrence of a free hidden-sorted variable $z$. Intuitively, $c[z]$ applies a finite sequence of methods to an object and finishes by reading a visible attribute. For a single-cell store `X` (with constant `init`, method `putx(N, S)`, and attribute `getx S`), both $c_1[z] = \text{getx}(z)$ and $c_2[z] = \text{getx}(\text{putx}(1, z))$ are valid contexts.
- **Behavioral equivalence ($\equiv_\Sigma$)**: on visible sorts, behavioral equivalence is literal equality; on a hidden sort $h$, $a \equiv_\Sigma a'$ for $a, a' \in A_h$ holds if and only if **every appropriate visible context $c \in C_\Sigma[z]$ yields the exact same visible data value**: $A_c(a) = A_c(a')$.
- **Behavioral satisfaction ($\models\!\!\!\equiv$)**: a hidden $\Sigma$-algebra $A$ behaviorally satisfies an equation $(\forall X)\, t = t'$ if and only if for every appropriate visible context $c$, $A$ strictly satisfies the visible equation $(\forall X)\, c[t] = c[t']$.

### Classic Example: Two Non-Isomorphic Models of Cell `X`
Examples 3 and 7 vividly separate strict satisfaction from behavioral satisfaction for the cell theory `X` (axiomatized by `getx(putx(N, S)) = N`):

- **Minimal model $C$**: stores just a single natural number, $C_{\text{State}} = \omega$, with `putx(N, M) = N`. It **strictly satisfies** the overwrite idempotence law `putx(N, putx(M, S)) = putx(N, S)`.
- **History model $H$**: stores the entire write history in a list, $H_{\text{State}} = \omega^*$, with `putx(N, S) = N :: S` and `getx` returning the head. Obviously `[N, M, ...]` and `[N, ...]` are **not equal** in memory, so $H$ **violates** the overwrite equation strictly and is not isomorphic to $C$. Yet $H$ **behaviorally satisfies** the equation completely, because every external context can only inspect the head via `getx` and can never observe overwritten history suffixes.

Hidden algebra therefore adopts **loose behavioral semantics over fixed visible data**: any implementation that agrees on all visible experiments is a valid model, without forcing all implementations to be isomorphic to a unique initial or final algebra.

## 3. Nondeterminism, Hidden Coinduction, and Behavioral Refinement

### 1. Modeling Nondeterminism via Undefined Terms
Section 2.4 shows that hidden algebra captures nondeterminism and implementation freedom without heavy powerdomain machinery. Whenever a visible ground term (such as `top(empty)` in `NDSTACK` or `top(push(S))` after a parameterless `push`) is not uniquely pinned down by the axioms, it is termed **undefined** (non-lexic). Under loose behavioral semantics, each concrete model remains a deterministic "possible world", while the specification admits the entire family of consistent worlds; refinement simply narrows this freedom. Section 3.8 further demonstrates that defining behavioral equivalence $\equiv_\Gamma$ with respect to a subsignature $\Gamma \subseteq \Sigma$ (e.g., observing only `top` and `pop`, omitting `push`) even accommodates runtime internal nondeterminism where two invocations of `push` yield different values.

### 2. Hidden Congruences and Hidden Coinduction
Because there are infinitely many contexts $c[z]$, checking them individually is infeasible. Section 3 establishes the paper's cornerstone theorem (Theorem 26):

> **On any hidden $\Sigma$-algebra $A$, behavioral equivalence $\equiv_\Sigma$ is the largest hidden congruence (an equivalence relation that is the identity on visible sorts and is preserved by all operations).**

This yields **hidden coinduction**: to prove two hidden terms behaviorally equivalent, exhibit a candidate relation $R$, verify that $R$ is the identity on visible sorts and is preserved by all methods and attributes (hence a hidden congruence), and check that the two terms lie in $R$. For the parallel composition of two independent cells `XY`, defining $S_1 \,R\, S_2 \iff \text{getx}(S_1) = \text{getx}(S_2) \land \text{gety}(S_1) = \text{gety}(S_2)$ and verifying preservation under `putx` and `puty` immediately lets OBJ3 mechanically prove the non-interference commutativity law `putx(M, puty(N, S)) ≡ puty(N, putx(M, S))`—even when the underlying history model violates commutativity literally. Section 3.3 also constructs the final hidden algebra $F_\Sigma$ (mapping each abstract state to its function from contexts to visible values), explaining categorically why structural induction corresponds to initial algebras while coinduction corresponds to final algebras.

### 3. Behavioral Refinement Between Theories
Sections 3.5–3.6 define refinement as a hidden signature morphism $\phi$ from an abstract hidden theory $(\Sigma, E)$ to a concrete hidden theory $(\Sigma', E')$ such that the $\phi$-reduct of every concrete model **behaviorally satisfies** the abstract axioms $E$. Implementing the two-cell specification `XY` using slots 1 and 2 of an array theory `ARR` (yielding `XYA`) both reifies the data structure and resolves initial-value underspecification.

## 4. Companion Foundation: Sannella & Tarlecki (1987) Observational Equivalence and Abstractors

Prior to hidden algebra, Sannella and Tarlecki's *On Observational Equivalence and Algebraic Specification* (1987) established observational abstraction at the level of general **institutions**:

- **Designated observable sorts $\text{OBS}$**: partitions sorts into externally observable sorts $\text{OBS}$ and internal hidden sorts. Two $\Sigma$-algebras $A$ and $B$ are **behaviorally equivalent** with respect to $\text{OBS}$ ($A \equiv_{\text{OBS}} B$) if and only if all observable computations (terms whose variables and result belong to $\text{OBS}$) produce identical results in $A$ and $B$.
- **General observational equivalence**: generalizes further to any prescribed set of observation sentences $\Phi$, identifying models that assign identical truth values to every sentence in $\Phi$.
- **Abstractor specifications and abstractor implementations**: introduces an observational abstraction operator that widens the model class of a specification $SP$ from strict models to **all algebras observationally equivalent to some model of $SP$** (for instance, allowing an unordered list with duplicates to implement a mathematical set specification). This directly resolves the problem of writing model-oriented specifications without baking representation details into the contract.

## 5. Methodological Implications for Specification Design and Legacy Reverse Modeling

Goguen–Malcolm (2000) and Sannella–Tarlecki (1987) map directly onto a layered specification architecture (stateless pure-value theory modules vs. stateful contract modules) and sharpen reverse-engineering triage:

1. **Separate Visible Value Theories from Hidden State Contracts**: pure value domains (currency arithmetic, permission partial orders, interval algebra) correspond to **visible sorts**, where strict literal algebraic laws (associativity, idempotence) belong. Stateful encapsulated modules correspond to **hidden sorts**, whose contract modules should state only behavioral constraints observable through visible port attributes—never literal equalities over invisible internal representations.
2. **Visible Context Penetration Test**: whenever reverse analysis extracts an internal data-structure invariant that holds 100% literally in legacy code (e.g., "internal array is strictly sorted by key", "hash table contains no tombstones", "B+ tree is height-balanced", "history log has no redundant entries"), ask immediately: **does there exist an alternative implementation that literally violates this invariant yet produces identical outputs under every visible port context?** If yes, the invariant is merely an internal representation maintenance condition, not an external behavioral contract—unless the interface itself exports an attribute that exposes the difference (such as an ordered range scan).
3. **Guard Against "Non-Isomorphic Means Wrong" Review Bias**: just as the minimal cell model $C$ and history model $H$ are non-isomorphic yet behaviorally identical, sound refactorings routinely change internal representation or retain different historical metadata. Fidelity to a contract is judged by **behavioral satisfaction**, never by internal structural isomorphism.
