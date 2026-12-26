# Element IM: inbound triage (`ssot:hotspot` + `ssot:reader`)

## 1. Hotspot Ranking & True-vs-False-Positive Split

**Baseline and method**
- `synapse` at `5c580eb`, `element-web` at `4825122`.
- I ran `ssot hotspots` on both repository roots and on their core subdirectories, then inspected key commits and structure.
- Both roles were done in this one session, with some targeted source reads beyond the `ssot-migrate` read list.
- Nothing in either repository was modified.

**Reliability caveat**
- Both clones are shallow: 78 and 49 non-merge commits.
- Each oldest visible commit (`3dfc923`, `aec4ccb`) appears to add the whole tree and is counted as a fix. This inflates every file by one commit and one fix.
- The counts below exclude it.
- "No churn" therefore says nothing about older history.

**Genuine `churn-hotspot`s**

| Rank | Area | Evidence after the boundary | What keeps breaking |
|---|---|---|---|
| 1 | Homeserver: federation ingress, membership handshakes, event authorization | about 11 commits, including `7632d3e`, `9235e9f`, `0276c93`, `6f0c63a`, `30802f9`, `58b1581`, `d54c020`, `5c580eb` | Forged or unauthorized membership accepted; signature checked on something other than what is processed; acknowledged events lost |
| 2 | Homeserver to client: membership and state convergence on sync | `6367e90`, `f972c06`, `6dfa482` (plus `e781912` on visibility) | Client view stays stale or sync fails after out-of-band leaves, partial joins or lagging workers |
| 3 | Client: untrusted widgets and integration manager (web and desktop) | `777c3e1`, `ae02705`, `e602329`, all tied to security advisories | Embedded third-party content gets permissions, device access or invite power without proper consent |
| 4 (conditional) | Homeserver: room-state storage and history purge | `1747d4b`, `5b30e5a`, `36f2cb3`, `e91bcd8` | Mostly storage-size tuning, but it rewrites authoritative state. Only reconstruction invariance matters |
| 5 (thin) | Homeserver: device publication ordering | `4606d3d` | A new device was announced before its keys were readable |

**Loci with little or no visible churn (kept because of their architecture)**
- State resolution has no commits after the boundary.
- Client session lifecycle and storage consistency have none either.
- Change-stream positioning, federation key verification and the key directory have very little.

**`feature-churn false positive`s**

| Area | Why it is not a formalization hotspot |
|---|---|
| Native dependency manifests, dependency bot, CI workflows | Build maintenance |
| Native database driver port (6 commits) | Implementation replacement; covered by conformance tests |
| Native federation client port | Mostly transport and TLS. Its address-policy part is kept as a minor hazard (H-14) |
| Container worker-configuration scripts, config schema, worker docs | Config and templates |
| User menu and status components, visual baselines, translations, layout and accessibility fixes | UI |
| Media metadata sanitizers (4 commits) | Format codecs |
| New-timeline read and scroll fixes, splash-screen race, flaky end-to-end tests | Real defects, but view-layer or test-only |
| Thread and server-notice cache invalidation | Performance-cache coherence |
| Identity-provider error handling, redirect scheme check | Input validation, enforceable by tests |

## 2. C4 Baseline & `SuD scoping`

**Primary `system` (proposed):** `element-im`, made of the Element client plus one operator's Matrix homeserver. The homeserver is in scope, but untrusted for message confidentiality and key authenticity. See D-1.

**Actors:** end user; homeserver operator or administrator.

**Containers and stores**

| Location | Element | Responsibility |
|---|---|---|
| User device | Web client (container) | UI, sync consumption, encryption orchestration, trust prompts, widget hosting, background request handling for media |
| User device | Desktop host (container) | Privileged native shell around the web client: platform secrets, device permissions, local search |
| User device | Device crypto store | Authoritative for this device's private identity and message keys |
| User device | Session credential store | Login identity and tokens |
| User device | Sync cache | Rebuildable copy of server data |
| User device | Desktop search index | Local index derived from decrypted content |
| Operator | Homeserver main process (container) | Core runtime; a single process by default |
| Operator | Worker processes (optional) | Same codebase split by role: event writers, sync readers, federation sender, pusher, media, background tasks |
| Operator | Replication relay | Notifies processes of new facts and caches; not a source of truth |
| Operator | Homeserver database | Authoritative for the event graph, room state, membership, accounts, public keys, encrypted key backups, to-device queue |
| Operator | Media store | Uploaded and cached remote media |

