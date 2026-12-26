# Element IM — Inbound Triage Report (`ssot:hotspot` + `ssot:reader`)

Baseline: `element-web` @ `4825122`, `synapse` @ `5c580eb`. Both checkouts were still clean afterwards. I ran both stages myself. I deleted the two temporary JSON outputs I wrote outside the repositories.

## 1. Hotspot Ranking & True-vs-False-Positive Split

**Evidence limits**
- Both clones are shallow: `element-web` covers 2026-12-16 to 12-23, and `synapse` covers 11-26 to 12-23.
- The oldest commit in each (`aec4ccb`, `3dfc923`) appears to add the whole tree and is classed as a fix. This inflates the tool's per-file counts, so the counts below are non-merge commits after that boundary.
- Line churn came back as zero everywhere, so it carries no signal.
- The fix classifier misses some security fixes (for example `30802f9`, `7632d3e`). I read commit messages rather than relying on it. I did not independently open the linked issues or PRs.

**Genuine hotspots and loci, ranked**

| # | Area | Evidence | Why it is architectural |
|---|---|---|---|
| 1 | Inbound federation admission and authorization (Synapse) | Federation handler 5 commits, federation server 3; `30802f9`, `9235e9f`, `6f0c63a`, `7632d3e`, `0276c93` | An untrusted remote server could get forged or unauthorized events accepted |
| 2 | Membership lifecycle: out-of-band invites and leaves, partial join | Room membership 3 commits; `7632d3e`, `d54c020`, `6367e90`, `6dfa482`, `f972c06`, `58b1581`, `5c580eb` | Membership truth is split between room state and local-only knowledge |
| 3 | Persisting before announcing; freshness of derived views | `4606d3d`, `6dfa482`, `9f361a7`, `aaab456`, `ff7a0ae` | Readers on other processes can observe an announcement before the facts it refers to |
| 4 | Client widget consent and capability boundary | `777c3e1`, `ae02705`, `e602329` (published security advisories) | Third-party embedded code acts with the user's authority |
| 5 | Room state storage and history purge | `5b30e5a`, `36f2cb3`, `1747d4b` | Source of truth; storage optimization and purge interact |
| 6 | Cancellation across the two server runtimes | `741878d`, `f5de0a9` | A cancelled caller could continue while its durable work is still running |
| 7 | Outbound federation destination policy | Federation client 4 commits; `5ac318d`, `2c163ce` | Trust boundary. The recent activity is mostly a port, so the signal is weaker |

**Loci with little or no recent churn (kept on architectural grounds)**
- State resolution and event authorization rules.
- Device keys, cross-signing and key backup.
- To-device delivery.
- Update-stream ordering across multiple writers.
- Client crypto state, recovery and dehydrated-device lifecycle (`f77f44d`, `d4b7993`).

**`feature-churn false positive`s**
- Dependency, toolchain and CI updates, including the top-ranked Rust manifest.
- Worker container launch scripts, deployment docs and configuration schema.
- The new Rust database backend (driver adaptation and round-trip tuning). Revisit it if it starts changing transaction outcomes.
- End-to-end test flakiness, translations and visual snapshots.
- User status menu, space panel alignment and accessibility fixes.
- Media metadata stripping (per-format codecs; see the human decision in §5).
- The new timeline (virtualization, room intro, unread handling) and the splash screen startup race.
- Event validation speed-up and re-serialization avoidance.

## 2. C4 Baseline & `SuD scoping`

**Primary `system`:** Element IM, meaning the client plus the homeserver we operate. Neither the client's modules nor Synapse's worker option should replace it as the subject.

**Actors:** end user, server operator.

**Containers**

