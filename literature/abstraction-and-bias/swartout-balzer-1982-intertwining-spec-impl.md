# On the Inevitable Intertwining of Specification and Implementation (and Hyrum's Law of Implicit Legacy Contracts)

> Authors: William Swartout, Robert Balzer (evolutionary empirical companions: Titus Winters, Tom Manshreck & Hyrum Wright; Nicolas Harrand et al.)
> Source: *Communications of the ACM (CACM)*, Vol. 25, No. 7, July 1982, pp. 438–440, DOI: `10.1145/358557.358572`; modern engineering and empirical companions: T. Winters, T. Manshreck & H. Wright (2020), *Software Engineering at Google*, Ch. 1 "Hyrum's Law", O'Reilly, URL: `https://abseil.io/resources/swe-book/html/ch01.html`; N. Harrand, A. Benelallam, C. Soto-Valero, F. Bettega, O. Barais & B. Baudry (2021), *API Beauty is in the eye of the Clients: 2.2 Million Maven Dependencies reveal the Spectrum of Client-API Usages*, *Journal of Systems and Software*, Vol. 184, 111134, DOI: `10.1016/j.jss.2021.111134` (preprint `https://arxiv.org/abs/1908.09757`)
> Type: Technical reading notes (original copyright belongs to the authors/publishers)

In the textbook ideal of software engineering, specification (*what*) and implementation (*how*) sit behind an airtight wall: produce a spotless, implementation-independent specification, freeze it, and hand it over to implementers. William Swartout and Robert Balzer's iconic three-page CACM article (1982) punctured that illusion. They argue that **the intertwining of specification and implementation is not an accidental lapse in engineering discipline, but an inherent structural property of software development**. Nearly four decades later, Google's **Hyrum's Law** (2020) and Harrand et al.'s empirical study of **2.2 million Maven dependencies** (2021) demonstrated the harsh ecosystem-scale consequence of this intertwining: once implementation compromises and incidental behaviors leak across an external interface and accumulate downstream dependents, they harden into de facto implicit contracts. These notes answer four questions: why implementation inevitably feeds back into and rewrites specification (via technical limitations and implementation-inspired augmentations); how the package router and bounded stack exemplify physical and implementation constraints flowing upward into specification; what Hyrum's Law (with its hash-ordering example) and the 2.2M Maven study reveal about legacy evolution; and how legacy reverse modeling should adjudicate already-leaked historical compromises.

## 1. Refuting the Waterfall Illusion: Why Specifications Cannot Close Before Implementation

Swartout and Balzer challenge the classical premise that a specification must state *what* without touching *how* and be finalized before implementation starts. In any non-trivial system, every specification is merely a description at one level of abstraction: relative to higher-level user intent it is already an *implementation*, and when refined into lower-level realization, the implementation process inevitably feeds back to reshape the upper specification.

The authors identify two ineradicable forces by which **implementation changes specification**:

