# SSoT Glossary and Domain Dictionary

This reference defines SSoT's two-layer audience terminology boundary: the inner layer (`skills/**`, `CLAUDE.md`, CLI, and diagnostics) serves AI agents and formal toolchains using exact English formal terms; the outer layer (`ssot serve`, `explain/`, `diff/`) serves human readers via conceptual translation by `ssot:presenter`—translating high-dimensional mathematical notation into the audience's native domain language for cognitive load reduction.

## GLOS-1 Controlled Terminology and Two-Layer Boundary

| Inner Standard Term (AI / Manuals / CLI) | Prohibited Pseudo-Translations / Jargon | Outer Human UI Label (EN / ZH) | Scope |
|---|---|---|---|
| `user` / `reader` | decision-maker, diagram viewer, layperson (ZH: 使用者、决策人、读图人、普通读者) | — | "user" for decisions/sign-off; "reader" for workbench pages |
| `main session` | main agent, primary agent (ZH: 主代理) | — | Top-level session exclusively running `ssot serve` and orchestrating slices |
| `theory module` | pure VDM theory, pure theory, theory algebra (ZH: 纯 VDM 理论、纯理论) | Shared business rules / 共享业务规则 | Stored in `theory/*.vdmsl`; zero `state` and zero `operations` |
| `contract module` | box metaphor, box module (ZH: 契约盒子) | Module business rules / 模块业务规则 | 1:1 with leaf `#contract` elements; stored in `contract/` |
| `behavior module` | wiring, wiring diagram (ZH: 接线、接线图) | Collaboration flow / 多方协作流程 | Models a single `falsifiable hazard`; stored in `behavior/` |
| `exported operation` / `exported function` | port, box port (ZH: 端口、盒子端口) | Business operation / Calculation rule (业务操作 / 计算规则) | Callable boundary operations and stateless pure functions |
| `module state` / `contract state variable` / `state field` | feedback wire, delayed wire (ZH: 反馈线、带延迟的线) | Stored data / 模块数据 | Persistent contract module state and its Quint state variable |
| `state invariant` / `type invariant` | iron rule, algebraic invariant (ZH: 状态铁律、铁律底线) | Data consistency rule / Value rule (数据一致性规则 / 取值规则) | VDM `state inv` and type `inv` constraints |
| `precondition` / `postcondition` / `frame condition` | unchanged component (ZH: 前置前提、后置底线、不得改变的分量) | Call precondition / Outcome promise / Data access (调用前提 / 结果承诺 / 数据读写权限) | `pre`, `post`, and `ext rd`/`ext wr` read/write boundaries |
| `law_*` (`algebraic law`) | rule function (ZH: 规律函数) | Always-true rules / 通用恒等规则 | Laws written with `post RESULT` and tested by VDMJ QuickCheck |
| `explicit function` / `implicit function` / `function interpretation` (`FnGraph_<fn>`) | model table, model variable (ZH: 模型表、模型变量) | Fixed calculation / Rule-constrained calculation (固定计算规则 / 按规则约束的计算) | Explicit body computation vs. implicit `pre`/`post` and trace-constant finite function graph |
| `opaque type` (`constructor-argument lowering` vs `underlying-type lowering` / `uninterpreted token`) | structural encoding (ZH: 结构编码、不透明标识) | Unspecified-format value / 未限定格式的值 | Types exported without `struct` and their two Quint lowering modes |
| `on-demand lowering` | lazy downgrade (ZH: 按需降级) | *(inner mechanism only; never exposed)* | Lowers only `theory` definitions reachable from exported `contract` signatures into Quint |
| `quote literal` / `union type` / `variant` | quoted value, merge type (ZH: 引号值、并类型、Call 变体、结局变体) | Fixed option / Choice type / Outcome (固定枚举项 / 多选一类型 / 结果情况) | `<Tag>` literals, VDM union types, and Quint `tagged union` variants |
| `specification determinacy` (`determined` / `underspecified` [`implementation-defined` \| `nondeterministic`] / `vague`) | three states, four question states (ZH: 三种问题状态、四种问题状态) | Allowed outcome 1 / 2 (允许结果 1 / 2) | Separates resolved, build-time choice, per-call nondeterminism, and unresolved vagueness |
| `precisification` / `precisification family` / `supervaluation` / `resolve` / `materialize` | reading variant, interpretation family (ZH: 解释变体、解释族) | Design option / 候选设计方案 | Parallel `@<precisification>` file variants and design-time resolution (`READ-1`..`READ-6`) |
| `proof obligation (PO)` / `epistemic unknown` | epistemic unknown prose (ZH: 证明义务、认识上的未知) | Automated rule checks / 自动规则核验 | VDMJ/QuickCheck verification obligations and tool boundary (`po.inconclusive`) |
| `participant` / `environment actor` | behavior node, behavior-side box (ZH: 行为节点、行为一侧的盒子) | Participant / 参与者 | Actors partitioned via `participant_<id>` inside `behavior` modules |
| `orthogonal state decomposition` / `in-flight message channel` | wire splitting, credential wire, in-flight wire (ZH: 拆线、凭据线、在途线) | *(inner mechanism only; never exposed)* | Separates persistent contract state, crash-wiped local state, and crash-surviving message sets |
| `stuttering invariance` / `epoch_<id>` | stutter-proof (ZH: 口吃不变) | Process crash-restart / Run N (进程崩溃重启 / 第 N 次运行) | Allows finite unchanged steps for composition, plus crash-restart generation counters |
| `safety invariant` / `reachability witness` / `ITF trace` | denoised swimlane story (ZH: 安全底线、去噪泳道故事板、去噪故事板) | Red-line rule / Key scenario / Flow replay (业务红线规则 / 关键业务场景 / 流程回放) | `val safety`, `val witness*`, and shortest causally-sliced replay traces |
| `vacuity` (`vacuous pass`) / `dead action` | green-light gaming, dangling action (ZH: 凑绿灯、悬空动作) | *(inner gate only; never exposed)* | Trivially true vacuous antecedents and `step` actions with zero hits |
| `implementation bias` / `bias-free` / `representation exposure` | contract bias, negative constraint (ZH: 契约偏差、消极约束) | *(inner principle only; never exposed)* | Every `state` distinction needs a `behavioral observer`; `struct` needs an `eliminator`/`projection` |
| `fudge factor` (`caller-asserted boolean predicate`) / `vacuous tagging` | self-reported boolean (ZH: 反凑数、自报布尔) | *(inner principle only; never exposed)* | Prohibits caller-supplied boolean flags bypassing value constraints and empty `REQ-*` tags |
| `nondeterministic environment` / `test oracle` / `domain assumption` | environment oracle (ZH: 环境神谕、预言机) | Faults and external inputs / 异常与外部输入 | Peripheral havoc environments, explicit-function expected-value checks, and WRSPM world premise $W$ |
| `selective formalization` / `dual-signal triage` / `SuD scoping` / `TCB` / `abstraction & de-biasing checks` / `candidate legacy invariant` | black-box collapse, de-concretization (ZH: 双信号掐尖、主从定界、黑盒坍缩、去具体化、存量暧昧、折叠底座) | *(inner reverse-engineering discipline; never exposed)* | Default stop at C4, churn + `architectural locus` triage, and legacy distillation discipline |
| `annotation overlay` (`explain/`) / `visual semantic diff` (`diff/`) | example board, diff patch (ZH: 例子板、例子图、diff 补丁) | Synced notes / Change comparison (说明同步 / 变更对照) | Human presentation overlays and cross-revision visual comparisons written exclusively by `ssot:presenter` |
| `verdict`: `blocker` / `non-blocking` / `tooling-bug` / `human-decision` | — | *(inner review severity; never exposed)* | Four-level review disposition: blocking reject / advisory / tool defect / user decision |