**Unexpanded-monolith guard.** Do not leave the two core containers as black boxes at component level later.
- *Homeserver:* federation ingress; authorization and state resolution; event persistence and change streams; membership handshakes; device and key directory; client sync and visibility; federation egress; authentication. Merge everything else.
- *Web client:* session lifecycle; crypto orchestration and trust policy; widget and integration mediation; merged UI.

**External systems**
- Remote homeservers and key notary servers
- The user's other devices and clients (peers for verification and key or secret sharing)
- Delegated authentication and single sign-on providers
- Identity server, mail, push gateway
- Application services and bridges
- Widgets, integration manager, real-time call backends, relay servers
- Policy server, well-known discovery

**Trust boundaries**

| ID | Boundary | Rule |
|---|---|---|
| TB-1 | Client device to homeserver | The server routes and stores, but must not be able to read content or silently add recipients |
| TB-2 | Homeserver to remote homeservers | Every inbound claim is untrusted until signature and authorization checks pass; outbound destinations are attacker-influenced |
| TB-3 | Client to widgets and integration manager | Untrusted embedded content. In-process client modules are trusted, a different category |
| TB-4 | Desktop renderer to desktop host | Privilege boundary |
| TB-5 | Application services to homeserver | Highly privileged within their namespaces |
| TB-6 | Unauthenticated public surfaces (for example, QR-login rendezvous) | Anonymous input |
| TB-7 | Inter-process replication network | Assumed private; unencrypted, and unauthenticated unless configured |

**Scope gap.** The client's cryptographic engine and protocol SDK are external dependencies, not in either repository. The manifest tracks the SDK's development branch. The client-side E2EE invariants can only be partly assessed here (D-2).

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

Listed in proposed `ssot-iterate` priority order. "Hotspot" means a commit supports it; "locus" means it rests on architecture alone and is unproven.

| # | Locus (class) | Falsifiable hazard (violation = defect) | Basis |
|---|---|---|---|
| H-01 | Event authorization (`value algebra`) | An event rejected by the room's rules on one entry path (local creation, federation receipt, join, invite or knock handshake, third-party invite) is accepted on another | Hotspot |
| H-02 | Signature to processing (`fault/concurrency boundary`) | The content a signature covers, or is exempted from covering, differs from what is authorized, stored and sent, including redacted copies | Hotspot |
| H-03 | Batch ingestion (boundary) | An event depending on a rejected event is accepted because both arrived in one batch | Hotspot |
| H-04 | Out-of-band membership (`source-of-truth store`) | A membership record received outside room state grants access that room state denies, or blocks or hides a pending invite | Hotspot |
| H-05 | Inbound delivery across remote join and restart (boundary) | An event acknowledged to the sender is never processed, because of which process received it or a crash | Hotspot (join); locus (crash) |
| H-06 | Change streams across multiple writers (boundary) | A consumer's position moves past a fact not yet durable or visible, so it is permanently missed, including after restart | Locus |
| H-07 | Client state convergence (boundary) | After incremental sync, the client's membership and state differ permanently from the server's | Hotspot |
| H-08 | State resolution (`value algebra`) | The same event set yields different room state depending on arrival order, process or implementation | Locus |
| H-09 | Room-state persistence (`source-of-truth store`) | Compaction, purge or version rollback changes the state reconstructed for a retained event | Hotspot (conditional) |
| H-10 | Device and key directory (store and algebra) | A device change is observable before its keys; a one-time key is issued twice; an identity key is replaced without required authorization; a weaker key backup overwrites a stronger one | Hotspot (ordering); locus (rest) |
| H-11 | Recipient selection and history sharing (boundary) | A server-injected device, identity change or visibility change widens who receives keys without the trust policy or the user's consent | Locus, TB-1 |
| H-12 | Widget and integration permissions (boundary) | Content exercises a capability without consent, or keeps it after the identity it was granted to changes | Hotspot |
| H-13 | Client key and session lifecycle (store, boundary) | A suspended instance writes crypto state after another takes over; a partly evicted device reuses its identity; logout leaves secrets behind or a late cleanup erases a new session | Locus |
| H-14 | Outbound destination policy (`value algebra`) | An address refused by policy is contacted, or the old and new implementations decide differently | Thin hotspot |