| Container / store | Technology | Responsibility |
|---|---|---|
| Web client | Browser application with background workers | Conversation experience; drives encryption, verification and recovery; mediates authenticated media |
| Desktop shell (optional) | Electron | Hosts the web client; platform secrets, updates, permissions, local encrypted search |
| Client crypto store | Browser persistent storage | Device identity and conversation key material |
| Client session and sync store | Browser persistent storage | Session credentials and recoverable sync cache |
| Desktop local store and search index | Local files | Desktop settings, protected secrets, search index |
| Homeserver | Python and Rust service | Client and federation interfaces, room authority, key directory, delivery |
| Homeserver workers (optional) | Same service, separate processes | Scaled request handling and designated stream writing |
| Inter-process channel (only with workers) | Redis | Relays update and invalidation notices; not a source of truth |
| Homeserver database | Relational database | Events, room state, accounts, device keys, pending deliveries |
| Media store | File or object storage | Local uploads and cached remote media |

The homeserver is a monolith holding several core loci, so it must not remain a black box. A later `component` view should separate federation admission, room authority, key and device directory, and delivery/sync, and group the rest coarsely. This triage does not create that view.

**External `system`s**
- Remote homeservers.
- Trusted key notary.
- Identity server.
- Identity provider or delegated authentication service.
- Application services and bridges.
- Room policy server.
- Push gateway and mail relay.
- Integration manager and widget origins.
- Conferencing and relay services.
- URL preview targets.

**Trust boundaries**
- **Client ↔ own homeserver:** the server is untrusted for message plaintext and for claims about device or user identity.
- **Homeserver ↔ remote homeservers:** every inbound event, state claim and membership claim is adversarial.
- **Client ↔ widgets, integration managers, loadable modules, decrypted attachments:** widgets and attachments are isolated content. Modules load into the client itself, so whoever configures them is fully trusted.
- **Homeserver ↔ its workers and channel:** a private trusted zone that must not be publicly reachable.

**Outside these checkouts:** the Matrix JS SDK and the cryptographic engine beneath it are dependencies whose source I did not see. The client integrates them, but the encryption protocol and much of the sync and key-sharing behavior live there. No claim about their correctness can rest on this triage.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

These are candidates to test, not confirmed defects.

**`source-of-truth store`s**

| Locus | Candidate hazard |
|---|---|
| Event graph and room state | A rejected event, or anything depending on it, influences accepted state |
| Event graph and room state | Purging history removes or alters state still needed by a retained event |
| Membership, including out-of-band | A local user joins a restricted room using an invite the room never authorized |
| Membership, including out-of-band | A user's latest membership differs between sync, forget and join decisions |
| Device and key directory | A device is announced before its keys are readable, and a peer treats its stale view as current |
| Client crypto state | A crash during recovery or device activation leaves the user told history is recoverable when it is not |

**Stateless `value algebra`** (theory clues only; `ssot-judge` decides)

| Algebra | Candidate hazard |
|---|---|
| State resolution | Two servers holding the same event graph derive different room state, depending on arrival or input order |
| Event authorization | The same event and authorizing state yield different verdicts on the local-create, inbound and join paths |
| Signature, hash and redaction | What was signed or verified differs from what is authorized, stored or sent |
| History visibility | Client and federation paths disclose different events to an equally entitled party |

**`fault/concurrency boundary`s**

| Boundary | Candidate hazard |
|---|---|
| Room join in progress | An event acknowledged to the sender during the join is permanently lost |
| Partial state resolving | Provisional membership or authorization is never corrected for some reader or recipient |
| Crash between durable write and notification | A durable fact is never announced, or an announcement precedes the fact |
| Multiple stream writers | A reader advances past a position while an earlier fact is still to appear |
| Cancellation across runtimes | The caller proceeds as if work stopped while it later takes effect |
| Server boundary (outbound) | Redirection or name resolution reaches a destination the operator's policy forbids |
| Client trust boundary | Conversation keys reach a device that the active trust policy excludes |
| Widget boundary | A widget sends, reads, invites or captures media without consent for that widget and room |

