# Advances in VDMTools: Tool Components and Industrial Applications for Formal Modeling in VDM

These reading notes are distilled from *"VDMTools: advances in support for formal modeling in VDM"* by John Fitzgerald, Peter Gorm Larsen, and Shin Sahara, published in *ACM SIGPLAN Notices*, Vol. 43, No. 2 (2008). The notes follow the full PDF text of Newcastle Technical Report CS-TR-1057 (November 2007), available at https://www.cs.ncl.ac.uk/publications/trs/papers/1057.pdf. The paper answers several concrete questions: which three VDM dialects VDMTools supports; what components make up the toolchain and where each fits in the modeling workflow; how syntax checking, static analysis, proof obligation generation, execution, testing, code generation, and distributed model validation work; which industrial deployments (including TradeOne) used VDMTools; and how the tool is distributed and planned to evolve.

## 1. Abstract and Background

The paper surveys the state of **VDMTools**, a suite of tools for analyzing system models written in the Vienna Development Method (VDM) formal notation. VDMTools supports three dialects:
1. **VDM-SL**: the ISO-standard VDM Specification Language with modular structuring;
2. **VDM++**: an object-oriented extension supporting concurrency;
3. **VICE** (VDM++ in Constrained Environments): an extension of VDM++ for modeling and analyzing distributed, real-time embedded systems.

Core capabilities include thorough static semantic checking, automatic code generation, round-trip mapping with UML class diagrams, documentation support, test coverage analysis, and interactive debugging. Throughout, the toolchain emphasizes cost-effective development and industrial deployment of formal models.

In the background section, the authors situate formal methods as mathematically grounded techniques for system modeling, analysis, and development—analogous to mathematical analysis in classical engineering disciplines—that raise confidence in design reliability and robustness. Formal methods can be applied at varying levels of rigor, and the central industrial challenge is balancing formalization effort against insight gained. VDM is one of the most mature formal methods, focused primarily on modeling and developing functional behavior. After constructing a formal VDM model, engineers can apply analyses ranging from testing to formal proof to check internal consistency and conformance to requirements or design.

The authors review pragmatic VDM-SL prototyping workflows. For instance, Kans and Hayton prototyped VDM-SL specifications in ABC+ for teaching, and Borba and Meira built a semi-automatic translator from VDM-SL to Lazy ML. The drawback of such approaches is introducing a second formalism (ABC+ or Lazy ML) to carry VDM-SL semantics, leaving prototyping tied to the host programming language rather than tailored to VDM-SL. Similar debates surround executable specifications across formal methods; Liu's SOFL work incorporates VDM-derived constructs and supports animating models directly from systematically derived execution scenarios.

At the opposite end from pure execution sits mathematical proof. Bicarregui et al. [5] provide a sound, constructive proof methodology for VDM, and foundational theory supports fully formal refinement from abstract model to verified implementation [24]. However, the authors note that full proof-based development is rarely cost-effective at industrial scale—even with state-of-the-art provers—though notable successes exist in methods such as B.

Evolving from the IFAD VDM Toolbox, VDMTools targets all three VDM dialects and supports a pragmatic workflow: syntax checking, comprehensive static semantic checking, documentation support, and test/debug validation over a large executable subset. VDMTools has scaled successfully to models reaching 100,000 lines of VDM.

## 2. Key Characteristics of the VDM Modeling Notation

Section 2 highlights the features of VDM that shape tool support.

VDM models center on **data type definitions**, built from abstract basic types and type constructors including union types, record types, sets, sequences, and maps. Any type definition may carry an **invariant**—a boolean predicate that every element of the type must satisfy. For example, `PosReal = real inv r == r >= 0` defines the type of all non-negative real numbers.

Types appear in **function definitions**. The paper illustrates an implicit sorting function `ImplSort` taking an input sequence `l` of `PosReal` and returning a `PosReal` sequence `r`. Rather than giving an algorithm, the body specifies a **postcondition**: `r` must be a permutation of `l` (`IsPermutation(r, l)`) and ordered (`IsOrdered(r)`). Because input elements satisfy the `PosReal` invariant, the function body may rely on it.

Functions may also be defined **explicitly**. The helper `IsOrdered` is defined explicitly as a boolean expression asserting that for any two sequence indices, the value at the higher index is at least the value at the lower index. Type invariants and implicit specifications together make logic the cornerstone of VDM.

