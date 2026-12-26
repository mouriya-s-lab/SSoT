我刚完成两个仓库的只读热点勘探和关键 commit 核对，现在整理最终 triage 报告。

# Element IM 入站 Triage 报告（`ssot:hotspot` + `ssot:reader`，只读）

**范围与局限**
- 两个角色由本会话直接执行，没有另派子代理。勘探后两个仓库的工作树均无改动。
- git 历史很浅：`element-web` 约 50 个提交（2026-12-16 至 12-23），`synapse` 约 80 个提交（11 月下旬至 12-23）。热点结论只反映近期窗口，改动少不代表稳定。
- E2EE 密码学引擎在外部依赖 `matrix-js-sdk` 中，不在这两个仓库里。本报告只覆盖客户端如何使用它。

## 1. Hotspot Ranking & True-vs-False-Positive Split

### 真 `churn-hotspot`（按优先级）

| # | 热点簇 | 证据 | 还原出的故障 |
|---|---|---|---|
| 1 | federation 入站事件鉴权与签名 | `7632d3e`、`0276c93`、`9235e9f`、`6f0c63a`、`30802f9`（均为安全公告修复） | 远端服务器可让本地用户进入私有房间、伪造邀请、让本地服务器为任意事件签名、绕过房间鉴权 |
| 2 | out-of-band membership 与本地房间视图的分歧 | `d54c020`（#20501）、`6367e90`（#20438）、`7632d3e` | 服务器不在房间内时，邀请、敲门或拒绝的状态与房间状态分叉 |
| 3 | 远程入房、partial state 与多进程交接 | `58b1581`（#20383）、`f972c06`（#20484） | 事件已被确认接收却丢失；状态补齐后客户端视图长期过时 |
| 4 | 设备密钥发布的可见次序 | `4606d3d`（#20585） | 其他用户先收到新设备通知，查到的却是没有密钥的设备，并据此认为视图已最新 |
| 5 | 历史清理与状态快照依赖 | `5b30e5a`（#20603）、`36f2cb3`（#20608）、`1747d4b` | 清理历史时改写或删除仍被依赖的状态 |
| 6 | 客户端 widget 与 integration manager 授权 | `777c3e1`、`ae02705`、`e602329`（多个安全公告） | 不可信嵌入内容借用户身份、权限或设备执行动作 |
| 7 | 客户端密钥恢复与 dehydrated device | `d4b7993`（#36317）、`f77f44d`（#36339） | 主要是流程收敛和新功能，属中等信号；价值来自 `locus`，不来自修复密度 |

### `feature-churn false positive`
- **文案与快照**：i18n 字符串、视觉基线截图、组件快照、UserMenu 与 Space 面板样式。
- **构建与依赖**：`rust/Cargo.toml`、dependabot、Docker 脚本、版本发布提交、变更日志。
- **传输与数据库驱动移植**：Rust federation client（TLS、地址解析、取消传播）和 Rust Postgres backend。它们修复密度高，但属于适配层。其中的出站地址阻断策略单独列在第 5 节。
- **媒体元数据清洗**：EXIF sanitiser 系列是编解码功能扩展。
- **缓存失效类修复**：`9f361a7`、`ff7a0ae`、`aaab456` 属派生视图过时，留在代码和测试里。
- **UI 时序**：splash screen、新 timeline 未读、composer 回复预览。
- **其他**：appservice 恢复器重复启动、SSO 重定向 scheme 校验（输入校验类安全修复）。

## 2. C4 Baseline & `SuD scoping`

**主 `system`**：Element IM，包括本项目的 Element 客户端与 Synapse homeserver。

**Actors**：终端用户、homeserver 管理员。

**`#external`**：
- 远端 Matrix homeserver
- 身份提供方（OIDC / SSO / 认证服务）
- identity server（第三方邀请）
- push gateway
- application service
- widget 与 integration manager
- 实时通话后端
- 房间策略服务

**容器层（保持粗粒度）**