### 1. Limitations of Implementation Technology Force Specification Revisions
Abstract specifications routinely presume idealized unbounded resources, zero latency, or frictionless environments. As soon as realization meets real hardware, data structures, or physical machinery, technological bounds force changes to externally observable behavior:
- **Abstract data type example (bounded stack)**: a high-level specification defines an unbounded stack. Once target architecture or performance constraints dictate a **fixed-size array** implementation, stack depth acquires a hard upper bound, and the specification must now define what happens on push-when-full (error, truncation, or exception)—a pure implementation decision rewriting the external contract.
- **Physical and real-time constraints (the Package Router)**: Swartout and Balzer introduce the now-famous **package router** example (modeled in USC/ISI's Gist operational specification language). Packages slide by gravity down a binary tree of pipes fitted with two-position switches, a barcode reader at the source, and destination bins at the bottom. The ideal specification simply demands routing every package to its barcode's target bin. Confronting physical hardware immediately reveals that switches **cannot flip while a package is passing through them**, sliding packages can catch up and **bunch** in pipes, and sensor placement and sampling latencies are finite. Consequently, the original "100% accurate delivery" specification is unrealizable and must be amended—for example, permitting packages spaced too closely for safe switching to be routed to a designated misrouted bin, or imposing source release-spacing constraints.

### 2. Implementation Choices Suggest Specification Augmentations
Intertwining works in the opposite direction as well: reusing an existing library, algorithm, or component during implementation frequently provides valuable capabilities never envisioned in the original specification at near-zero extra cost. For instance, adopting an existing pattern-matching routine to implement simple text search brings wildcard matching along for free; rather than artificially disabling it, teams revise the specification to adopt wildcard search as an official feature.

Swartout and Balzer conclude that **specification and implementation are not sequential isolated phases, but a co-evolving double helix**. Denying this intertwining causes specifications to drift rapidly into obsolete paperwork and leaves future maintainers blind to why historical compromises exist.

## 2. Ecosystem Echoes Four Decades Later: Hyrum's Law and Implicit Legacy Contracts

While Swartout and Balzer analyzed how implementation leaks back into specification inside a *single system's development*, long-lived software with large downstream ecosystems amplifies this intertwining dramatically.

### 1. Hyrum's Law (Winters, Manshreck & Wright, 2020)
In Chapter 1 ("What Is Software Engineering?") of *Software Engineering at Google*, the authors elevate Hyrum Wright's observation to a law of software entropy:

> **"With a sufficient number of users of an API, it does not matter what you promise in the contract: all observable behaviors of your system will be depended on by somebody."**

The book's signature example is **hash table iteration order**:

- Nearly every language reference explicitly declares that iterating over a hash set (e.g., `{"apple", "banana", "carrot", "durian", "eggplant"}`) has **undefined** order and must not be relied upon.
- Yet as soon as a deterministic hash implementation consistently emits elements in the same order, downstream clients—and even remote callers consuming serialized RPC payloads—silently build business logic or snapshot tests depending on that exact sequence.
- Later, when maintainers legitimately alter iteration order to **mitigate hash-flooding DoS attacks** or **adopt a faster hash table**, these unpromised "implementation byproducts" break downstream consumers at scale.
- Ironically, the book notes an extreme corollary: when certain languages deliberately **randomized hash iteration order** per run to prevent order dependence, some users began relying on hash iteration as a cheap random number generator—so even removing randomness broke them!

Like entropy, Hyrum's Law cannot be abolished; it must be recognized, weighed, and managed. Whenever an accidental implementation artifact becomes externally observable, maintainers face an explicit trade-off between the benefits of changing it (security, performance, maintainability) and the cost of breaking implicit downstream dependencies.

### 2. Large-Scale Empirical Evidence: 2.2 Million Maven Dependencies (Harrand et al., 2021)
A seeming paradox existed around Hyrum's Law: practitioners insisted every public behavior gets depended on, whereas earlier academic studies reported that most clients use only a tiny fraction of an API. In *API Beauty is in the eye of the Clients* (*JSS*, 2021), Nicolas Harrand et al. analyzed **94 of the most popular Java libraries on Maven Central across 829,410 client artifacts (~2.2 million dependency links)** and resolved the paradox—**both observations hold simultaneously**:

1. **Long-tail coverage confirms Hyrum's Law**: once client counts grow large enough, nearly every public API type in a library is eventually used by at least one client, disproving the assumption that obscure public behaviors are safe to change freely in large ecosystems.
2. **Highly concentrated core subset**: at the same time, almost every library has a tiny **core subset of API types** shared by the vast majority of clients.

For API and specification designers, this yields two hard rules: focus documentation and testing disproportionately on the core subset, and keep the externally observable surface area ruthlessly minimal—**expose only behaviors you are genuinely willing to stand behind long-term**.

## 3. Methodological Implications for Specification Design and Legacy Reverse Modeling

Reading Swartout–Balzer (1982) and Hyrum's Law (2020/2021) at the culmination of the *abstraction and implementation bias* literature illuminates the subtlest and riskiest **gray zone** in legacy reverse modeling:

- If an implementation compromise remains invisible outside the interface (inside WRSPM's $s_h$, undetectable by Trace Quotient or visible contexts), it is purely an internal implementation detail and stays out of the specification.
- **If, however, a behavior born of historical technical limits or accidental implementation choices (fixed capacity caps, specific iteration orders, error-string formats, quirky legacy tolerances) has already leaked onto the externally observable interface** and may have downstream dependents, it can neither be silently deleted as "mere noise" (risking silent compatibility breakage) nor blindly enshrined as an "eternal essential invariant" (permanently freezing architecture evolution).

This yields the final **Intertwining & Legacy Lock-In Gate** for legacy reverse modeling:

1. **Distinguish Essential Contracts from Leaked Historical Compromises**: combine WHY-chain goal tracing to flag externally observable rules whose origin is actually a historical technical limit or accidental implementation artifact.
2. **Never Decide Compatibility vs. Cleanup Unilaterally**: for a leaked historical compromise, the question "is this now a de facto contract we must preserve for downstream compatibility, or historical baggage whose migration cost we will pay to relax?" is a **product, compatibility, and evolution-cost value decision** with no unique objective answer in code or logic alone.
3. **Preserve Vagueness Explicitly via Candidate Precisifications Until Human Resolution**: when reverse modeling surfaces such a candidate legacy invariant born from specification–implementation intertwining, do not flatten both stances into a single arbitrary choice. Represent the two candidate **precisifications** explicitly side by side (e.g., `legacy_compat` preserving the leaked historical behavior vs. `clean_contract` enforcing only the essential domain contract and demoting the historical artifact to implementer freedom), handing the explicit resolution decision to the human stakeholder.
