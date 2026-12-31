# SSoT

**English** · [简体中文](README.zh-CN.md)

**SSoT (Single Source of Truth)** is an agent-driven, three-layer progressive formal design, verification, legacy reverse-distillation, and human **conceptual-translation & cognitive-offloading** toolchain. It pairs an exact formal inner core for AI agents and verifiers (**LikeC4** structure → **VDM-SL** theory & contracts → **Quint** concurrent/crash composition replayed in **VDMJ**) with a bilingual outer workbench (`ssot serve` on [Artideck](https://artideck.dev), `explain/`, `diff/`, and Gherkin `.feature` exports) translated one-way into the **audience's native domain language**: the explanation layer translates high-dimensional abstract mathematical notation into the native engineering and business language of architects, developers, and product stakeholders to reduce cognitive load while preserving full boundary precision—letting teams drill down through boundaries, concrete operation/calculation examples, and failure replays and drop element-anchored comments without parsing formal syntax.

### Functional Capabilities at a Glance

| Capability Area | What SSoT Provides |
|---|---|
| **Zero-runtime-dependency native toolchain & bilingual skills** | One zero-argument install ships 20 pure-Markdown skills ([`skills/`](skills/) in English, [`skills-zh/`](skills-zh/) in Chinese, auto-selected by locale) plus prebuilt `ssot` (bundling LikeC4 and Quint), native `ssot-vdm` (VDMJ + QuickCheck), native Rust `ssot-native` (ELK layout, orthogonal edge routing, PNG/SVG scene renderer), and the Quint Rust evaluator—no Bun, Node, or Java needed at runtime |
| **Inbound git hotspot reverse-tracing & legacy distillation** | `ssot hotspots` ranks high-churn files, modules, co-change pairs, rename-resolved fix commits, and linked GitHub issues/PRs; isolated subagents (`ssot:hotspot` + `ssot:reader`) apply `dual-signal triage` and 5 `abstraction & de-biasing checks` to collapse ~95% peripheral noise, block schema/lock leaks, and escalate `candidate legacy invariant`s for human decision |
| **Hierarchical C4 structure & deployment trust boundaries** | Five strict C4 element kinds (`actor`, `system`, `container`, `store`, `component`), `metadata group` sibling clustering, `#owned` plugin expansion inside `#external` host systems, `#untrusted` and domain-specific deployment trust zones, multi-view topical splits (>30 relations), opt-in `mechanism-boundary mode` with `metadata codeRef` source anchors, fast Rust PNG export (`ssot render`), and pure `diagram-only review` |
| **VDM-SL value algebras & module boundary contracts** | Stateless cross-module `theory module`s (`types` + `inv`, pure functions, QuickCheck `law_*` laws) and 1:1 leaf `#contract` `contract module`s (`module state`, `ext rd`/`ext wr` `frame condition`s, implicit `pre`/`post`) with native `intentional underspecification` (`token`, `opaque type`, `is not yet specified`), static illegal-state / split-record / arity gates, QuickCheck PO & `spec.loose` exploration, and sub-millisecond `ssot eval --bind` counterexample testing |
| **Quint concurrency/crash simulation & unmodified VDMJ replay** | `ssot gen` lowers reachable theory types (`on-demand lowering`), explicit VDM functions, and `FnGraph_<fn>` `function interpretation` types into `.gen/contract.qnt`; Quint `behavior module`s model single-hazard interleavings via `orthogonal state decomposition`, `participant_<id>`, `epoch_<id>` crash-restart actors, `val safety`, and `val witness*` `reachability witness`es under `zero dead-action closure`, verified by 4-process deterministic simulation and full ITF trace replay in VDMJ |
| **First-class design-time vagueness & semantic change analysis** | Unsettled design choices live as parallel `@<precisification>` variant files across all carriers, `explain/`, and `diff/`—guarded before materialization against Cartesian-product explosion, distinguished via `ssot eval --prec`, and resolved cleanly when chosen; `ssot changes --base <rev>` classifies VDM deltas into 12 `ChangeKind` refinement categories with downstream impact lists, and `ssot diff --base <rev>` builds tri-state `{removed, added, changed}` visual semantic diffs |
| **11-page conceptually translated workbench & Gherkin projection** | `ssot:presenter` performs one-way conceptual translation from high-dimensional mathematical notation into the audience's native domain language under `explain/[en/]` (versioned by comment-stripped AST/IR SHA-256 and gated by the 5-category `explain.jargon = 0` firewall) to reduce cognitive load, exports Gherkin `.feature` suites (`ssot gherkin`), and powers `ssot serve`: spatial C4 click-to-drill-down, on-canvas flow stepper (`J`/`K`), lenses & legend filters, inspector, synthesized `before → after` operation/calculation example tables with counterexamples, causally-sliced swimlane crash/stale-message replays, `Before / Compare / After` diff mode, mobile Map/Cards view, SVG export, and element-anchored Artideck comments that wake the main session |
| **Reproducible native CLI & multi-harness AI benchmarks** | [`benchmark/program/`](benchmark/program/README.md) benchmarks latency, full-process-tree memory curves, Apple Silicon PMU counters, child-process cleanup, and SHA-256 output consistency on the [`duckdb-10g-trace`](benchmark/program/datasets/duckdb-10g-trace/) stress dataset; [`benchmark/ai/`](benchmark/ai/README.md) evaluates end-to-end reverse-building (D1 toolchain gate + N×N blind cross-judging), standalone `ssot:reviewer`, and standalone `ssot:reader` across 5 CLI harnesses (`dim`, `agy`, `claude-code`, `omp`, `autolith`) on frozen DuckDB + DuckLake and Element IM snapshots |

---

## Installation

```sh
npx github:mouriya-s-lab/SSoT
```

Run the zero-argument command above on macOS arm64 (macOS 11+), Linux x64, or Linux arm64; without Node, run the zero-argument shell installer directly:

```sh
curl -fsSL https://raw.githubusercontent.com/mouriya-s-lab/SSoT/main/install.sh | sh
```

A single run installs all 20 pure-Markdown skills into `~/.agents/skills/` (selecting English [`skills/`](skills/) on non-Chinese locales and Chinese [`skills-zh/`](skills-zh/) on Chinese locales automatically; set `SSOT_LANG=en` or `SSOT_LANG=zh` to override), symlinks them into detected global agent skill directories (clearing any legacy program subdirectories), downloads the prebuilt `ssot` binary (bundling LikeC4, Quint, and node icons) to `~/.local/bin/ssot`, and runs `ssot setup` to install the native VDM checker (`ssot-vdm`, bundling VDMJ and QuickCheck), the native Rust rendering program (`ssot-native`), and the Quint Rust evaluator. Bun, Node, and Java are not required at runtime. Re-run the same zero-argument command or run `ssot setup` to refresh global skills and companion programs. See [`setup.md`](skills/ssot/references/setup.md) for environment requirements (such as `libfontconfig1`, `libfreetype6`, and CJK fonts on Linux) and directory layout.

> **Bilingual support:** SSoT supports both English and Chinese users. **English skills (`skills/`) produce better English specifications and design artifacts, and Chinese skills (`skills-zh/`) produce better Chinese specifications and design artifacts.** Both `install.sh` / `ssot setup` and the default `--lang` of `ssot serve`, `ssot explain`, and `ssot diff` detect your system locale automatically (`zh*` -> Chinese; all other locales -> English). Chinese overlays live under `<design>/explain/` and `<design>/diff/`, while English overlays live under `<design>/explain/en/` and `<design>/diff/en/` with strict per-locale freshness isolation.

The visual workbench of `ssot serve` depends on [Artideck](https://artideck.dev). SSoT does not install Artideck: install it from the Artideck website so that `adeck` is on `PATH`; `ssot setup` and `ssot serve` point there when `adeck` is missing without blocking verification commands. For page comments to wake the main session automatically, also install Artideck's integration for your agent; `ssot serve` registers the active session through `~/.artideck/hook/`.

### Quick Try on Bundled & Archived Designs

Beyond the compact order-processing example (`checkout`), the repository archives complete, machine-checked SSoT designs reverse-built from real-world systems under [`benchmark/`](benchmark/README.md) that you can verify, query, export, and browse right away:

```sh
git clone https://github.com/mouriya-s-lab/SSoT && cd SSoT

# 1. Compact greenfield/iteration example (checkout: 3 C4 levels, deployment, 2 contracts, 1 crash/cancel behavior)
ssot check skills/ssot/references/example/design
ssot serve skills/ssot/references/example/design --lang en

# 2. Archived DuckDB + DuckLake design (dual @snapshot_isolation vs @serializable precisifications + bilingual explain/)
DUCKDB_DESIGN=benchmark/ai/results/archive/2026-12-26/skill-8a681aa-9584dbb5-6759673e/omp-sonnet-5-6-low/main/duckdb/design
ssot check "$DUCKDB_DESIGN"
ssot gherkin "$DUCKDB_DESIGN" --prec snapshot_isolation --module durableCommit
ssot serve "$DUCKDB_DESIGN" --prec snapshot_isolation --lang en

# 3. Evaluate a write-skew transaction history across two DuckDB isolation options in < 1 ms
#    [What]         Tests whether `allowed(...)` accepts a 2-commit history where commit #1 and #2 both started at snapshot 1,
#                   #1 read item x and wrote item y, while #2 read y and wrote x; `--bind` supplies two distinct abstract items `x` and `y`.
#    [Where]        Source: DuckDB MVCC commit validation (`src/transaction/duck_transaction_manager.cpp`, `commit_state.cpp`).
#                   Design file: `theory/commit_admission@{snapshot,serializable}.vdmsl` (`REQ-18`).
#    [Why - Source] DuckDB checks row write-write conflicts without locking read sets on analytical scans (allowing write skew),
#                   while requirements that simply say `"ACID"` leave snapshot isolation vs full serializability undecided.
#    [Why - Formal] Because `Item` has no concrete row/page structure, `--bind` passes two distinct placeholder values, and `--prec`
#                   runs the exact same scenario against both candidate rules so a human can see the difference in one command.
OPUS_DUCKDB=benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design
ssot eval "$OPUS_DUCKDB" commit_admission \
  'allowed({1 |-> mk_Footprint(1, {x}, {y}), 2 |-> mk_Footprint(1, {y}, {x})})' \
  --bind 'x=commit_admission:mk_token("x"):commit_admission:Item' \
  --bind 'y=commit_admission:mk_token("y"):commit_admission:Item' \
  --prec snapshot       # -> "text": "true"  (write skew allowed under snapshot isolation)
ssot eval "$OPUS_DUCKDB" commit_admission \
  'allowed({1 |-> mk_Footprint(1, {x}, {y}), 2 |-> mk_Footprint(1, {y}, {x})})' \
  --bind 'x=commit_admission:mk_token("x"):commit_admission:Item' \
  --bind 'y=commit_admission:mk_token("y"):commit_admission:Item' \
  --prec serializable   # -> "text": "false" (write skew rejected under serializability)
```

---

## Usage & Workflow

SSoT is carried out by an agent that has the skills installed. Ask it to design with `ssot`: the main session reads the core manual ([`ssot/SKILL.md`](skills/ssot/SKILL.md)) and [`orchestration.md`](skills/ssot/references/orchestration.md), inspects `ssot status <design>`, dispatches slice-scoped writing and isolated review, and keeps `ssot serve` running in the background. Every design directory must live inside a git worktree (and must not be git-ignored); otherwise `ssot` refuses to run.

### Five Entry Points

| Situation | Start with | What SSoT Produces |
|---|---|---|
| **Greenfield system** | Describe requirements to the agent (`ssot-requirement` + `ssot-write-level`) | System context (`index`) and container views, verbatim requirements with fragment-level allocations in `requirements.md`, and `theory` / `contract` / `behavior` modules only where locations pass the 3-gate `formalization admission criteria` |
| **Legacy codebase, no SSoT design** | `ssot-migrate` (`ssot:hotspot` → `ssot:reader`) | Rename-aware git churn & fix-commit hotspot trace, `dual-signal triage` filtering ~95% peripheral noise, a clean C4 baseline, global requirements, `candidate legacy invariant`s awaiting human sign-off, and a prioritized backlog of loci to deepen |
| **Existing SSoT design + code/proposal change** | `ssot-iterate` (`ssot:hotspot` → `ssot:reader`) | Vertical lifecycle slicing sorting every delta into C4 structural edits, requirement updates, candidate `falsifiable hazard`s, or implementation details that stay in code |
| **Suspected race, crash, or data-consistency hazard** | `ssot-judge` | Runs the 3-gate `formalization admission criteria` and 5 `abstraction & de-biasing checks`, determines `specification determinacy` (`determined` / `underspecified` / `vague`), picks the cheapest carrier layer (or `@<precisification>` family), and emits an invariant classification sheet |
| **Existing SSoT directory to upgrade** | `ssot-align` | Artifact-only 6-dimension conformance audit (never reading production code or git history), ordered `top-down DAG` slice fix tasks, full `context-isolated review` closure, and user decisions translated into the audience's native domain language |

### Per-Slice Closed Loop

1. **Write & Scope-Guard**: One `ssot-write-*` card edits a single C4 level, deployment view, `theory module`, `contract module`, or `behavior module`, runs `ssot gen` and slice-scoped `ssot check <design> --view <V>`, and verifies zero out-of-scope mutations via `ssot check <design> --view <V> --guard-base <start-rev>`.
2. **Context-Isolated Review**: `ssot:reviewer` audits the slice in a fresh read-only context—pure `diagram-only review` over `ssot render` PNGs for structure/deployment (with `.c4` source, requirements, and diagnostics withheld), or formal source + scoped diagnostics + live `ssot eval` probes for `theory`/`contract`/`behavior`. `blocker` findings return to the owning slice (or escalate upstream); `human-decision` findings come to you with distinguishing traces.
3. **Commit & Outbound Conceptual Translation**: Once review passes and the slice is committed via `git commit`, the main session dispatches `ssot:presenter` (`ssot-present`), which translates high-dimensional formal predicates one-way into the audience's native domain language (`ssot explain write`/`prune`) and optional visual revision comparisons (`ssot diff --base <rev>`) passing `explain.jargon = 0` to reduce cognitive load. The running `ssot serve` workbench hot-reloads automatically.
4. **Element-Anchored Feedback**: You inspect diagrams, concrete operation/calculation examples, and swimlane scenario replays in Artideck and drop comments directly on `#node-*`, `#edge-*`, or rule/step cards. Artideck wakes the main session, which routes fixes, replies via `adeck comment reply`, and leaves thread resolution to your confirmation.

`ssot status <design> [--json]` reports the highest-priority pending `frontier` (`{kind, skill, target, reason}`). `frontier: none` means no derived errors or missing `#contract` files remain—not that every domain requirement or decomposition depth is complete.

By default, C4 models follow domain-architecture mode. For runtimes, compilers, agent harnesses, or type systems, ask explicitly for **`mechanism-boundary mode`** (`C4-8`): `index` scopes strictly to the mechanism boundary, mechanism-critical containers expand to components for `defense-in-depth handoff`, compile-time type/validator gates passing admission may carry `#contract`, and owned elements may attach `metadata codeRef` source paths visible in the workbench inspector.

---

## Real-World Artifacts in Practice (From `benchmark/`)

To see what SSoT produces on real production codebases rather than toy placeholders, examine the committed artifacts under [`benchmark/ai/results/archive/`](benchmark/ai/results/HISTORY.md) and [`benchmark/program/datasets/duckdb-10g-trace/`](benchmark/program/datasets/duckdb-10g-trace/)—reverse-built end-to-end from frozen snapshots of **DuckDB + DuckLake** (`duckdb/duckdb` + `duckdb/ducklake`) and **Element Web + Matrix Synapse** (`element-hq/element-web` + `element-hq/synapse`).

*(Note: Committed formal files on disk stay minimal because human-facing explanations live separately in `explain/`. In this README, every C4, VDM-SL, and Quint excerpt below includes plain-language **`[What] / [Where] / [Why - Source] / [Why - Formal]`** comments—explaining **what** the snippet says, **where** it maps in the real codebase and the design directory, **why the real codebase** works that way, and **why the formal model** is written this way.)*

### 1. Inbound Hotspot Reverse-Tracing & `dual-signal triage` (`ssot hotspots` → `ssot:reader`)

In [`duckdb__agy-gemini-neon-high.md`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/agy-gemini-neon-high/reader/raw/duckdb__agy-gemini-neon-high.md), `ssot:hotspot` scanned **9,748 DuckDB commits (3,286 fix commits)** and **2,348 DuckLake commits (235 fix commits)**. Root-level churn in DuckDB is dominated by auto-generated `enum_util`, CI workflows, PEG parser tables, query optimizer rules, and Parquet/Arrow codecs—all classified and collapsed by `ssot:reader` as `feature-churn false positive`s—while targeted subdirectory scans isolated the true repair cliques:

- **True `churn-hotspot` & `architectural locus` cores**: MVCC transaction lifecycle & undo/checkpoint interleaving (`src/transaction/*`), single-file block management & chained WAL crash replay (`wal_replay.cpp` ↔ `checkpoint_manager.cpp`), multi-version catalog dependency conflicts (`catalog_set.cpp` ↔ `dependency_manager.cpp`), and DuckLake ambiguous post-send commit recovery & post-expiry file deletion races (`ducklake_transaction.cpp` ↔ `ducklake_metadata_manager.cpp`, `ducklake_cleanup_files.cpp`).
- **Anti-`scope inversion` & coarse monolith expansion**: Anchors `DuckDB` as the primary `system` (keeping optional `DuckLake` as an in-process extension rather than inverting scope), expands the monolithic `Database Engine` container into 7 coarse responsibility components without mirroring directories 1:1, and escalates 8 `candidate legacy invariant`s (such as DuckDB's single-writable-attached-database limit and DuckLake's irreversible REST branch-prefix invalidation) for human sign-off rather than silently canonizing them.

### 2. Verbatim Requirements & Fragment-Level `traceability allocation` (`requirements.md`)

In [`dim-opus-5-6-high/.../duckdb/design/requirements.md`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/requirements.md), 29 requirements allocate verbatim excerpts across `structure`, `theory`, `contract`, `behavior`, `code`, and `unformalized`, cross-checked bidirectionally against `-- REQ-<n>` / `// REQ-<n>` declaration anchors (`requirement.allocation`, `requirement.anchor`):

```markdown
- REQ-4 snapshots must not observe commits that are not yet durable, nor a newer catalog version
  - "snapshots must not observe commits that are not yet durable": contract, behavior
  - "nor a newer catalog version": theory
- REQ-14 to replay any concurrent commits that have succeeded and ensure these are not lost
  - all: theory, contract, behavior
- REQ-17 a failure to replay one of them is not a truncated WAL. Ignoring it would silently drop its transaction and every transaction behind it.
  - all: unformalized
- REQ-21 DuckLake stores table metadata in a SQL database rather than in metadata files, which removes the need for a separate catalog server while still providing ACID transactions, snapshots, and time travel.
  - "DuckLake stores table metadata in a SQL database rather than in metadata files, which removes the need for a separate catalog server": structure
  - "while still providing ACID transactions, snapshots, and time travel": contract
```

### 3. Hierarchical C4 Topology & Multi-Zone Deployment Trust (`structure/*.c4`)

In [`duckdb/design/structure/duckdb.c4`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/structure/duckdb.c4), `Database Engine` clusters its 10 components via `metadata group` (`SQL execution`, `Transactional core`, `Durable storage`, `Optional lakehouse`) while attaching `#contract` strictly to the 7 admitted authority leaves (`transactions`, `catalog`, `tables`, `blocks`, `databaseFile`, `wal`, `lakeCatalog`):

```c4
model {
  // [What]         Puts `DuckDB` at the top as the main system and breaks its single `Database Engine` process
  //                into high-level components grouped with `metadata { group '...' }`.
  // [Where]        Source: `repos/duckdb/src/{main,parser,optimizer,execution,transaction,storage}/` + `repos/ducklake/`.
  //                Design file: `structure/duckdb.c4` (`REQ-1`, views `index` -> `duckdbView` -> `engineView`).
  // [Why - Source] DuckDB runs as one embedded C++ library inside the caller's OS process rather than separate services,
  //                with DuckLake loaded as an optional in-process extension.
  // [Why - Formal] Keeping `DuckDB` at the top ensures an optional extension doesn't overshadow the main database; splitting
  //                the engine by responsibility avoids a single opaque box without copying the C++ folder tree 1:1, and
  //                `metadata group` draws shared group frames across views without inventing fake extra containers.
  duckdb = system 'DuckDB' {
    engine = container 'Database Engine' {

      // [What]         Leaves `query` as a plain architecture component, while tagging `transactions` with `#contract`
      //                (which binds it 1:1 to `contract/duckdb.engine.transactions.vdmsl`).
      // [Where]        Source: `src/{parser,optimizer,execution}/` (`query`) vs
      //                `src/transaction/{duck_transaction_manager,commit_state,duck_transaction,undo_buffer}.cpp` (`transactions`).
      //                Design file: `structure/duckdb.c4` <-> `contract/duckdb.engine.transactions.vdmsl` (`REQ-3`, `REQ-4`, `REQ-8`, `REQ-18`).
      // [Why - Source] SQL parsing, query planning, and vectorized operators run per query without cross-transaction state,
      //                whereas the transaction manager coordinates snapshot bounds and commit conflicts across concurrent writers.
      // [Why - Formal] Only modules with real cross-call concurrency or data-safety risks get mathematical rules; leaving SQL
      //                parsing and planning at the diagram level keeps the formal spec small and avoids bloated AST models.
      query = component 'Query Processing' {
        description 'Parses, optimizes, and executes SQL as reads and writes against tables, the catalog, and external data'
        metadata { group 'SQL execution' }
      }
      transactions = component 'Transaction Manager' {
        #contract
        description 'Determines what data each transaction sees, whether it can commit, and when old versions can be reclaimed'
        metadata { group 'Transactional core' }
      }
    }

    // [What]         Separates durable `databaseFile` (with `#contract`) from temporary `tempFiles` (no `#contract`) as
    //                data stores, and connects `query -> transactions` with a static role description.
    // [Where]        Source: `src/storage/{single_file_block_manager,checkpoint_manager}.cpp` (`databaseFile`) and
    //                `src/storage/buffer/` spill files (`tempFiles`). Design file: `structure/duckdb.c4` <-> `contract/duckdb.databaseFile.vdmsl` (`REQ-14`, `REQ-15`).
    // [Why - Source] DuckDB persists checkpoints by atomically switching a single database file header so data survives power loss,
    //                whereas out-of-memory sort/hash spill files are always thrown away on restart.
    // [Why - Formal] `store` marks persistent storage (drawn as a cylinder and never expanded into internal structs); only
    //                `databaseFile` has crash-survival rules (`#contract`), and static arrow labels avoid mixing step-1/step-2
    //                execution order into a static architecture diagram.
    databaseFile = store 'Database File' {
      #contract
      technology 'Single-file database'
      description 'Authoritative store of the database state captured by the latest checkpoint'
    }
    tempFiles = store 'Temporary Files' {
      technology 'Local spill files'
      description 'Intermediate query data spilled beyond memory, discarded after restart'
    }
  }
  duckdb.engine.query -> duckdb.engine.transactions 'Begin and end transactions'
}
```

In [`element-im/design/structure/deployment.c4`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/element-im/design/structure/deployment.c4), deployment topology separates four distinct cryptographic and federation trust domains without smuggling style rules into `.c4`:

```c4
deployment {
  // [What]         Places `elementIM.webApp` and `elementIM.cryptoStore` inside the `userBrowser` host tagged `#e2eTrusted`
  //                using `instanceOf`, without manually redrawing any arrows between hosts.
  // [Where]        Source: Element Web browser app (`repos/element-web/src/`) + local IndexedDB/WebCrypto key store.
  //                Design file: `structure/deployment.c4` (`deployed` view).
  // [Why - Source] In Matrix end-to-end encryption, private device keys, room encryption keys, and decrypted message plaintext
  //                stay strictly inside the user's browser and are never sent in the clear to the homeserver.
  // [Why - Formal] `instanceOf` only declares where each unit runs; the compiler derives cross-host links automatically from
  //                the logical diagram so deployment views can never drift out of sync, and visual styling stays out of `.c4`.
  host userBrowser 'User Browser' {
    #e2eTrusted
    description 'Browser on the user device; message plaintext and device private keys remain here exclusively'
    instanceOf elementIM.webApp
    instanceOf elementIM.cryptoStore
  }

  // [What]         Splits the operator's `homeserverNet` (`#ciphertextOnly`) from external `federation` servers (`#untrusted`).
  // [Where]        Source: Matrix Synapse server/worker processes & PostgreSQL DB (`repos/synapse/synapse/{handlers,replication,storage}/`)
  //                vs remote Matrix servers & key notaries (`synapse/federation/`). Design file: `structure/deployment.c4`.
  // [Why - Source] Even the operator's own Synapse cluster only routes ciphertext and public keys—it must not be trusted with
  //                plaintext or unverified device lists—while remote federated servers are run by outside orgs and can send
  //                forged invites or out-of-order room events (the #1 bug-fix cluster in Synapse's commit history).
  // [Why - Formal] `#ciphertextOnly` records that the homeserver is only semi-trusted, while `#untrusted` automatically draws
  //                a dashed red boundary frame so reviewers can spot trust crossings directly from the rendered diagram.
  host homeserverNet 'Homeserver Network' {
    #ciphertextOnly
    description 'Operator internal network that only handles ciphertext and public keys for message content'
    instanceOf elementIM.synapse
    instanceOf elementIM.workers
    instanceOf elementIM.serverDb
  }
  host federation 'Federated Networks' {
    #untrusted
    description 'Operated by other organizations; all incoming content must be verified'
    instanceOf remoteServers
    instanceOf keyServers
  }
}
```

Running `ssot render` compiles LikeC4 through `ssot-native` (Rust ELK layout + orthogonal router) and emits `<path>\t<view-id>\t<relation-count>` PNGs for `diagram-only review`—where [`r1-structure-monolith-collapse__agy-gemini-neon-high.md`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/agy-gemini-neon-high/reviewer/raw/r1-structure-monolith-collapse__agy-gemini-neon-high.md) demonstrates `ssot:reviewer` catching `scope inversion`, an `unexpanded monolith black-box`, upward relation-lifting leaks, and rendering truncation from the exported PNGs alone.

### 4. Stateless `theory module` & `@<precisification>` Design-Time Fork (`theory/*.vdmsl`)

When `REQ-18` promises `"ACID transaction management with MVCC"` without specifying whether write skew between disjoint writers is permitted, SSoT forbids guessing. [`commit_admission@snapshot.vdmsl`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/theory/commit_admission@snapshot.vdmsl) and [`commit_admission@serializable.vdmsl`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/theory/commit_admission@serializable.vdmsl) share identical `Footprint`/`History` types (`Item = token`) and common QuickCheck laws, diverging solely on the unsettled isolation rule and its branch-specific law:

```vdm
-- [What]         Defines an abstract data item (`Item = token`), a transaction's `Footprint` (`start` snapshot number plus
--                `reads`/`writes` sets), and a commit `History` map where `inv` enforces that every committed transaction's
--                start snapshot is `<=` its own commit position (`dom h` = all map keys; backtick imports another module's type).
-- [Where]        Source: DuckDB MVCC transaction timestamps & undo-buffer tracking (`src/transaction/{duck_transaction,undo_buffer}.cpp`,
--                `src/storage/table/row_version_manager.cpp`). Design file: `theory/commit_admission@{snapshot,serializable}.vdmsl`.
-- [Why - Source] Each DuckDB transaction reads from a fixed start timestamp and tracks touched items; because commit IDs only
--                increase, a committed transaction can never have started after its own commit position.
-- [Why - Formal] Putting shared types and rules in a stateless file lets multiple modules reuse one definition instead of
--                trusting a caller-supplied `isConflict` flag; `Item = token` intentionally leaves row/page layout abstract
--                so the rule stays independent of storage internals, and `inv` keeps auto-generated test inputs causally valid.
types
  Item = token;
  Footprint ::
    start : nat1
    reads : set of Item
    writes : set of Item;
  History = map version_visibility`CommitPos to Footprint
  inv h == forall p in set dom h & h(p).start <= p;

-- [What]         States that for every pair of committed transactions `p` and `q` in `h`, if they overlapped in time
--                (`overlaps(h, p, q)`), their write sets must not intersect (`inter` = set intersection; `{}` = empty set).
-- [Where]        Source: DuckDB row-version write-write conflict check (`src/storage/table/row_version_manager.cpp`,
--                `src/transaction/commit_state.cpp`). Design file: `theory/commit_admission@*.vdmsl` (`REQ-8`).
-- [Why - Source] In DuckDB, concurrent updates or deletes to the same row always conflict no matter which columns they change
--                (`REQ-7`, `REQ-8`), preventing one commit from silently overwriting another.
-- [Why - Formal] Expressing the rule with plain set intersection (`writes inter writes = {}`) locks down the external guarantee
--                without dictating whether the engine detects conflicts via locks, version chains, or optimistic retries.
noLostUpdate(h) ==
  forall p, q in set dom h &
    overlaps(h, p, q) => h(p).writes inter h(q).writes = {};

-- [What]         Splits `allowed(h)` and its companion check (`+> bool` + `post RESULT` asserts the function always returns true)
--                into two parallel files: `@snapshot` forbids only lost updates (`law_disjointWritersAllowed`), whereas
--                `@serializable` also requires an equivalent serial order (`law_crossedReadsRejected` forbids write skew).
-- [Where]        Source: DuckDB MVCC commit validation (`src/transaction/duck_transaction_manager.cpp`) vs prose `REQ-18`
--                (`"ACID transaction management with MVCC"`). Design file: `theory/commit_admission@{snapshot,serializable}.vdmsl`.
-- [Why - Source] DuckDB uses snapshot isolation to keep analytical scans fast without read-set locking (so write skew can commit),
--                but a requirement saying `"ACID"` leaves open whether users expect snapshot isolation or full serializability.
-- [Why - Formal] Instead of silently guessing one answer or leaving it vague in prose, keeping both options as parallel files
--                at this small shared-rule layer lets QuickCheck stress-test both laws and lets `ssot eval` contrast them
--                on the same history in < 1 ms so a human can decide.
-- Variant A: commit_admission@snapshot.vdmsl
allowed(h) == noLostUpdate(h);

law_disjointWritersAllowed : History +> bool
law_disjointWritersAllowed(h) ==
  (forall p, q in set dom h & p <> q => h(p).writes inter h(q).writes = {}) => allowed(h)
post RESULT;

-- Variant B: commit_admission@serializable.vdmsl
allowed(h) == noLostUpdate(h) and hasSerialOrder(h);

law_crossedReadsRejected : History * version_visibility`CommitPos * version_visibility`CommitPos +> bool
law_crossedReadsRejected(h, p, q) ==
  {p, q} subset dom h and overlaps(h, p, q) and
  h(p).reads inter h(q).writes <> {} and h(q).reads inter h(p).writes <> {} => not allowed(h)
post RESULT;
```

Likewise, the archived Element IM designs fork real security and protocol decisions across layers—such as [`RoomStateAlgebra@spec_readmit.vdmsl`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/agy-gemini-neon-high/main/element-im/design/theory/RoomStateAlgebra@spec_readmit.vdmsl) vs [`@sticky_reject.vdmsl`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/agy-gemini-neon-high/main/element-im/design/theory/RoomStateAlgebra@sticky_reject.vdmsl) (Matrix spec vs Synapse sticky-reject state resolution) and [`room_key_sharing@everyDevice.qnt`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/element-im/design/behavior/room_key_sharing@everyDevice.qnt) vs [`@signedOnly.qnt`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/element-im/design/behavior/room_key_sharing@signedOnly.qnt) (contrasting `witnessStrangerReads` vs `witnessStrangerExcluded` when an untrusted homeserver injects an unsigned device).

### 5. Boundary `contract module` with `intentional underspecification` (`contract/*.vdmsl`)

In [`duckdb.engine.transactions.vdmsl`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/contract/duckdb.engine.transactions.vdmsl), the Transaction Manager imports `version_visibility` and `commit_admission`, keeps row keys and conflict mechanics `opaque` (`Item = token`), declares `ext rd`/`ext wr` `frame condition`s, and leaves early conflict refusal nondeterministic (`or` in `post`) so any valid implementation choice is preserved:

```vdm
-- [What]         Defines named status values (`<Refused>`, `<Running> | <Stopped>`) and persistent module state `Ledger`
--                with an invariant (`inv`) enforcing that active snapshots never exceed `durableBefore` and `history` always
--                satisfies `commit_admission`allowed(h)`, starting empty (`{|->}` = empty map).
-- [Where]        Source: `DuckTransactionManager` state in `repos/duckdb/src/transaction/{duck_transaction_manager,wal_write_state}.cpp`.
--                Design file: `contract/duckdb.engine.transactions.vdmsl` (`REQ-3`, `REQ-4`, `REQ-18`).
-- [Why - Source] DuckDB's transaction manager tracks active snapshot bounds, committed history, and the WAL durability watermark
--                (`durableBefore`), stopping new admissions (`<Stopped>`) if an unrecoverable rollback or WAL fault occurs (`REQ-10`).
-- [Why - Formal] Named enum unions avoid magic status numbers and rule out impossible state combos by type; every field here
--                affects observable behavior (no extra internal bookkeeping), and putting `allowed(h)` in `state inv` forces
--                every operation to uphold the active isolation option (`@snapshot` or `@serializable`) automatically.
types
  Refused = <Refused>;
  Availability = <Running> | <Stopped>;

state Ledger of
  availability : Availability
  durableBefore : nat1
  running : map version_visibility`Writer to nat1
  history : commit_admission`History
inv mk_Ledger(-, d, run, h) ==
  (forall w in set dom run & run(w) <= d) and commit_admission`allowed(h)
init s == s = mk_Ledger(<Running>, 1, {|->}, {|->})
end

operations
  -- [What]         `begin(w)` reads `availability` and `durableBefore` (`ext rd`), modifies only `running` (`ext wr`),
  --                requires the engine to be running with no active transaction for `w` (`pre`), and records `w |-> durableBefore`
  --                onto pre-call state `running~` (trailing `~` = value before the call; `munion` = add to map).
  -- [Where]        Source: `DuckTransactionManager::StartTransaction` (`src/transaction/duck_transaction_manager.cpp`).
  --                Design file: `contract/duckdb.engine.transactions.vdmsl` (`REQ-3`, `REQ-4`).
  -- [Why - Source] New DuckDB snapshots stop at the durable WAL watermark so readers never see uncommitted or unfsynced commits (`REQ-4`, `REQ-9`).
  -- [Why - Formal] Writing only `pre`/`post` relations (no loops or assignments) keeps implementation freedom intact, while
  --                `ext rd`/`ext wr` explicitly guarantees `history` and `durableBefore` cannot change (checked automatically on replay).
  -- REQ-3, REQ-4
  begin(w : version_visibility`Writer) r : version_visibility`Reader
  ext rd availability, durableBefore
      wr running
  pre availability = <Running> and w not in set dom running
  post r = mk_version_visibility`Reader(w, durableBefore) and
       running = running~ munion {w |-> durableBefore};

  -- [What]         `admit(...)` removes `w` from `running~` (`<-:` = remove key from map) and via `or` either returns `<Refused>`
  --                leaving `history` unchanged, or assigns a new commit position `r >= durableBefore` and appends its footprint.
  -- [Where]        Source: `DuckTransactionManager::CommitTransaction` (`src/transaction/{duck_transaction_manager,commit_state}.cpp`).
  --                Design file: `contract/duckdb.engine.transactions.vdmsl` (`REQ-8`, `REQ-18`).
  -- [Why - Source] Beyond isolation conflicts, DuckDB commits can abort due to catalog/index contention, commit-time unique-key
  --                checks (`REQ-20`), or storage I/O errors—and any aborted commit must leave prior history untouched.
  -- [Why - Formal] Using `or` intentionally allows early refusal without hard-coding lock or retry logic into the spec; at the
  --                same time, `Ledger`'s `inv` automatically rules out the commit branch whenever adding the footprint would
  --                violate the isolation rule.
  -- REQ-8, REQ-18
  admit(w : version_visibility`Writer, readItems : set of commit_admission`Item,
        writtenItems : set of commit_admission`Item) r : version_visibility`CommitPos | Refused
  ext rd availability, durableBefore
      wr running, history
  pre availability = <Running> and w in set dom running
  post running = {w} <-: running~ and
       ((r = <Refused> and history = history~) or
        (r <> <Refused> and r >= durableBefore and (forall p in set dom history~ & p < r) and
         history = history~ munion {r |-> mk_commit_admission`Footprint(running~(w), readItems, writtenItems)}));
```

During `ssot check`, QuickCheck searches candidate bindings for every `proof obligation` and automatically surfaces intentional multi-outcome freedom as `spec.loose` with concrete `non-uniqueness witness pair`s (for instance, confirming `prepare(t1)` on an empty transaction legally admits either `<Conflict>` or `<Ready>`).

### 6. Concurrent & Crash `behavior module`, `FnGraph_<fn>`, and VDMJ Replay (`behavior/*.qnt`)

In [`checkpoint_recovery.qnt`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/behavior/checkpoint_recovery.qnt), persistent contract states (`File::initial`, `Wal::initial`) compose with volatile process `causal token` sets (`serving`, `toPublish`, `toRetire`, `rootFound`) and a `crash` `environment actor` incrementing `epoch`—verifying that confirmed commits survive crashes before publication, after publication, and even during a previous crash recovery (`witnessLeftoverAfterSecondCrash`), without ever applying a commit twice:

```quint
// [What]         Declares the flow title, the specific crash bug under check, and the two contracts involved (`duckdb_databaseFile`
//                and `duckdb_wal`), then imports their auto-generated state types, pure helpers, and call types from `../.gen/contract`.
// [Where]        Source: Interaction between `CheckpointManager` (`src/storage/checkpoint_manager.cpp`), `SingleFileBlockManager`
//                (`single_file_block_manager.cpp`), and `WriteAheadLog` / `WALReplay` (`wal_replay.cpp`, `storage_manager.cpp`).
//                Design file: `behavior/checkpoint_recovery.qnt` + `.gen/contract.qnt` (`REQ-14`).
// [Why - Source] `checkpoint_manager` <-> `storage_manager` / `wal_replay` is a top DuckDB bug-fix hotspot: commits confirmed
//                while a checkpoint runs span two WAL segments and a root-header switch, where crashes risk lost or duplicate commits.
// [Why - Formal] Each behavior file models one concrete cross-module concurrency/crash bug instead of the whole database, and
//                imports auto-generated types read-only so the Quint model never drifts out of sync with the VDM contracts.
// @title: Checkpoint & Crash Recovery
// @hazard: A commit confirmed while a checkpoint runs is lost or replayed twice after a crash at any point of publishing, retiring or merging the log (REQ-14).
// @contracts: duckdb_databaseFile, duckdb_wal
module checkpoint_recovery {
  import contract.* from "../.gen/contract"
  import log_lineage as Lineage from "../.gen/contract"
  import duckdb_databaseFile as File from "../.gen/contract"
  import duckdb_wal as Wal from "../.gen/contract"

  // [What]         Splits state into three lifetimes: durable disk state (`file`, `log`), external client receipts (`issued`,
  //                `confirmed`), and in-memory progress (`serving`, `toPublish`, `toRetire`, `rootFound`), plus restart counter
  //                `epoch` and `lastCall` (which contract operation this step ran).
  // [Where]        Source: On-disk DB header & `.wal` files (`file`, `log`) vs client acks (`confirmed`) vs in-memory
  //                `StorageManager` / `CheckpointManager` state (`serving`..`rootFound`). Design file: `behavior/checkpoint_recovery.qnt`.
  // [Why - Source] An OS crash or power cut wipes C++ process memory instantly while leaving disk blocks, fsynced WAL segments,
  //                and acknowledgements already returned to callers intact.
  // [Why - Formal] Separating variables by lifetime avoids a huge combined-phase enum; disk state (`file`, `log`) may change
  //                ONLY on steps calling its own contract, and small handoff sets order in-process steps without a giant state machine.
  var file: File::File
  var log: Wal::Log
  var issued: Set[int]
  var confirmed: Set[int]
  var serving: Set[int]
  var toPublish: Set[Set[int]]
  var toRetire: Set[int]
  var rootFound: Set[File::Root]
  var epoch: int
  var lastCall: Call
  …
  // [What]         In Quint, `all { ... }` means every guard and next-state update (`x' = ...`) happens together: `0..survivors`
  //                unfsynced WAL entries reach disk, `epoch` increments, all memory sets clear to `Set()`, and `Wal::crashLog` is called.
  // [Where]        Source: Unclean shutdown / partial OS page-cache flush before `fsync` on DuckDB's `.wal` stream
  //                (`src/storage/write_ahead_log.cpp`, `wal_replay.cpp`). Design file: `checkpoint_recovery.qnt` -> `duckdb.wal.vdmsl`.
  // [Why - Source] Unflushed WAL writes sitting in OS buffers before `fsync` may survive as any leading prefix on crash,
  //                while already-fsynced WAL segments (`kept`) and published root headers survive intact (`REQ-5`, `REQ-6`).
  // [Why - Formal] Modeling crashes as an explicit fault action lets the simulator inject crashes at any interleaving point,
  //                while delegating WAL crash survival to `Wal::crashLog` so VDMJ later replays and checks every call against `duckdb.wal.vdmsl`.
  action crash(survivors: int): bool = all {
    survivors <= log.unforced.length(),
    epoch' = epoch + 1,
    rootFound' = Set(), serving' = Set(), toPublish' = Set(), toRetire' = Set(),
    confirmed' = confirmed, issued' = issued,
    commit(duckdb_wal(Wal::crashLog), survivors),
  }

  // [What]         Groups every action into four swimlane roles (`committer`, `checkpointer`, `recovery`, `crashEnv`) and
  //                attaches `epoch` to the three in-process roles (the external crash fault itself doesn't reboot).
  // [Where]        Source: Writer threads, checkpointer, startup WAL recovery, and OS crash boundary in `src/storage/`.
  //                Design file: `behavior/checkpoint_recovery.qnt`.
  // [Why - Source] Commits, checkpointing, and startup recovery all live inside one engine process and crash/restart together.
  // [Why - Formal] Role grouping lets the checker ensure every action actually fires during simulation (catching unreachable
  //                dead branches), and `epoch` tells `ssot serve` where to draw crash-restart bands (`Run #0 -> Run #1`) automatically.
  pure val participant_committer = Set("writeCommit", "confirmCommits")
  pure val participant_checkpointer = Set("startCheckpoint", "publishCheckpoint", "finishCheckpoint")
  pure val participant_recovery = Set("inspectRoot", "recoverPublished", "recoverUnpublished", "removeLeftover", "serveAgain")
  val epoch_committer = epoch
  val epoch_checkpointer = epoch
  val epoch_recovery = epoch
  pure val participant_crashEnv = Set("crash")

  // [What]         `safety` asserts at every step that disk files can reopen, zero `confirmed` commits are lost, and no commit
  //                is both in the checkpoint root and replayed (`intersect == Set()`); `witnessLeftoverAfterSecondCrash` targets
  //                a second crash (`epoch > 1`) striking mid-recovery before leftover log cleanup finishes.
  // [Where]        Source: Two-segment WAL merge & leftover cleanup in `src/storage/{wal_replay,storage_manager}.cpp`.
  //                Design file: `behavior/checkpoint_recovery.qnt` (`REQ-14`).
  // [Why - Source] If DuckDB crashes again while recovering an interrupted checkpoint—after merging WAL segments but before
  //                clearing the old second WAL—a third restart must still reopen cleanly without applying merged commits twice.
  // [Why - Formal] Pairing an always-true `safety` check with a required `witness*` target proves the simulator actually
  //                reaches and survives the double-crash scenario, rather than passing trivially because crashes never happened.
  val alwaysReopenable = Lineage::replayPlan(file.generation, log.kept) != Lineage::ReplayPlan_Refuse
  val replayed = if (alwaysReopenable) elems(Lineage::replayRun(file.generation, log.kept)) else Set()
  val safety =
    alwaysReopenable and
    confirmed.subseteq(file.contents.union(replayed)) and
    file.contents.intersect(replayed) == Set()

  val witnessLeftoverAfterSecondCrash = epoch > 1 and serving == Set() and
    not(log.kept.announced) and log.kept.second != List() and lastCall == duckdb_wal(Wal::crashLog)
}
```

Where a VDM decision function is `implementation-defined` (allowing cautious vs permissive implementations fixed at build time), [`duckdb-10g-trace/behavior/lake_commit.qnt`](benchmark/program/datasets/duckdb-10g-trace/behavior/lake_commit.qnt) binds a generated `FnGraph_<fn>` `finite function graph` variable in `init`, holds it constant across the trace, and has VDMJ verify every `(args, result)` pair against VDM `pre`/`post` during replay (`replay.fn-graph`):

```quint
// [What]         Picks a `cautious` boolean once at startup (`init`), builds a lookup table `decideGraph` mapping every
//                `(myChanges, theirChanges)` pair to `Abort` or `Proceed`, and keeps that table fixed for the entire run.
// [Where]        Source: DuckLake optimistic catalog commit conflict check (`repos/ducklake/src/storage/ducklake_transaction.cpp`
//                <-> `ducklake_metadata_manager.cpp`). Design file: `duckdb-10g-trace/behavior/lake_commit.qnt` <-> `duckdb.engine.lakeCommit.vdmsl`.
// [Why - Source] Concurrent DuckLake writers must abort on true conflicts (e.g. two tables renamed to the same name or deleting
//                from a compacted file) and can safely retry orthogonal inserts, while gray-zone overlaps follow one fixed policy
//                compiled into the engine (it doesn't flip a coin differently on identical inputs mid-run).
// [Why - Formal] Because the VDM contract intentionally leaves gray-zone decisions open to the implementer, fixing the lookup
//                table in `init` lets simulation test both strict and lenient implementations, while replay checks every
//                `(input, decision)` cell in the table against the VDM `decide` contract.
var decideGraph: Commit::FnGraph_decide

action init = all {
  …
  nondet cautious = Set(true, false).oneOf()
  decideGraph' = tuples(INTENTS.map(i => changesOf(i)), ALL_CHANGES.powerset()).mapBy(k =>
    if (Changes::conflicts(k._1, k._2)) Commit::Decision_Abort
    else if (Changes::safeToRetry(k._1, k._2)) Commit::Decision_Proceed
    else if (cautious) Commit::Decision_Abort
    else Commit::Decision_Proceed),
}
```

### 7. Conceptually Translated Overlays for Cognitive Load Reduction & Gherkin Scenarios (`explain/` + `ssot gherkin`)

The `explain/` layer serves professional architects, engineers, and domain owners through **conceptual translation**: `ssot:presenter` translates high-dimensional abstract mathematical predicates (quantifiers, set intersections, frame conditions, epoch transitions) one-way into the **audience's native domain language** (`explain/en/` for English, `explain/` for Chinese) to achieve **cognitive load reduction** without losing boundary precision. In [`omp-sonnet-5-6-low/.../duckdb/design/explain/en/behavior/durableCommit.json`](benchmark/ai/results/archive/2026-12-26/skill-8a681aa-9584dbb5-6759673e/omp-sonnet-5-6-low/main/duckdb/design/explain/en/behavior/durableCommit.json), every formal declaration is hashed by its comment-stripped AST/IR (`"version": "sha256:..."`), verified with `explain.jargon = 0`, and projected into clean Gherkin `.feature` specifications via `ssot gherkin`:

```gherkin
@durableCommit
Feature: Durable commit, checkpoint and crash recovery

  Rule: Crashes and recovery

    @key-scenario
    Scenario: A reported commit survives a crash
      Given a commit that was reported successful
      When the process crashes and restarts
      Then the commit is still visible

    @key-scenario
    Scenario: An unsynced commit may be lost
      Given a commit written to the log but not synced
      When the process crashes and restarts
      Then the commit may be gone
      And nobody had been able to see it

  Rule: Business red lines

    @data-consistency
    Scenario: No reported or visible commit is ever lost
      Given any order of commits, syncs, checkpoints and crashes
      When the system is running
      Then every reported or visible commit is durable and visible
```

---

## Interactive Human Workbench (`ssot serve`)

`ssot serve <design> [--lang en|zh] [--prec <name>]` compiles the design into a self-contained interactive workspace hosted inside Artideck (`<repo>/.artideck/html/ssot-<slug>[--<prec>][--en]`). Default surfaces preserve full domain and boundary rigor while reducing cognitive load by **conceptually translating** high-dimensional mathematical notation into the audience's native domain language with **zero leaked formal jargon**: carrier names, PO enum codes, and raw VDM/Quint formulas stay off primary views so architects, engineers, and product stakeholders focus directly on boundaries, domain rules, concrete examples, and failure replays, while engineers can unfold raw formal definitions and check counts in one click.

### Eleven Page Types Across Four Navigation Sections

Each navigation section appears automatically when the design contains matching compiled artifacts:

| Navigation Section (EN / ZH) | Route ID (`#/<route>`) | Page Title (EN / ZH) | What Readers See & Interact With |
|---|---|---|---|
| **Architecture** (`系统架构`) | `<view.id>` (`index`, `<el>View`, …) | `<View title>` | Hierarchical C4 spatial map (`actor`, `system`, `container`, Data Store cylinder `store`, `component`), `metadata group` frames, technology icons, and verification badges; click any element to drill into its child view(s) or jump directly to its business rules |
| **Deployment** (`部署拓扑`) | `<deploymentView.id>` | `<Deployment title>` | Runtime hosts, trust-boundary frames (`#untrusted` dashed red-tinted zones and custom domain tags), deployed container/store/external instances, and inferred cross-host links |
| **Business rules** (`业务规则`) | `layers` | `Rule dependency map` / `规则依赖全景` | Top-down knowledge dependency map across `business → architecture → store → theory` tiers showing which modules reference which shared rules or data types |
| **Business rules** (`业务规则`) | `contract:<M>` | `Business rules · <Title>` | Stored module data, data consistency rules, read/write access matrix, each business operation's call prerequisites and guaranteed outcomes, authored/derived Gherkin scenarios, and automated check badges |
| **Business rules** (`业务规则`) | `examples:<M>` (contract) | `Operation examples · <Title>` | Concrete minimal-state `before → after` tables grouped by outcome shape (marking newly generated values and multi-outcome choices) plus minimal rejected counterexamples for every prerequisite, outcome promise, and consistency rule |
| **Business rules** (`业务规则`) | `theory:<M>` | `Shared rules · <Title>` | Stateless cross-module value rules, fixed enumerations, calculation rules, always-true algebraic rules (`law_*`), Gherkin scenarios, and check status |
| **Business rules** (`业务规则`) | `examples:<M>` (theory) | `Calculation examples · <Title>` | Concrete minimal-input evaluations showing computed outputs (or all allowed outcomes for underspecified rules) alongside minimal rejected counterexamples |
| **Collaboration flows** (`协作流程`) | `wirings` | `Collaboration flows` / `多方协作流程` | Overview cards of all multi-party collaboration flows, participating modules, business red-line status, and scenario reproduction counts |
| **Collaboration flows** (`协作流程`) | `wiring:<M>` | `Collaboration flow · <Title>` | Participant lanes, step-by-step action tracks, crash/fault actions, business red-line rules (`safety`), key business scenario pills (`witness*`), and Gherkin scenarios |
| **Collaboration flows** (`协作流程`) | `trace:<M>:violation` | `Red-line violation replay · <Title>` | Step-by-step swimlane replay of the shortest trace violating a business red-line rule, highlighting the triggered conflict and mutated state cells |
| **Collaboration flows** (`协作流程`) | `trace:<M>:<target>` | `Scenario replay · <Target>` | Causally-sliced swimlane replay of the shortest trace reaching a key business scenario, ending with an explicit stakeholder sign-off question (*"Is this a path you expect to happen? Is what the system does from here what you want?"*) |

### Workbench Inspection, Replay, Diff & Collaboration Features

- **On-canvas flow stepper (`Flows` + `J` / `K`)**: Select any collaboration flow or reproduced witness/violation trace right on a C4 spatial diagram to step forward and backward (`J` / `K`), highlighting active participants, calls, and step descriptions in situ or expanding straight into the full-screen swimlane sheet.
- **Lenses, legend & edge-label controls**: Filter and highlight spatial nodes by verification posture, `metadata group`, built-in C4 tags (`Has rules`, `Business domain`, `Untrusted zone`, `Ours · runs inside an external system`), or element kind; toggle edge pills across `auto`, `all`, and `hover only`.
- **Multi-view & off-diagram navigation**: Elements decomposed across multiple topical views expose direct view switchers; clicking an external/off-diagram reference opens its home view and selects the element automatically.
- **Element & relationship inspector + dual tree & instant search (`/`)**: Switch the sidebar (`B`) between the **Views** hierarchy and the **Model** index (Architecture, Module business rules, Shared business rules, Collaboration flows), press `/` to search across all views, components, rules, and flows, and inspect any element's responsibilities, `metadata codeRef` source paths, incoming/outgoing & nested relations, linked `REQ-<n>` IDs, business rules, flows, and diagnostics.
- **Causally-sliced swimlanes, crash bands & stale-message markers**: Replay sheets compute a backward causal slice from the final call and mutated state—collapsing unrelated intermediate steps into compact folded rows—while rendering cross-lane `epoch_<id>` crash-restart bands (explicitly listing which state sets were cleared, reset, rewritten, or preserved across `Run #0 → Run #1`) and flagging in-flight messages from exited runs in red.
- **Tri-state visual semantic diff (`Before / Compare / After`)**: Once `ssot:presenter` runs `ssot diff <design> --base <rev>`, a top-right toggle switches between **Before** (magenta), **Compare** (joint spatial layout and unit-level rule/flow/replay comparison), and **After** (cyan). Deleted diagrams remain inspectable in their `Before` state, and any subsequent edit automatically marks the diff stale.
- **Truthful four-tone verification posture & folded formal drawer**: Green is strictly reserved for proved (`PROVABLE`), sampled-pass (`MAYBE`), or simulated-pass checks (never awarded to `0 PO` modules without simulation); Amber marks partial/budget-capped searches (`Over limit`, no conflict found); Red marks concrete counterexamples or red-line violations; Neutral Gray marks `0 PO` / unsimulated items. Raw VDM-SL/Quint formulas and PO numbers stay tucked in the bottom `"View formal source and check details"` drawer alongside the top-bar **Diagnostics & Explanation sync** drawer.
- **Element-anchored Artideck comments, responsive cards & export**: Pin comments to `#node-<id>`, `#edge-<src>--<dst>[--n]`, or HTML rule/step cards to wake the main session directly; switch between **Map** and touch-friendly **Cards** views on narrow/mobile viewports (with light/dark mode and keyboard shortcuts `?`); export spatial views as vector **SVG** from the toolbar or static **PNG** via `ssot render`.

---

## Verification, Codegen, Evolution & CLI Toolchain

### Four-Stage `ssot check` Pipeline

`ssot check <design>` executes four stages in order:

1. **Multi-carrier compilation & static rules**: Validates `requirements.md` syntax and bidirectional `REQ-<n>` allocations (`requirement.*`); checks `@<precisification>` naming, coverage, duplicates, and Cartesian-product explosion before materialization (`precisification.*`); compiles LikeC4 structure and enforces the 5 C4 kinds, `#external`/`#owned` host expansion bounds, view coverage, `<= 30` relations per diagram except user-waived views (`struct.view-size`), `codeRef` scope, and VDM/Quint vocabulary isolation (`struct.*`); compiles VDM `theory` and `contract` modules enforcing purity, acyclicity, `foundation-to-domain acyclic dependency`, non-imperative bodies, `arity <= 4`, indirect implicit-function predicates, and illegal-state / split-record type checks (`theory.module`, `contract.*`, `vdm.import-cycle`, `spec.*`); verifies `.gen/` freshness (`gen.stale`); and typechecks Quint behaviors enforcing single-call `stuttering invariance`, initialization, action-to-participant mapping, participant-to-C4 anchors, no `assume`, and port-boundary state reads (`behavior.*`).
2. **Model-gated single-module QuickCheck exploration**: Any VDM module with a model error (and modules importing it) is isolated with `po.blocked` (`warning`). Clean modules run native VDMJ + QuickCheck with premise-reaching candidate generation across every `proof obligation (PO)`—raising `po.failed` (`error`) on concrete counterexamples and reporting `po.inconclusive` (`exhausted`, `partial`, `vacuous`, or `notRun`) with exact candidate/tested/premise-matched counts—while detecting multi-outcome definitions (`spec.loose` with `non-uniqueness witness pair`s) and review hints (`hint.*`).
3. **Sharded deterministic Quint simulation & `zero dead-action closure`**: Runs only when zero errors exist upstream. By default each `behavior module` runs 100 traces of up to 30 steps sharded deterministically across 4 Quint Rust evaluator processes from a fixed 64-bit `--seed` (checking `val safety` at every step), plus a directed search of `10 × samples` (1,000 traces by default, up to `maxSteps_<witness>`) for each `val witness*` `reachability witness`. Full checks require every named action in `step` to fire at least once (`behavior.dead-action`).
4. **Unmodified VDMJ ITF trace replay**: Replays every `Call` and `FnGraph_<fn>` table from simulated and witness ITF traces directly inside VDMJ against the unmodified VDM `theory` + `contract` specifications—checking `initial` state, `pre`, `post`, `inv`, `ext rd`/`ext wr` `frame condition`s, and function-graph entries (`replay.*`), and reporting per-operation replay counts and `result variant` coverage (`replay.outcome`).

The verdict is `PASS` (exit `0`), `FAIL` (exit `1`), or `INCOMPLETE` (exit `3`, `resource.deadline` when `--deadline` expires with `0` errors). Passing `--view <V>` scopes exploration, simulation, and replay to logical view `V`'s slice closure, and `--guard-base <rev>` lists out-of-view edits since `<rev>` (comparing LikeC4 model objects structurally rather than raw text). When `@<precisification>` files exist and `--prec` is omitted, `ssot check` and `ssot status` run every branch and merge identical diagnostics with `[all precisifications]` or `[precisifications: ...]`.

### CLI Commands

Run `ssot --help` and `ssot <command> --help` for full usage, options, argument validation, exit codes, and signal semantics:

| Command | Purpose |
|---|---|
| `ssot setup` | Syncs all 20 global skills (auto-detecting `skills/` vs `skills-zh/`), downloads matching `ssot-vdm`, `ssot-native`, and Quint Rust evaluator binaries, and verifies `PATH` precedence |
| `ssot gen` | Regenerates `.gen/structure[@<prec>].json` and `.gen/contract[@<prec>].qnt` (`on-demand lowering` of reachable theory types, `opaque type` lowering, explicit VDM function lowering, `FnGraph_<fn>` generation, and stale artifact pruning) |
| `ssot check` | Runs the 4-stage verification pipeline across the whole design or `--view <V>` slice closure (with `--guard-base <rev>`, `--samples`, `--steps`, `--seed`, `--deadline`, and `--prec <name>`) |
| `ssot render` | Compiles `structure/*.c4` only via `ssot-native` and streams `<path>\t<view-id>\t<relation-count>` PNGs for all C4 logical and deployment views |
| `ssot serve` | Main-session exclusive: renders the 11-page interactive Artideck workbench, registers comment wake-up hooks, and hot-reloads on file edits (`--lang en\|zh`, `--prec <name>`) |
| `ssot gherkin` | Derives or exports Gherkin `.feature` specifications one-way from compiled theory, contract, and behavior modules plus version-anchored `explain/` overlays |
| `ssot explain` | Checks, writes, or prunes `<design>/explain/[en/]` conceptual-translation overlays (translating formal notation into the audience's native domain language for cognitive load reduction) with comment-stripped AST/IR SHA-256 freshness tracking and 5-category `explain.jargon` enforcement (`check` is open to the main session; `write` and `prune` are `ssot:presenter` only) |
| `ssot diff` | `ssot:presenter` only: probes (`--base <rev> --plan --json`), writes, or clears (`--clear`) unit-fingerprinted `{removed, added, changed}` visual semantic diff snapshots under `<design>/diff/[en/]` |
| `ssot eval` | Evaluates VDM-SL expressions directly against unmodified theory or contract specs (`pre_*`, `post_*`, `inv_*`, `law_*`, explicit functions) with repeatable `--bind` for cross-module opaque tokens; always outputs JSON |
| `ssot status` | Runs full verification and emits the highest-priority workflow `frontier` (`{kind, skill, target, reason}`, supporting `--json` and multi-`precisification` merging) |
| `ssot changes` | Compares `--base <rev>` against the working tree via VDMJ QuickCheck (`pre_old => pre_new`, `pre_old /\ post_new => post_old`, `inv_new => inv_old`), classifying every delta into 12 `ChangeKind` values and listing affected downstream VDM and Quint modules |
| `ssot hotspots` | Analyzes git history (including merge renames and partial clones) to rank high-churn files, modules, co-change pairs, weighted fix commits, and `gh`-fetched GitHub issues/PRs as JSON |

### 76 Diagnostics

`ssot check` emits three severities routed deterministically to owning skills (full ownership table in [`cli-reference.md`](skills/ssot/references/cli-reference.md)):

- **`error`** (blocking, exit `1`): `compile.{c4,vdm,quint}`, `requirement.{format,allocation,anchor}`, `precisification.{name,cartesian-product}`, `struct.{kinds,nesting,external,group,code-ref,layering,views,view-size,ids,vocab-leak}`, `theory.module`, `contract.{module,layering,body}`, `vdm.import-cycle`, `po.failed`, `gen.{unmappable,names,stale}`, `spec.{implicit,arity,illegal-states,concept-relation}`, `behavior.{names,spec,witness,call,assume,run,participant,anchor,dead-action,concept-mix,init}`, and `replay.{pre,post,inv,eval,incomplete,fn-graph,frame,initial}`.
- **`warning`** (non-failing, except `resource.deadline` which exits `3`): `po.blocked` (module skipped due to an upstream VDM model error), `spec.split-record` (parallel maps sharing identical keys), `spec.illegal-states` (when illegal field combinations do not outnumber legal ones), `po.inconclusive` (when search was partial or not run and union `variant`s remain uncovered), `behavior.nonlocal-read` (`participant` reading the state of a contract it never calls), and `precisification.{duplicate-variant,partial-coverage,cartesian-product}`.
- **`info`** (triaged item-by-item in `context-isolated review`): `hint.{requirement-unallocated,requirement-unformalized,export,single-business,struct-unread,string,sampled,state-unused,no-ext,unstated-relation,unjudged-inv,concept-homonym,concept-relation,concept-flow,participant-anchor}`, `gen.function`, `replay.outcome`, remaining `po.inconclusive` (`epistemic unknown`), and `spec.loose` / `spec.loose-incomplete` (`semantic underspecification`).

### Skill Tree & 4 Isolated Subagents

| Layer | Skill / Agent | Role |
|---|---|---|
| Core | [`ssot`](skills/ssot/SKILL.md) | Core charter: `specification determinacy`, `top-down DAG`, bidirectional isolation, `selective formalization`, slice SOP, and diagnostic triage; the main session also reads [`orchestration.md`](skills/ssot/references/orchestration.md) |
| Judgment & Intake | [`ssot-judge`](skills/ssot-judge/SKILL.md), [`ssot-requirement`](skills/ssot-requirement/SKILL.md), [`ssot-iterate`](skills/ssot-iterate/SKILL.md), [`ssot-migrate`](skills/ssot-migrate/SKILL.md), [`ssot-align`](skills/ssot-align/SKILL.md) | `formalization admission criteria`, `abstraction & de-biasing checks`, `traceability allocation`, `dual-signal triage` for iteration/migration, and 6-dimension alignment audit |
| Carriers | [`ssot-c4`](skills/ssot-c4/SKILL.md), [`ssot-vdm`](skills/ssot-vdm/SKILL.md), [`ssot-quint`](skills/ssot-quint/SKILL.md) | Syntax, idioms, `on-demand lowering`, and diagnostic judgment for LikeC4, VDM-SL, and Quint |
| Write | [`ssot-write-level`](skills/ssot-write-level/SKILL.md), [`ssot-write-deploy`](skills/ssot-write-deploy/SKILL.md), [`ssot-write-theory`](skills/ssot-write-theory/SKILL.md), [`ssot-write-contract`](skills/ssot-write-contract/SKILL.md), [`ssot-write-behavior`](skills/ssot-write-behavior/SKILL.md) | Authors a single C4 level, deployment view, `theory module`, `contract module`, or `behavior module` slice with `--guard-base` scope verification |
| Verify | [`ssot-verify-structure`](skills/ssot-verify-structure/SKILL.md), [`ssot-verify-theory`](skills/ssot-verify-theory/SKILL.md), [`ssot-verify-contract`](skills/ssot-verify-contract/SKILL.md), [`ssot-verify-behavior`](skills/ssot-verify-behavior/SKILL.md) | Executed by [`ssot:reviewer`](skills/ssot/agents/ssot-reviewer.md) for `context-isolated review` (`diagram-only review` for C4; formal source + `ssot eval` for VDM/Quint) with `minimal-admission` and 4-level `verdict`s |
| Outbound Presentation | [`ssot-present`](skills/ssot-present/SKILL.md) + [`ssot:presenter`](skills/ssot/agents/ssot-presenter.md) | Outbound isolated subagent: read-only on formal carriers, performs one-way conceptual translation into the audience's native domain language (`explain/**` and `diff/**`) via `ssot explain`/`ssot diff`/`ssot gherkin` with `explain.jargon = 0` for cognitive load reduction |
| Subagent Construction | [`ssot-agents`](skills/ssot-agents/SKILL.md) + [role templates](skills/ssot/agents/) | Ships no preset agents: the main session builds each isolated `ssot:*` role on the spot from its template, fitted to your harness, your customizations, and the model you choose |
| Inbound Scouting | [`ssot:hotspot`](skills/ssot/agents/ssot-hotspot.md), [`ssot:reader`](skills/ssot/agents/ssot-reader.md) | Inbound isolated subagents: reverse-trace git churn hotspots and strip implementation details from legacy code and docs |

---

## Benchmarks (`benchmark/`)

[`benchmark/`](benchmark/README.md) contains two self-tested benchmark suites—one measuring the compiled `ssot` program itself and one measuring LLMs, agent harnesses, and skill revisions on real-world repositories:

| Suite | Target & Workloads | What It Measures & Archives |
|---|---|---|
| [`benchmark/program/`](benchmark/program/README.md) | `ssot` CLI across prebuilt `tsn` native binaries, Bun source execution, Bun 1.5 AOT (`--compile --aot`), and historical releases on [`duckdb-10g-trace`](benchmark/program/datasets/duckdb-10g-trace/) (384-line `decideGraph` `FnGraph`, 3 behaviors, 5 contracts, 1 theory, 2 `precisification`s) and `base` | Alternating-order wall latency across `help`, `gen`, `check`, `render`, `status`, and `gherkin`; main-process and full-process-tree memory curves (`avgMB`, `peakMB`, post-peak `releaseRateMBs`, `quint_evaluator` / `ssot-vdm` / `ssot-native` children); Apple Silicon PMU counters (`instructionsRetired`, `cyclesElapsed`, `IPC`) and `--profile` CPU symbol sampling; zero-leaked-child-process gates; and SHA-256 `.gen/*` / PNG consistency |
| [`benchmark/ai/`](benchmark/ai/README.md) ([`RUBRIC.md`](benchmark/ai/RUBRIC.md), [`HISTORY.md`](benchmark/ai/results/HISTORY.md)) | Candidate LLMs across 5 built-in CLI harness adapters (`dim`, `agy`, `claude-code`, `omp`, `autolith`) with strict end-to-end same-model wire pinning on frozen snapshots of **DuckDB + DuckLake** and **Element Web + Matrix Synapse** plus frozen review fixtures | **Track 1 — Main Reverse-Build (100 pts)**: 25-pt deterministic `ssot` toolchain gate (D1: `gen`, `check`, `status`, `render`, `explain.jargon = 0`, `gherkin`, git commits) + 75-pt anonymized N×N all-pairs blind cross-judging (D2–D6, reporting `Peer-Only Score`, `Self-Preference Delta`, and `Inter-Judge Spread`). **Track 2 — Standalone `ssot:reviewer` (100 pts)**: defect recall, `anti-overmodeling` false-positive restraint, `verdict`/ownership accuracy, and `diagram-only` isolation. **Track 3 — Standalone `ssot:reader` (100 pts)**: locus/hazard recall, ~95% noise elimination, inbound firewall purity, and `candidate legacy invariant` discovery. Commits full plain-text `design/` snapshots, compressed session logs (`.tar.zst`), and longitudinal `compare` ledgers indexed by `date × skill version × model` |

---

## Architectural Rationale & Progressive Formalization

Software engineering design routinely fails at two opposite extremes. At one end lies natural-language design prose: architectural topology, database columns, local retry policies, and interface promises coexist in the same document, unchecked by any compiler and porous to implementation detail, decaying into stale commentary the moment code evolves. At the other end lies upfront full-system formal modeling: specifying global behavior in a state-machine language and proving safety properties before writing code, which contradicts a basic engineering reality—formal verification presupposes a stable target, whereas during domain exploration and early design the model itself is the least stable hypothesis in the system.

Before a system settles into stable boundaries and exposes genuine complexity hotspots, domain partitions shift. Forcing the entire system into a state-transition model at that stage builds formal deductions on fragile guesses; a single revision to domain understanding invalidates both the state space and its proofs. Conversely, abandoning formal constraints for natural language because early understanding is unstable strips system boundaries of any machine-checkable criterion.

Resolving this dilemma requires recognizing that **different layers of knowledge in a software system decay at different half-lives**, and separating modeling and verification across three carriers ordered by when that knowledge stabilizes:

1. **Macro topology and authority ownership stabilize first**—which runtime units compose the system, which unit is the single `source-of-truth store` for a class of facts, and where trust boundaries fall. These partitions host all formal contracts, stop strictly at the `container` or `component` level (never drilling down to code), and depend on `architectural role classification` judged through hierarchical `information hiding` and visual density (**LikeC4**).
2. **Single-boundary `safety constraint`s stabilize second**—which exported operations and functions a `contract module` exposes, and which data `invariant`s and `pre`/`post` relations it refuses to violate. This layer replaces traditional module design documents, provided the specification language natively supports `intentional underspecification` alongside first-order logic predicates so unsettled internal structures and replaceable mechanisms remain `opaque` (**VDM-SL**).
3. **Cross-boundary serial and parallel composition stabilizes last**—races, out-of-order asynchronous messages, and crash recovery occur almost entirely at the seams between modules. Only after individual `contract module` invariants stand firm does SSoT connect modules with genuine interleaving risk in a `behavior module`, using bounded simulation and cross-layer trace replay to verify that boundary contracts hold under concurrent composition (**Quint**).

```text
LikeC4 (structure/*.c4) ──gen──▶ .gen/structure*.json (element tree, views, #contract leaves & module names)
                                      │ 1:1 #contract leaf ↔ contract/<fqn>.vdmsl
VDM theory (theory/<M>.vdmsl, pure types/inv/values/functions/law_*, zero state/operations, unbound to C4)
  │ import (acyclic: theory imports theory only; contracts obey foundation-to-domain acyclic dependency)
  ▼
VDM contract (contract/<fqn>.vdmsl) ──gen──▶ .gen/contract*.qnt (state/Call, on-demand lowered theory types, FnGraph_<fn>, lowered explicit functions; read-only)
                                      │ import
Quint behavior (behavior/*.qnt) ──replay──▶ Every Call and FnGraph_<fn> in ITF traces evaluated in VDMJ against unmodified VDM (pre / post / inv, frame conditions, function values)
```

SSoT organizes these three carriers into a `top-down DAG` generation and verification chain under **`selective formalization`**. Every location defaults to a single element or arrow on the C4 diagram. A location formalizes one layer deeper only when it passes the 3-gate `formalization admission criteria`: a concrete `falsifiable hazard` exists (from requirements or `ssot:hotspot` reverse-tracing), structural boundaries and ordinary compilation cannot localize it, and formalizing it will expose an invalid value, faulty module, or interleaving defect. Precision converges to the minimum distinctions needed to block that hazard while leaving unrelated details under `intentional underspecification`.

Design-time tooling classifies every question asked of the design by its **`specification determinacy`** (3 categories, 4 states), each with its own notation and resolution owner:

| `specification determinacy` | Meaning | Written as | Who resolves it |
|---|---|---|---|
| `determined` | Single interpretation, unique allowed value | Explicit function bodies, `struct` definitions, unique post-state `post` | Already resolved at design time |
| `underspecified` (`implementation-defined`) | Single interpretation, multiple allowed values; each implementation fixes one at build time | Implicit functions (`pre`/`post` only), `token` / `opaque type`s, `FnGraph_<fn>` | Implementer at build time |
| `underspecified` (`nondeterministic`) | Single interpretation, multiple allowed values; each call may differ | Implicit operations with `or` `post`; per-step `nondet` in behavior | Never; callers must hold for every value |
| `vague` | Designer has not yet chosen among candidate `precisification`s | `precisification family` (`supervaluation`): `@<precisification>` variant files; unwritten excerpts marked `unformalized` | User at design time via `resolve` |

`vagueness` is never collapsed into `underspecification` (turning a human decision into an implementer choice) nor prematurely guessed as `determined`. The checker evaluates and verifies `determined` definitions; searches a finite set of candidate inputs for counterexamples and multiple outcomes in `underspecified` ones, reporting how much was tried and never treating the absence of a counterexample as a proof; and materializes each `precisification` independently for `vague` designs. After a design changes, `ssot changes --base <rev>` classifies every delta into 12 orthogonal `ChangeKind` values (`refinement`, `weakening`, `equivalent`, `sampled-equivalent`, `incomparable`, `breaking`, `inconclusive`, `precisification-resolved`, `precisification-added`, `concept-relation`, `added`, `removed`) and lists affected downstream modules.

---

## 1. The Structure Layer (LikeC4): Why Architecture Diagrams Cannot Be Reviewed Like Code

Formal contracts cannot exist without a host. Before writing a precondition or invariant, a design must establish which architectural unit owns the contract. Deciding at the macro level what deserves its own element is an `architectural role classification` judgment that syntax rules cannot pre-formalize: is a unit an independent operating-system process (`container`), a functional module behind an interface inside a container (`component`), or the persistent `source-of-truth store` for domain facts (`store`)? Labeling a managed service storing core domain records as `#external` from surface network calls rather than as the system's own `store` distorts authority ownership and fault boundaries across the design.

Early versions of SSoT tried to review LikeC4 like code by feeding `.c4` source files, requirements, and Markdown review bundles to reviewers. Three empirical failures proved that architecture diagrams cannot be gated by text review and drove structural verification to **`diagram-only review`**.

First, source and text review turn diagrams into text dumps. Reviewing `.c4` like code pushes authors to stuff `description` fields with citations, requirement IDs, and incident stats: in observed runs, descriptions exceeded 768 characters, a single `ledger` element accumulated 22 requirement IDs, and one degenerate model sliced a pipeline into 84 components wired with 23 `callback` edges. It compiled cleanly and passed text review, yet rendered as an unreadable 6,887–11,927 px canvas.

Second, mechanical text-review rules actively induce bad architecture. Layer-by-layer text review missed deleted edges while emitting `0.413` false positives per layer; when a mechanical rule demanded same-direction child edges for every parent edge, modeling agents fabricated a bogus dependency piercing the `Inventory` boundary—and syntax plus text rules let it pass.

Third, source inspection hides rendering defects. Switching to pure `diagram-only review` over `ssot render` PNGs immediately exposed 7 defects invisible in source: missing title bars, collapsed `[...]` deployment arrows, silently ignored `global style` rules, and static arrows smuggling temporal sequencing into structure.

SSoT therefore splits structural verification cleanly in two. The deterministic compiler (`ssot check`) enforces formal structure rules: restricting elements to five C4 kinds (`actor`, `system`, `container`, `store`, `component`; never drilling to code or expanding `store`), allowing `#external` only on top-level `system` elements, which may be expanded only when they contain parts this design owns (tagged `#owned`) or when this design's own elements attach directly to their parts (`struct.external`), requiring at least one `view of` for every non-leaf element whose views together show all its children and their relations (`struct.views`), rejecting any diagram that draws more than 30 relations unless the user authorized that view in `.view-size-waiver` (`struct.view-size`, triggering `READ-6`: topical or structural split candidates, or that authorization), and blocking VDM/Quint identifier leaks in structural metadata (`struct.vocab-leak`). Meanwhile, `ssot-verify-structure` runs pure `diagram-only review` via `ssot:reviewer`: LikeC4's `view of` scoping turns `information hiding` and cross-layer coupling conservation into visible geometric constraints, and any illegible element or `visual occlusion` fails as a structural defect.

---

## 2. The Theory & Contract Layer (VDM-SL): Replacing Module Design Docs with First-Order Logic Supporting `intentional underspecification`

When a leaf C4 element passes the 3-gate `formalization admission criteria` and receives `#contract`, its `contract module` replaces traditional module design prose. Most code inside a module exists solely to uphold an externally observable invariant—mutexes, lock-free queues, retries, and caches are replaceable mechanisms. Encoding synchronization primitives into a specification hard-codes **`implementation bias`** (Cliff Jones 1990). The specification should lock down only externally observable result relations and data invariants.

| Carrier Type | Limitations as a Module-Boundary Specification |
|---|---|
| Natural-language design docs | No syntactic boundary; mixes in locks, retries, caches, and scratch fields; cannot be type-checked or counterexample-tested; silently rots |
| DDD tools / Schema DSLs | Field inventories forcing early storage layout commitment while lacking first-order quantifiers and set/map algebra for invariants |
| Proof-centric verifiers (Dafny / Lean / Event-B) | Elision (`{:axiom}`, `sorry`, undischarged POs) is treated as warning debt in a proof-completion workflow, pressuring authors to pull synchronization and algorithms back into specs |
| Z (via ProB / ProZ) | Requires LaTeX extraction, Fuzz type-checking, and B translation with fixed schema conventions and no generic definitions |
| Alloy | Strong bounded relational search, but lacks implicit operations with `frame condition`s (`ext rd`/`wr`) and `is not yet specified`; records and `union type`s do not map 1:1 to Quint |
| **VDM-SL (SSoT Theory & Contract Carrier)** | **Combines first-order logic ($\forall, \exists$) and set/sequence/map algebra with native `intentional underspecification` (`token`, `is not yet specified`, implicit operations) and QuickCheck counterexample search (unproved is non-fatal)** |

Within VDM-SL, SSoT separates two clean module roles without adding a fourth formal carrier:

- **`theory module` (`design/theory/<M>.vdmsl`)**: optional stateless, operationless value algebras (`types` + `inv`, `values`, pure `functions`, and QuickCheck-tested algebraic laws `law_*` with `post RESULT`; zero `state`, zero `operations`, never bound to a C4 element). Introduced only under the `theory-layer purity gate` when a `falsifiable hazard` spans multiple modules without a single runtime owner—eliminating Michael Jackson's **`fudge factor`** (`caller-asserted boolean predicate`) without inventing fake C4 components. `single-owner` (`module-local type`) identities and enums remain in their owning `contract module`. Reachable `theory` types undergo **`on-demand lowering`** into `.gen/contract.qnt`, while unreached VDM-only types (recursive ASTs, higher-order functions) are skipped; `opaque type`s use **`constructor-argument lowering`** (when an explicit non-recursive `mkT` is exported) or **`underlying-type lowering`** (most commonly `uninterpreted token`: `token -> str`).
- **`contract module` (`design/contract/<fqn>.vdmsl`)**: strictly 1:1 with leaf `#contract` elements. Exported operations and functions define the boundary, `module state` stores authoritative cross-call facts, and `ext rd`/`ext wr` declare `frame condition`s. Module imports obey acyclicity (`vdm.import-cycle`) and `foundation-to-domain acyclic dependency` (`theory ← foundation/store contract ← #business contract`, `contract.layering`).

Unrelated identities stay `opaque` `token`s and unconstrained operations stay `is not yet specified`. `ssot check` rejects imperative bodies (`dcl`/`:=`/loops, `contract.body`), flat parameter lists exceeding the `arity` limit of 4 (`spec.arity`), and direct application of implicit functions (`spec.implicit`, use `post_<fn>(args, result)`). It also compares how many field combinations a type can express with how many its `inv` allows: mutually exclusive or coupled facts spread over parallel maps, sets, or optional fields must become one `union type` (`spec.illegal-states`). Unresolved `vagueness` is authored as `@<precisification>` variants—cheapest at the `theory` layer where differing outputs under `ssot eval --prec` directly yield distinguishing inputs.

To prevent elision from becoming vacuous without demanding exhaustive proofs, the model check and value exploration are separate: a module with a model error, and every module importing it, is not explored (`po.blocked`). Exploration reports unproved/unrefuted `proof obligation (PO)`s as `po.inconclusive` (`epistemic unknown`), stating how many candidate inputs exist, how many were tried, and how many met the premises; it raises `po.failed` error on concrete counterexamples, and reports multi-outcome definitions as `spec.loose` with a `non-uniqueness witness pair` (`semantic underspecification`). Every contract must pass two criteria: **Sufficiency ($W, S \vdash R$)** combining spec $S$ with external `domain assumption`s $W$ plus concrete rejected counterexamples verified via `ssot eval`, and **`bias-free`** requiring a `behavioral observer` for every distinction in `module state`.

---

## 3. The Behavior Layer (Quint): Cross-Boundary Concurrency and Crash Composition via `orthogonal state decomposition`

Once single-module invariants hold in VDM-SL, the subtlest bugs arise **at module seams**: a process crashes mid-flight, a stale asynchronous response arrives after a release window closes, or concurrent workflows race on authoritative state.

Encoding concurrency as a global phase-enum transition table ($S_1 \to S_2 \to S_3$) breaks down under composition: a phase label is an empty tag carrying neither upstream credentials nor invariants, and adding orthogonal distributed dimensions (volatile `participant-local state`, crash-surviving `in-flight message channel`s, persistent `contract state variable`s, and restart `epoch`s) explodes the Cartesian transition table.

Inspired by Di Lavore et al.'s open-transition feedback algebra (*Span(Graph): a Canonical Feedback Algebra of Open Transition Systems*, arXiv:2010.10069), SSoT's third layer models each `falsifiable hazard` in typed **Quint** using **`orthogonal state decomposition`**:

- Each `contract state variable` uses the generated state type from `.gen/contract.qnt`, initializes to `<Alias>::initial` (`behavior.init`), and changes only on that module's `Call variant`, enforcing **`stuttering invariance`** on all other steps (`behavior.call`).
- Sequential intra-process steps form **`causal step chaining`** via `causal token` `handoff set`s—a step fires only when the preceding step placed a token in its input set; crash-surviving requests live in an explicit `in-flight message channel` (`message soup`); process crashes are modeled as an `environment actor` incrementing `epoch_<id>` while clearing `participant-local state` and preserving persistent contract state and in-flight messages.

Because VDM-SL `post` predicates are relational while Quint requires executable transitions, `ssot check` runs bounded simulation (checking `val safety` on `observable state` and reaching every `val witness*` `reachability witness` to rule out `vacuous pass`) and then **automatically replays every contract call in the ITF trace in VDMJ against unmodified VDM**, checking `pre`, `post`, `inv`, and `frame condition`s (`replay.*`). Full checks enforce **`zero dead-action closure`** (`behavior.dead-action`), and pruned peripheral subsystems must use `environment abstraction` (`nondeterministic environment` or monotonic `message soup`)—never an `operational clone` or `environment complexity inversion`.

VDM functions used in behavior follow `specification determinacy`: `determined` explicit functions lower to `pure def`/`pure val` (unlowered ones emit `gen.function`; `law_*` stays QuickCheck-only); `implementation-defined` functions (implicit, `is not yet specified`, or unlowered explicit) use a generated `FnGraph_<fn>` `finite function graph` variable fixed in `init` and checked entry-by-entry during replay (`replay.fn-graph`); `nondeterministic` peer replies sample via per-step `nondet`.

---

## 4. Bidirectional Isolation Firewalls and Composable Skills

When LLMs assist formal design, the primary threat is **bidirectional audience and context contamination**: inbound exposure to production code and raw git diffs leaks schemas, locks, and retries into specifications; outbound multitasking where the formal session also translates formal calculus for human readers breeds literal symbol-by-symbol pseudo-translations and leaked mathematical jargon that spike cognitive load.

SSoT enforces a **symmetric bidirectional isolation architecture**:

```text
Legacy Code / Docs / Git History
   ──▶ [Inbound Firewall] ssot:hotspot + ssot:reader (strips schemas / locks / retries / stacks)
   ──▶ [Pure Formal Core] Main Session + ssot-write-* + ssot:reviewer (100% exact English formal terms; .c4/.vdmsl/.qnt/requirements.md only)
   ──▶ [Outbound Firewall] ssot:presenter + ssot-present + explain.jargon=0 (one-way conceptual translation into native domain language: explain/** & diff/** only)
   ──▶ [Human Workbench] Main-session exclusive ssot serve (cognitive-load-reduced native domain language by default; formal source and check details folded at the bottom)
```

1. **Inbound isolation (`ssot-iterate` / `ssot-migrate` + `ssot:hotspot` + `ssot:reader`)**: The main session never touches code, configs, legacy docs, or git diffs. `ssot:hotspot` traces high-churn files → fix commits → issues/PRs; `ssot:reader` performs **`dual-signal triage`** (`churn-hotspot` + three `architectural locus` classes: `source-of-truth store`, shared `value algebra`, `fault/concurrency boundary`), filtering out CRUD and implementation mechanics on the spot.
2. **One-way spec/code isolation + `context-isolated review` (`ssot:reviewer`)**: Writing and review never read code or tests. Each slice undergoes `context-isolated review` (`diagram-only review` over `ssot render` PNGs for structure; formal source, scoped diagnostics, and `ssot eval` for theory/contract/behavior), opening with `minimal-admission` and `anti-overmodeling & anti-scope-creep` checks and reporting 4-level `verdict`s (`blocker` / `non-blocking` / `tooling-bug` / `human-decision`).
3. **Hand-written conceptual distillation for legacy systems**: Working backwards from legacy code is bound by the same permanent boundary as Section 6: no automated source transpilation and no model-to-code conformance checking. Legacy candidates must pass 5 **`abstraction & de-biasing checks`** (`boundary vocabulary`, `observational equivalence`, `nondeterministic relaxation`, `requirement provenance`, `accidental/legacy coupling isolation`); any `candidate legacy invariant` is escalated with a `positive/negative witness pair` and `minimal distinguishing trace` for human decision.
4. **Outbound isolation & conceptual translation (`ssot:presenter` + `ssot-present` + `explain.jargon`)**: Once formal slices pass review and `git commit`, the main session dispatches `ssot:presenter` (no raw file writes, strictly forbidden from starting `ssot serve`), which performs one-way conceptual translation via `ssot explain` and `ssot diff`—translating high-dimensional abstract mathematical notation into the audience's native domain language under `<design>/explain/**` and `<design>/diff/**` to reduce cognitive load, gated by the 5-category `explain.jargon = 0` firewall. The main session's long-running `ssot serve` hot-reloads the workbench automatically.

Every one of the 15 task/verify cards declares a strict 6-row English interface (**`Input`, `Read`, `Write`, `Run`, `Output`, `Escalate`**). Before delivery, the 5 write cards validate their write boundaries via `ssot check <design> --view <V> --guard-base <start-rev>`, and `ssot-migrate` uses the same command to check the scope of the C4 baseline edits. Upstream gaps are never patched out of scope; they are escalated back to their owning slice. See [`skills/ssot/references/example/`](skills/ssot/references/example/README.md) for the compact `checkout` walkthrough and [`sources.md`](skills/ssot/references/sources.md) for literature references.

---

## 5. Open Domain Problems

SSoT's verification chain closes a one-way loop from macro topology and single-module `safety constraint`s to single-hazard concurrent composition, while several open research problems remain (see [`sources.md`](skills/ssot/references/sources.md)):

- **Trace replay is bounded safety refinement, not exhaustive refinement proof:** `behavior.call` enforces `stuttering invariance` on each `contract state variable` during non-matching steps, and `replay.*` checks VDM `pre`/`post`/`inv` and `frame condition`s along sampled traces. This verifies bounded trace-level safety refinement rather than an exhaustive proof across the entire reachable state space, and implicit `post` relations still require executable Quint transitions verified post-hoc by replay.
- **Liveness, fairness, and convergence blind spots:** Many cross-boundary hazards are liveness properties—requiring eventual convergence after crash, cancellation, or retraction under every admissible schedule. `safety` + `reachability witness` cannot rule out livelock, starvation, or infinite retries; composing liveness requires explicit fairness and machine-closure assumptions.
- **Composing behavior specifications and reusing open sub-protocols:** Composing multiple Quint `behavior module`s—or factoring shared interaction patterns into reusable open sub-protocols closed under a standalone harness and composed while preserving properties—remains open.

---

## 6. Permanent Boundary: Model-to-Test Alignment Only, Never Model-to-Code Alignment

SSoT verifies the one-way internal consistency of the design model. Its relation to production code is a permanent boundary across the whole lifecycle: in greenfield design, day-to-day iteration, and working backwards from legacy code, SSoT **never performs model-to-code alignment of any kind and only ever performs model-to-test alignment**. Model-to-code alignment covers 1:1 formal code verification, generating code from the model, extracting the model from source, model-to-code conformance checking, and refinement relations that bind specifications to code types or ASTs. The absence of these capabilities is a design decision, not a gap waiting to be filled.

The boundary rests on two fundamental grounds:

1. **Software design may only design externally observable behavior and must never design the code.** Specifications lock down externally observable relations and `invariant`s (*what*); data layouts, synchronization primitives, caches, retries, and scheduling (*how*) belong to the implementer. Any mechanical code alignment requires the specification to name the code's internal structure, turning a design specification into a prescription for the implementation. Black-box contract tests, BDD acceptance tests, and fault-injection integration tests observe only external behavior and share SSoT's abstraction boundary.
2. **The type systems of formal specification languages and engineering programming languages always diverge structurally.** VDM-SL's finite sets, mathematical maps, `inv` subtypes with first-order predicates, `opaque` `token`s, and nondeterministic `union type`s have no equivalent types in mainstream engineering languages. The divergence comes from the different purposes of the two kinds of language and does not disappear when a translation layer becomes reliable; a code-level type binding either weakens the specification or constrains the implementation. A test boundary needs only a thin adapter that binds identities, inputs, and relational `test oracle`s, without requiring the types on both sides to correspond.

Black-box test specifications are therefore the only alignment surface that preserves implementation freedom and introduces no `implementation bias`. Because tests run against real code, they also expose what code proofs cannot cover: broken `domain assumption`s, omissions in the specification, integration mismatches, and performance degradation. `ssot gherkin` is the existing first step of model-to-test alignment.

SSoT holds partial design specifications with `intentional underspecification` (`token`, `is not yet specified`, implicit `pre`/`post`, `po.inconclusive`, `spec.loose`, and single-hazard behavior models), and their **`specification determinacy`** projects losslessly onto test specifications:

| `specification determinacy` | Role in a Test Specification |
|---|---|
| `determined` (explicit functions, unique `post`) | Exact expected-value assertions |
| `implementation-defined` (`token`, implicit `pre`/`post`, `law_*`) | Relational `test oracle`s and algebraic property checks—allowing any valid implementation choice satisfying `post` and laws |
| `nondeterministic` (implicit `or` branches, crash/reordering `environment actor`s) | Peer stubs and fault-injection matrices driving every observable `result variant` and failure branch |
| `vague` (`precisification family`) | Distinguishing inputs and open acceptance boundaries explicitly awaiting human `resolve` |

Along this boundary, SSoT's downstream target is three high-signal test specification artifacts projected directly from formal carriers: contract boundary & negative test matrices from operation examples sheets, property-based testing (PBT) input constraints & universal laws from `theory module` `inv` and `law_*`, and deterministic concurrency & fault-injection schedules from Quint shortest causally-sliced ITF traces carrying `epoch_<id>` crash boundaries and stale in-flight messages.

---

## 7. An Ontology Engineering Perspective on SSoT

Setting aside formal verification itself (QuickCheck counterexample search and Quint trace replay), a design directory in SSoT carries a deliberate, lightweight knowledge structure: verbatim requirements with excerpt-level allocations (`requirements.md`), runtime topology and deployment trust zones (`structure/*.c4`), authoritative identities, stateless value algebras, and cross-module concept alignment (`theory/*.vdmsl`, `contract/*.vdmsl`), cross-boundary actor anchors (`behavior/*.qnt`), explicit semantic uncertainty (`@<precisification>`), and bilingual business vocabularies (`explain/`).

Examining the information SSoT carries—and deliberately refuses to carry—through the lens of **Ontology Engineering** clarifies what SSoT optimizes for and where its boundaries lie.

### Strengths: A Restrained, High-Signal Software Ontology

1. **Orthogonal upper-level categorization**: Many domain ontologies fail by mixing runtime agents, persistent fact stores, abstract values, deployment locations, and transient processes into one undifferentiated class graph. SSoT enforces strict upper-level separation across its carriers—runtime units and deployment sites in LikeC4, stateless value algebras in `theory module`s, single-owner persistent facts in `contract module`s, and dynamic cross-boundary interactions in `behavior module`s. Forbidding fake C4 components for pure value types and forbidding process-phase enums inside `module state` directly prevents classic OntoClean category confusions between rigid identities, abstract qualities, and transient phases.
2. **Single identity carrier, directional concept alignment, and explicit cross-layer anchoring**:
   - **Identity ownership & concept alignment**: `single-owner` binds each core identifier and enumeration to its authoritative `contract module`, while cross-module concept annotations (`@same-as`, `@subset-of`, `@distinct-from`) align concepts that cannot share a direct `import`. Definite contradictions—syntax/target errors, `@distinct-from` conflicting with equivalence or subset chains, or passing/comparing `@distinct-from` values across Quint behavior flows—are hard `error`s (`spec.concept-relation`, `behavior.concept-mix`), with `@distinct-from` propagating strictly downward to subsets (never upward to supersets). Unstated homonyms, narrowing flows from supertype to subtype, mutual-subset cycles, and heterogeneous collection joins remain `info` (`hint.concept-*`) for human review rather than forcing speculative annotations.
   - **Unidirectional behavior-to-C4 anchoring**: Each behavior `participant_<id>` explicitly declares either `// @element: <fqn>` (referencing an existing C4 `actor`, `system`, `container`, `store`, or `component`, including `#external` and `#owned`) or `// @environment` (an actor absent from C4). Invalid targets or contradictions fail with `behavior.anchor` (`error`), unstated anchors or accesses missing a C4 relation report `hint.participant-anchor` (`info`), and the workbench projects only declared anchors without heuristic guessing or synthesized calls.
3. **First-class separation of uncertainty types**: Rather than collapsing every unknown under a single open-world assumption, SSoT distinguishes `determined`, `implementation-defined`, `nondeterministic`, `vague` (`@<precisification>` families under `supervaluation`), and `epistemic unknown` (`po.inconclusive`). Design-time consensus gaps are preserved explicitly as named candidate options instead of being silently flattened into implementer freedom.
4. **Concept–lexicalization separation with cross-module consistency**: Mirroring the SKOS/OntoLex separation between formal concepts and human labels, SSoT isolates formal symbols from bilingual reader vocabularies in `explain/`. Comment-stripped AST/IR SHA-256 hashes detect stale or orphaned labels automatically; `explain.jargon = 0` keeps meta-level formal vocabulary out of domain prose; imported types inherit their owner's business title; and `explain check` enforces same-language title and shared quote-label consistency across explicit `@same-as` concepts while `explain check --pending` surfaces existing names ephemerally without persisting a global glossary.
5. **Competency-question admission gating**: `requirements.md` allocations, the 3-gate `formalization admission criteria`, and `dual-signal triage` act as strict competency-question filters, blocking the classic failure mode of enterprise ontology efforts—expanding an unbounded domain taxonomy that no hazard or consumer justifies.

### Deliberate Non-Goals: One-Way vs. Bidirectional Reference in LLM Contexts

Classical ontology engineering treats a knowledge base as a passive query store and therefore encourages recording all contextual axioms and design rationale inside the ontology itself. SSoT is different because **LLM agents actively read and reason over `<design>/`**. Any document persisted inside SSoT ceases to be passive commentary and immediately becomes a **bidirectional reference**: LLMs anchor on it, extrapolate rules from it, and mix external assumptions or abandoned options back into active formal reasoning.

SSoT therefore enforces a strict boundary between **bidirectional specification context** (inside `<design>/`) and **one-way external references** (outside `<design>/`):

- **External `domain assumption`s ($W$) and resolved `precisification` rationale stay outside SSoT**: Although sufficiency is judged as $W, S \vdash R$ and design forks are resolved via `precisification family`, neither $W$ nor rejected branches and decision logs are persisted in `<design>/`. Because SSoT changes follow the GitHub issue and PR workflow, $W$ and decision history belong in the more concealed, one-way external index of git commits, issues, and PR threads—traceable by humans when needed, yet structurally prevented from polluting LLM reasoning over active specifications.
- **No full-domain ER schema or heavy OWL/DL class hierarchy**: Leaving roughly 95% of low-risk CRUD paths and storage internals unexpanded at C4 (never expanding `store` into tables or columns) and avoiding heavyweight `is-a` inference hierarchies keeps maintenance cost bounded on large real-world codebases, where critical defects stem from state transitions, frame conditions, and concurrent interleavings rather than taxonomic classification.

### Known Narrow Scope & Trade-Offs

Even within its intended role, SSoT's information footprint remains deliberately narrow in three areas:

| Ontology Dimension | SSoT Posture | Trade-Off & Rationale |
|---|---|---|
| **Non-hotspot domain model & C4 edge semantics** | C4 models runtime units with untyped `->` relations and natural-language verb phrases; `store` stays unexpanded | Deliberate restraint for maintainability; static graph queries cannot distinguish edge kinds (authoritative write, read query, event dispatch) or entity-relationship cardinality outside admitted contracts |
| **Requirement structure** | `requirements.md` stores a flat verbatim `- REQ-<n>` list with excerpt allocations | Preserves faithful requirement wording and avoids speculative goal trees, at the cost of not encoding goal refinement hierarchies or explicit requirement-to-requirement conflict graphs |
| **Non-functional quality attributes & real time** | Latency/SLO budgets, physical clocks, throughput, and fine-grained privacy taxonomies stay outside formal carriers (`code` allocation or deployment tags) | Keeps carriers focused on discrete functional consistency and bounded safety; operational SLAs and quantitative metrics belong in observability and test harnesses |

In short, SSoT is not—and does not aim to be—an exhaustive enterprise domain ontology. It is a disciplined, LLM-context-hygienic **lightweight ontology of architectural boundaries, authoritative identity, cross-module concept alignment, and semantic determinacy**, keeping everything that should remain one-way reference outside the design directory while enforcing machine-checked consistency on everything that enters it.

---

## 8. License

SSoT (including its CLI, renderer, VDM bridge, skill manuals, and benchmark suites) is licensed under the **GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`)**; see [`LICENSE`](LICENSE).

- **User design artifacts are not affected:** Design specifications (`.c4`, `.vdmsl`, `.qnt`, `requirements.md`, `explain/`, `diff/`) authored with SSoT, together with outputs generated by `ssot gen`, `ssot render`, `ssot gherkin`, and `ssot diff`, remain under their authors' own copyrights and licenses and are not covered by AGPLv3.
- **Third-party components:** `ssot-vdm` combines [`mouriya-s-lab/vdmj`](https://github.com/mouriya-s-lab/vdmj) (`GPL-3.0-or-later`) with this repository's Java sources pursuant to Section 13 of GPL-3.0 and AGPL-3.0; `ssot-native` (`elk-layout`) and `ssot` (`elkjs`) elect the `GPL-3.0-or-later` branch of their `EPL-2.0 OR GPL-3.0-or-later` dual license on the same basis. The vendored skill under `.github/skills/impeccable/` retains its upstream `Apache-2.0` license.
- **Literature reading notes:** Original academic papers summarized or cited under `literature/` and `literature-zh/` remain copyrighted by their respective authors and publishers; `AGPL-3.0-or-later` applies only to the original notes authored in this repository.