**Why C4 and ordinary compilation are not enough:** these are cross-path equivalence, ordering, interleaving or recovery properties. Type checks and a structure diagram cannot state or refute them.

**Watch only:** application-service delivery recovery (`648653a`). The commit notes a further, separate recovery problem still open.

**Shared `value algebra` leads for `ssot-judge`:**
- event authorization, parameterized by room version
- state resolution
- history visibility, used on both server and client
- key-backup precedence
- device trust classification

## 4. Peripheral Noise Elimination List

These stay in implementation code and are not to be formalized.

**Client**
- Component library, menus, room list, spaces, timeline virtualization and scroll or reveal behaviour
- Themes, styling, translations, accessibility, visual and end-to-end test fixtures
- Media viewers, metadata sanitizers, URL previews, composer, search UI, emoji, location and map UI
- Settings screens and developer tools (the trust decisions behind them stay under H-11 and H-13)
- Desktop window, tray, updater, packaging and signing
- Analytics, crash and log reporting
- Module and plugin plumbing, shared utilities

**Homeserver**
- Database driver and query planning, indexes, background migrations, caching
- Native-extension porting, async runtime bridging and cancellation, serialization and canonical-encoding codecs
- Ordinary endpoints: profiles, directory, tags, account data, presence, typing, search, user directory, statistics, reports
- Push-rule evaluation performance, thread aggregations, server notices
- Media thumbnailing and storage adapters
- Admin API, configuration loading and schema, metrics, tracing, logging
- Container, packaging and CI scripts; load and benchmark tools

Sensitive data handling in logs and reports remains an ordinary security review topic.

## 5. `candidate legacy invariant`s & Human Decisions

None of these should be written as a requirement, or dropped, without your decision.

**Scope decisions**

| ID | Decision needed | Options and recommendation |
|---|---|---|
| D-1 | System boundary | (a) One system with client and homeserver, homeserver marked untrusted; recommended because the sync and membership defects span both. (b) Two systems with the Matrix protocol as the contract, since each works with third-party counterparts |
| D-2 | Client crypto engine | (a) Add the SDK and crypto repositories to triage; needed if H-10, H-11 and H-13 must be verified on the client. (b) Treat their guarantees as explicit `domain assumption`s |
| D-3 | Operator deployment profile | Single process only, or multiple workers. This decides how much of H-05 and H-06 is in scope |

**Candidate legacy invariants**

| ID | Observed behaviour | Question for you |
|---|---|---|
| L-1 | Server-published discovery settings can force newly created rooms to be unencrypted | Is this downgrade by an untrusted server intended? |
| L-2 | An undocumented, temporary server option blocks local users from enabling encryption | Permanent rule or a stopgap to leave out? |
| L-3 | By default, unverified devices still receive keys; excluding them is experimental and opt-in | What is the required trust floor? |
| L-4 | Inviting shares encrypted history based on room history visibility; missing visibility counts as shared | Is sharing by default acceptable? |
| L-5 | If the platform cannot create a protection key, session tokens are stored unencrypted | Accepted fallback or must fail closed? |
| L-6 | First-time identity setup, and application services, can set or replace signing identity without fresh re-authentication | Confirm the exemption set |
| L-7 | During a partial-state join, authorization is approximate and one rejection stage is skipped until resync | What may users see or do in that window? |
| L-8 | Only one client instance is active per browser profile; a newer one takes over | Is this a product guarantee? |
| L-9 | Mixed-version workers may cause temporary failures, but no lasting damage | Confirm that as the recovery guarantee |
| L-10 | Rolling back past the new state storage format is tolerated, at the cost of storage growth | Which rollback guarantees must hold? |
| L-11 | Deactivated users can no longer be invited, including by remote servers | Intended rule? It reveals account status to inviters |
| L-12 | Replication traffic relies on network isolation; authentication is optional | Accept as a `domain assumption`? |