Beyond pure functions, VDM provides built-in **persistent state variables** modified by **operations**, which may likewise be specified implicitly (via preconditions and postconditions) or explicitly.

VDM++ adds object-oriented structure and concurrency, representing persistent state as instance variables and specifying inter-thread synchronization constraints logically. The VICE extension adds explicit time modeling and deployment of functionality onto distributed system resources.

## 3. Architecture and Components of VDMTools

Section 3 details the structure and workflow of VDMTools. Figure 1 depicts the central **Specification Manager**, housing syntax and type checking, documentation generation, test coverage and statistics, interpreter and debugger (with CORBA API and dynamic linking), integrity checker, Java reverse engineering, and code generators. Inputs include VDM models, external code, logfiles, and Java source; outputs include formatted documentation, proof obligations, C++ code, and Java code. Figure 2 shows the VDMTools action menu: Syntax Check (F5), Type Check (F6), Integrity Check (Ctrl+F9), Generate C++ (F7), Generate Java (F8), Pretty Print (Ctrl+F7), and Java to VDM (Ctrl+F8).

VDMTools supports concurrent team development by allowing a model to span multiple files. Models can be authored in ASCII, Unicode (e.g., for Japanese identifiers/comments), or literate programming format interleaving LaTeX macros—enabling standard version control such as CVS. Models can also be written in Microsoft Word saved as RTF using designated styles. Guided by industrial adoption priorities, the authors favored robustness over speculative advanced features.

### 3.1 Producing Documents

Because a formal model is an unambiguous system description, it serves as a foundation for specification and implementation documentation alongside informal prose, graphical structural models, and commentary. VDMTools supports multi-file model assembly, pretty-printing ASCII/Unicode models into mathematically typeset LaTeX, and automatic LaTeX index generation—features proven indispensable for large specifications.

### 3.2 Syntax Checking

VDMTools checks model syntax and pinpoints errors with source locations in the source window, with optional integration to open the offending source file in the user's preferred external editor.

### 3.3 Type Checking

After syntax checking, the static semantic analyzer checks type errors, scoping errors, invalid function arguments, mismatched assignments, undefined variables, and module import/export mismatches. Because VDM has a rich type system (including union types and recursive types) with formal static semantics, the checker performs extended static analyses over arbitrarily nested combinations of VDM types.

For large specifications, modular checking before integration is essential. The static semantic analyzer checks individual VDM-SL modules and VDM++ classes in isolation, and verifies interface consistency when multiple modules or classes are checked together.

### 3.4 Integrity Checking

Beyond static type checking, VDM defines **proof obligations (POs)** capturing semantic consistency and potential runtime errors. For example, a **satisfiability obligation** requires functions and operations to respect output type invariants and persistent state invariants; runtime checks guard partial operators against division by zero or out-of-bounds indexing. The VDMTools Integrity Checker [4] locates every site where a proof obligation may be violated and generates its formal description, which can then be discharged by human inspection or exported to external theorem provers [47].

### 3.5 Executing VDM Models

To aid comprehension of complex models, VDMTools includes an interpreter and debugger supporting breakpoints on functions/operations, expression- and statement-level stepping, call-stack inspection, and VDM-specific dynamic checking of type invariants, preconditions, and postconditions.

The interpreter also integrates legacy external C++ code via dynamic link libraries (`.ddl`) whose interfaces are declared in VDM [19], and ships built-in standard libraries for mathematics and I/O.

A major strength compared with earlier prototyping approaches [6, 25] is the breadth of VDMTools' executable subset, covering higher-order functions, polymorphic functions, loose pattern matching, set/sequence/map comprehensions, lambda expressions, and exception handling [30]. Because VDM is a modeling language rather than a programming language, non-executable constructs remain—specifically bindings ranging over unbounded types and purely implicit functions/operations—though research shows the executable subset can be expanded further [18].

### 3.6 External Access via an API

Checking internal consistency is not enough; models must also be **validated** to build confidence that they faithfully reflect stakeholder expectations. Because domain experts are rarely fluent in formal notations, VDMTools exposes a CORBA-based API allowing external C++ or Java applications to drive the full VDMTools engine. Teams can build domain-specific GUIs backed directly by the formal model so feedback from scenario walkthroughs can be folded into the model immediately without recompiling an application.