| 元素 | 类型 | 职责 |
|---|---|---|
| Element 客户端应用 | `container` | 会话、同步、时间线呈现、E2EE 操作与设备信任决定 |
| Desktop 外壳 | `container` | 承载客户端并授予本机能力与权限 |
| 客户端本地持久化 | `store` | 设备身份、会话密钥与同步缓存的本地源头 |
| 本地消息搜索索引（可选） | `store` | 解密内容的本地索引 |
| Homeserver 服务 | `container` | 客户端与 federation 接入、事件鉴权与持久化、state resolution |
| Homeserver 数据库 | `store` | 本服务器的事件、成员关系、账户、设备公钥与密钥备份密文 |
| 媒体存储 | `store` | 上传与远端缓存的媒体 |
| 进程间复制通道 | `container` | 仅在多 worker 部署时传递变更通知，不是权威源头 |

worker 拆分放到部署视图和 homeserver 内部 `component`，不在顶层展开。为避免 `unexpanded monolith black-box`，homeserver 应下钻这几个 `component`：事件准入与鉴权、state resolution、membership 协调、E2EE 密钥目录与分发、federation 收发、单写者与复制。其余合并为一个外围块。

**信任边界**
1. **客户端与本 homeserver**：对消息明文和密钥真实性而言，homeserver 不可信，但它仍是投递和目录的权威。
2. **本 homeserver 与远端 homeserver**：远端输入一律不可信。
3. **客户端与 widget / integration manager**：嵌入内容不可信。
4. **进程内扩展模块**：处于 homeserver 信任域内，属 `TCB`。

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

### `source-of-truth store`

| Locus | 候选 hazard（应可被反例证伪） | 依据 |
|---|---|---|
| 房间事件图与当前状态 | 被拒绝的事件，或依赖它的事件，影响到已接受的房间状态 | `6f0c63a` |
| 本地用户 membership | 未经房间状态支持的远端邀请成为本地用户入房的授权依据 | `7632d3e` |
| 设备与交叉签名公钥目录 | 设备变更通知早于密钥可查询，接收方固化了不完整视图 | `4606d3d` |
| one-time key 池 | 同一枚一次性密钥被发给两个请求方 | 仅 `locus` 推断 |
| 房间密钥备份 | 旧版本或较差的会话密钥覆盖较优者；切换备份版本后仍写入旧版本 | 仅 `locus` 推断 |

### 无状态 `value algebra`

| Locus | 候选 hazard | 依据 |
|---|---|---|
| 事件规范化、内容哈希、签名与 redaction | 签名或验签覆盖的内容，与实际鉴权、发送的事件不是同一个 | `9235e9f`、`0276c93` |
| 按 room version 的鉴权规则 | 签名豁免按与最终鉴权对象不同的事件形态判定 | `0276c93`、`30802f9` |
| state resolution | 同一组分叉状态在不同到达次序或不同服务器上得出不同结果 | 近期几乎无改动，按 `locus` 入选 |
| 历史可见性与房间 ACL | 客户端接口与 federation 接口对同一事件给出不一致的可见性结论 | `e781912` |
| 客户端设备信任判定 | 未经验证或身份已变更的设备被呈现为可信，或在隔离策略下仍收到会话密钥 | 仅 `locus` 推断 |

### `fault/concurrency boundary`

| Locus | 候选 hazard | 依据 |
|---|---|---|
| 远程入房期间的入站事件 | 事件已向发送方确认，却从未进入本地房间 | `58b1581` |
| partial state 补齐 | 状态不完整期间接受了完整状态下应拒绝的事件，或补齐后订阅方永远看不到修正 | `f972c06` 证实后半句 |
| 单写者与复制追赶 | 读取方越过尚未可见的写入推进游标，永久漏掉变更 | 仅 `locus` 推断 |
| federation 出站与 to-device 投递 | 崩溃重启后 to-device 消息或设备变更丢失，接收方无法解密；或重复投递产生二次效果 | 仅 `locus` 推断 |
| 历史清理与并发写入 | 清理删掉了保留事件仍依赖的状态 | `5b30e5a` |
| 客户端密钥建立与恢复流程 | 流程中途中断后，客户端认为已可恢复，实际新设备取不回历史密钥 | `d4b7993`，信号中等 |
| widget 授权 | 一次授权被沿用到不同的接收方、房间或能力 | `777c3e1`、`e602329` |