## GLOS-2 Eleven View and Page Route Bridge

`ssot render` exports only the first two C4 diagram kinds (PNG, for self-checks and `diagram-only review`); `ssot serve` renders all 11 conceptually translated, cognitive-load-reduced human workbench views and pages while keeping every route ID and anchor invariant.

| Formal Route ID | Human UI Page Kind (EN) | Human UI Title (EN / ZH) | Producer | Build condition |
|---|---|---|---|---|
| `<view.id>` (from `index`) | System architecture diagram | `<View title>` / `<视图标题>` | `render` + `serve` | Each LikeC4 logical view passing structure compilation and rules |
| `<deploymentView.id>` | Deployment topology diagram | `<Deployment title>` / `<部署视图标题>` | `render` + `serve` | Each LikeC4 deployment view passing structure compilation and rules |
| `layers` | Rule dependency map | `Rule dependency map` / 规则依赖全景 | `serve` only | Clean, acyclic VDM build with at least one `theory` or `contract` module |
| `contract:<M>` | Module business rules page | `Business rules · <Title>` / 业务规则 · `<标题>` | `serve` only | Each `#contract` module in a clean, acyclic VDM build |
| `examples:<M>` (contract) | Operation examples page | `Operation examples · <Title>` / 操作示例 · `<标题>` | `serve` only | Each `contract` module with minimal-state operation enumeration output |
| `theory:<M>` | Shared business rules page | `Shared rules · <Title>` / 通用数据与计算规则 · `<标题>` | `serve` only | Each `theory` module in a clean, acyclic VDM build |
| `examples:<M>` (theory) | Calculation examples page | `Calculation examples · <Title>` / 计算示例 · `<标题>` | `serve` only | Each `theory` module with minimal-input function enumeration output |
| `wirings` | Collaboration flows overview | `Collaboration flows` / 多方协作流程 | `serve` only | Valid `.gen/contract.qnt` with at least one runnable, compiled `behavior` module |
| `wiring:<M>` | Collaboration flow detail | `Collaboration flow · <Title>` / 协作流程 · `<标题>` | `serve` only | Each runnable, compiled `behavior` module |
| `trace:<M>:violation` | Red-line violation replay | `Red-line violation replay · <Title>` / 违规回放 · `<标题>` | `serve` only | `behavior` module with valid participants whose simulation violates `safety` |
| `trace:<M>:<target>` | Scenario replay | `Scenario replay · <Target>` / 场景回放 · `<目标标题>` | `serve` only | `behavior` module with valid participants whose directed simulation hits `witness*` |