### 3.7 Support for Validating Distributed Models

The VICE dialect includes an interpreter that automatically writes an external logfile recording every observed execution event, stamped with time and (in distributed models) the computing resource on which it occurred [45]. Graphical visualization exposes architectural bottlenecks early in design: Figure 3 plots time on the horizontal axis against computing resources on the vertical axis, showing busy intervals as thick bars, inter-resource messages as thin lines, and task context switches as arrows.

An experimental extension allows engineers to formulate **validation conjectures** (system-level timing requirements), check logfiles automatically against them, and highlight violations graphically on the trace display [15] (evaluated experimentally but not yet integrated into mainstream VDMTools).

### 3.8 Systematic Testing

In industrial practice, systematic testing remains the most widely used method for building confidence in a model. Beyond interactive execution, the interpreter supports a batch testing mode driven by standard shell scripts, enabling thorough regression suites over large formal models with test coverage statistics.

### 3.9 Code Generators

VDMTools includes C++ and Java code generators covering roughly 95% of the VDM language. Generating code from a type-checked model yields rapid implementations, though generated code is typically slower than hand-written code; suitability depends on application performance budgets. Notably, parts of VDMTools itself were developed as VDM models and code-generated into production. The generators also preserve manual edits to designated regions across regeneration cycles.

### 3.10 Reverse Engineering Support for Java

A beta reverse-engineering component translates a subset of Java into low-level VDM++ models (excluding GUI libraries, which are better connected via the CORBA API). At the time of publication, this capability was intended primarily for research and experimentation.

### 3.11 Implementation

Once a model has been validated through proof obligation review and testing, implementation follows. The authors report that once an implementation strategy is selected, translating a formal VDM model into production code is largely mechanical, though still mostly manual. In VDMTools' own development, VDM data structures (sets, maps, sequences) were backed by C++ library classes, parts were generated directly from models, and specification-level test suites were reused against the implementation to catch translation bugs.

## 4. Industrial Applications

Section 4 surveys publicly documented industrial applications of VDM and VDMTools:

- **ConForm**: A British Aerospace experiment comparing conventional development against VDM-based development of a trusted gateway [28, 42].
- **Dust-Expert**: A UK safety-related project by Adelard evaluating safety properties of industrial plant layouts [41, 43].
- **VDMTools itself**: Major components of VDMTools were specified and developed in VDM by IFAD (Denmark) and CSK (Japan) [27].
- **SIC2000**: A GAO (Germany) project integrating sensor software and hardware in banknote-processing machines [40].
- **ISEPUMS**: An aerospace project applying VDM to message handling for the SPOT4 satellite [39].
- **TradeOne**: Critical components of CSK Systems' back-office system for the Japanese stock exchange were built with VDM. Comparative measurements of developer productivity and defect density between VDM-developed components and conventionally developed code are reported in Fitzgerald, Larsen, Mukherjee, Plat, and Verhoef, *Validated Designs for Object-oriented Systems* (Springer, 2005) [16].
- **FeliCa Networks**: Operating system development for integrated circuits used in mobile phone applications [26].

Many additional deployments in safety-critical industries could not be publicly detailed due to confidentiality.

## 5. Availability and Platforms

VDMTools runs on Windows, Linux, Solaris (Intel PC), and macOS, distributed via registration at http://www.vdmtools.jp/en/. Free academic licenses are available to bona fide academic institutions under license agreement, and free industrial evaluation/license agreements are available from CSK Systems.

## 6. Future Plans

The authors outline four main roadmap priorities for VDMTools:

- **Documentation generation**: Adding a JavaDoc-inspired "VDMdoc" generator [32].
- **Standard libraries**: Expanding built-in libraries requested by existing users.
- **Test automation**: Integrating systematic test-sequence automation, initially exploring the UniTesK approach [8] alongside other candidates.
- **Proof support**: Integrating proof-support enhancements developed under the open-source Overture initiative [35, 47].

The authors expect Japanese industrial adoption to remain a primary driver for VDMTools, while Overture serves as an open platform for application and prover research. In parallel, new academic curricula emphasize formal modeling as a vehicle for teaching transferable abstraction and rigorous reasoning skills [29], supporting broader industrial adoption of formal methods.