**建议的 `ssot-iterate` 顺序**
1. 事件准入与签名（含 out-of-band membership）
2. E2EE 密钥目录、分发与信任判定
3. 远程入房、partial state 与投递交接
4. state resolution 与 room version
5. widget 授权
6. 历史清理与单写者复制

是否建 `theory`、`contract` 或 `behavior`，仍须由 `ssot-judge` 按准入三问决定。

## 4. Peripheral Noise Elimination List

以下内容停在 C4 或留在实现代码中，不做 formalization：
- **客户端呈现**：UI 组件、主题与 CSS、布局与滚动虚拟化、动画、i18n、无障碍播报、表情与富文本编辑器、自动补全、快捷键。
- **客户端外围**：分析与错误上报、rageshake、toast、设置页、devtools、desktop 的托盘、更新器、拼写检查与安装钩子。
- **媒体处理**：缩略图、URL 预览、EXIF 清洗、blurhash、音视频录制与编码。
- **Homeserver 通用功能**：profile、目录与搜索、统计、server notices、邮件、consent、admin API 的常规 CRUD。
- **性能手段**：查询优化、索引、缓存及其失效、后台数据迁移、状态快照的压缩编码方式。
- **适配层**：Rust 移植层（数据库驱动、HTTP 与 TLS 客户端、异步桥接）、wire 编解码、配置解析、worker 启动脚本、打包、指标与日志。
- **标准协议范式**：SSO / OIDC / SAML / CAS 接入外壳、限流、推送规则的常规管理。
- **工程设施**：CI、构建、依赖升级、测试夹具。

两点例外：状态快照的**编码**不建模，但“清理不得丢失被依赖的状态”保留为 hazard；缓存实现不建模，但单写者可见次序保留。

## 5. `candidate legacy invariant`s & Human Decisions

以下事项未经拍板，不得写成既定约束：

| # | 事项 | 需要决定 |
|---|---|---|
| 1 | 第三方邀请豁免发送方服务器的签名校验（`0276c93`） | 是否作为随 room version 固定的协议约束接受，边界在哪里 |
| 2 | out-of-band membership 是房间状态之外的第二份成员记录 | 两者冲突时谁是权威，哪些动作允许只依据它 |
| 3 | 未公开的开关可阻止本地用户开启房间加密（`88121e8`，提交说明称为临时措施） | 是否纳入设计；若纳入，“用户可启用 E2EE”就不是无条件成立 |
| 4 | 出站 federation 才严格校验端口号，其他入口仍沿用宽松接受（`3dfc923`） | 这一历史兼容是否长期保留 |
| 5 | worker 滚动升级时的复制兼容立场（`5cc64d8`） | 混合版本运行是否属于故障模型 |
| 6 | 历史 room version 的旧鉴权与 state resolution 行为 | formalization 覆盖全部版本，还是只覆盖现行版本 |
| 7 | 出站地址阻断策略在移植层重新实现（`5ac318d`、`2c163ce`） | 是否作为服务端请求伪造防护列为安全需求 |
| 8 | partial state 下房间可先行使用 | 这段时间接受何种鉴权弱化 |
| 9 | `matrix-js-sdk` 及其密码学引擎不在勘探材料内，且客户端跟随其开发分支 | 按 `#external` 信任假设处理，还是补充仓库纳入 `SuD` |
| 10 | 目标描述中的“不可信 homeserver”威胁模型 | homeserver 可否伪造设备或身份；首次信任与未验证设备的默认策略需要给出需求原文 |

**尚未收录 `REQ-*`**：本轮没有通读总览文档或协议规范以摘录需求原文。进入 `ssot-requirement` 前需要补充来源，尤其是第 10 项。