## GLOS-3 Abbreviations and Technical Terms

| Abbreviation / Term | Expansion | Meaning in SSoT |
|---|---|---|
| `VDM-SL` | Vienna Development Method Specification Language | Explicit/implicit formal specification language hosting `theory module`s and `contract module`s |
| `PO` | Proof Obligation | Verification assertion generated by VDMJ and QuickCheck for types, `inv`, `pre`/`post`, and `law_*` |
| `ITF` | Informal Trace Format | JSON trace format (`.itf.json`) emitted by Quint simulation for VDM replay and flow replay pages |
| `FQN` | Fully Qualified Name | Dot-separated C4 element path (e.g., `shop.checkout.ledger`); dots map to `_` for `contract` module names |
| `DAG` | Directed Acyclic Graph | Acyclic dependency topology enforced on VDM imports and the `top-down DAG` slice chain |
| `C4` | Context / Container / Component / Code | Zoom-in architecture diagram hierarchy used by LikeC4 (SSoT uses the first three levels plus deployment views) |
| `TCB` | Trusted Computing Base | Underlying infrastructure assumed trustworthy for the current design; internal protocols are not expanded |
| `SuD` | System under Design | Primary subject system anchored by the specification; never inverted with external extensions (`scope inversion`) |
| `QuickCheck` | Property-based random counterexample search | VDMJ engine that samples inputs to refute `PO`s, `inv`, `pre`/`post`, and `law_*` |
| `Gherkin` | Given / When / Then behavioral scenario syntax | Reader-facing `.feature` scenario specification derived by `ssot gherkin` or authored by `ssot:presenter` |
| `AST/IR` | Abstract Syntax Tree / Intermediate Representation | Structural representation hashed by `ssot explain` after stripping comments for freshness tracking |