**Suggested `ssot-iterate` queue** (all paths relative to each repository)
1. Federation admission plus authorization: `synapse/{federation,handlers,events}`, `synapse/event_auth.py`.
2. Membership and partial join: membership and federation handlers, `synapse/storage`.
3. State resolution: `synapse/state`.
4. Device and key distribution across both repositories: server key and device handlers; client `apps/web/src/device-listener` and security setup.
5. Persistence, notification and stream ordering: `synapse/{storage,replication}`.
6. Widget consent: `apps/web/src/stores/widgets`.
7. State purge, cancellation and outbound destination policy.

## 4. Peripheral Noise Elimination List

These stay in implementation code and are not to be formalized.

**`element-web`**
- UI components, view models, shared components, theming, layout, accessibility.
- Timeline rendering and virtualization, room list presentation, local echo display.
- Composer, markdown, emoji, autocomplete, slash commands, keyboard handling.
- Translations, analytics, error reporting, performance metrics.
- Media thumbnails, placeholders, playback, metadata-stripping codecs.
- Desktop tray, menus, badges, window state, spellcheck, auto-launch.
- Packaging, build, container images, test harnesses, storybook.

**`synapse`**
- Request parsing, routing and response shaping; event format schema validation.
- Query tuning, caches, background data migrations, the database driver adapter.
- Thumbnailing and URL preview parsing.
- Presence, typing, receipts presentation, user directory, public room list, statistics.
- Push and email templates, server notices, consent pages.
- Admin interfaces, configuration loading, logging, metrics, tracing.
- Container and worker orchestration scripts, dependency manifests, test suites.

Media authorization, retention expiry and login or session revocation are not dismissed as noise. They stay at C4 level until a requirement or concrete hazard admits them.

## 5. `candidate legacy invariant`s & Human Decisions

| # | Observed constraint or compromise | Decision needed |
|---|---|---|
| 1 | With partial join, a server admits events using best-effort, incomplete room state | Is temporary under-enforcement acceptable, and what must be corrected afterwards? |
| 2 | Invites and leaves for rooms the server is not in exist outside room state | Which takes precedence when the two disagree? |
| 3 | Third-party invites are exempt from the usual sender-server signature check | Confirm the exemption's exact intended scope |
| 4 | Deactivated users now cannot be invited, locally or over federation (`5c580eb`) | Is this a product guarantee or a local mitigation? |
| 5 | An undocumented, self-described temporary option blocks users from setting up encryption in rooms (`88121e8`) | Keep, remove or specify it? |
| 6 | Deployments can disable or default off encryption; the server may force it on | What is the guaranteed precedence, and what happens to existing rooms? |
| 7 | Client verification is mandatory by default but configurable; recovery is encouraged, not required | Is possible loss of history accepted behavior? |
| 8 | Each update stream has a single writer unless stated otherwise; changing some writer sets requires restarting all instances | Is this a supported operating contract? |
| 9 | A writer that never finishes its work can stall stream progress for readers | Accepted availability limit, or a hazard to remove? |
| 10 | Retention expiry hides messages before physical deletion, and does not apply to room state | What deletion promise is made to users? |
| 11 | Unauthenticated sign-in rendezvous sessions are capacity-bounded and can evict older ones (`9d53858`) | Is interrupting an in-progress sign-in acceptable? |
| 12 | Media storage requires a case-sensitive filesystem (`2c2045f`) | Deployment requirement, or a defect to fix? |
| 13 | The client has a guard around running multiple instances of one session (seen by component name only) | Is single-active-instance a required guarantee? |
| 14 | Metadata stripping covers a growing list of media formats and is described in the labs documentation | What privacy promise applies to unsupported formats? |

**Scoping questions to settle before the next stage**
- **SuD boundary:** one system covering client and homeserver (recommended above), or two separately modeled systems that treat each other as external.
- **Topology:** single-process homeserver or worker deployment as the reference design. The stream and notification hazards are broader with workers.
- **Dependencies:** whether to add the Matrix JS SDK and cryptographic engine sources. Without them, end-to-end key-handling hazards can only be stated at the integration boundary.
- **History:** whether to deepen both clones and rerun the hotspot analysis before fixing the queue order.