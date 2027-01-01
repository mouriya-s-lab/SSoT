# Inbound triage report: Element IM (`element-im`)

**Basis and limits**
- This covers `synapse` at `5c580eb` and `element-web` at `4825122`, both shallow clones. `ssot hotspots` counted 78 and 49 commits.
- In Synapse, the clone-boundary commit `3dfc923` imports the whole tree and adds one "fix" to every older file. Discount its counts accordingly.
- Client cryptography lives in the `matrix-js-sdk` dependency, which is outside both repos. Client-side E2EE claims below cover only how `element-web` configures and calls it.
- I wrote no files. This is static and history inspection only; no hazard has been reproduced.
- I did the hotspot and reader roles myself, without isolated subagents, and read some source to do it.

## 1. Hotspot ranking and true/false-positive split

### Genuine architectural hotspots

| Rank | Cluster | Evidence | What goes wrong |
|---|---|---|---|
| 1 | Federation inbound authorization and local signing (Synapse) | `30802f9`, `6f0c63a`, `9235e9f`, `0276c93`, `7632d3e` (five security advisories) | Remote servers could forge events or invites, bypass room rules, get arbitrary events signed as local users, or get users into private rooms |
| 2 | Membership known outside room state vs. resolved room state | `7632d3e`, `d54c020`, `6367e90`, `6dfa482`, `5c580eb` (a hardening feature) | The two views of one user's membership disagree |
| 3 | Multi-process freshness and ordering | `58b1581`, `6dfa482`, `9f361a7`, `ff7a0ae`, `aaab456`, `f972c06`, `4606d3d` | Acknowledged events are dropped, readers see stale views, or a device is announced before its keys exist |
| 4 | Widget and integration-manager authority (client) | `777c3e1`, `ae02705`, `e602329` (private advisories) | Embedded third-party content gets capabilities, media access or invites without adequate user consent |

- Cluster 4 has few commits but is security-significant. Frequency alone would miss it.
- Recovery and dehydrated-device flows (`d4b7993`, `f77f44d`) are an architectural locus, but the history shows refactoring and feature work rather than repeated fixes.

### Feature-churn false positives
- **Synapse dependency and build churn:** the root ranking is led by the Rust manifest, followed by dependency-bot config, changelogs and worker container scripts.
- **Rust federation client port** (`5ac318d`, `850d8c6`, `2c163ce`, `a958145`): mostly a language migration. The outbound address policy it carries remains a locus (L8).
- **Rust database backend** (`72a2d2b` through `e96029d`): driver porting.
- **Cancellation bridging** (`741878d`, `f5de0a9`): a language-boundary implementation concern.
- **State storage compaction** (`36f2cb3`, `1747d4b`, `5b30e5a`): space optimization. Its location is a locus (L3); the delta layout is not a target.
- **Client:** translation strings, user-menu and status visuals, timeline UI, EXIF sanitizers (codec work; see D6), content-security-policy config and dependency bumps.
- **Borderline:** the startup splash race (`8083d50`) and the experimental-timeline read-receipt fix (`a466880`) are real ordering bugs. They stay in code and tests unless they recur.

## 2. C4 baseline and SuD scoping

**System under design:** `Element IM`, meaning the homeserver and client that this organization ships. Appservices, widgets, modules and integration managers are extensions and must not become the anchor (`scope inversion`).

**Actors:** end user and homeserver operator.

**External systems**
- Remote homeservers (mutually untrusted)
- Delegated authentication or SSO provider
- Identity server
- Push gateway
- Application services and bridges
- Widgets and integration manager
- Real-time call service and TURN
- Policy server

**Containers and stores**

| Element | Kind | Responsibility |
|---|---|---|
| Client application (browser) | container | User intent, encryption policy, verification and recovery, widget consent; embeds the SDK cryptography |
| Client service worker | container | Mediates authenticated media retrieval (confirm at iteration) |
| Desktop shell | container | Hosts the client; owns OS permissions and platform secrets |
| Client key and session store | store | Device identity, message keys and session credentials |
| Desktop search index | store | Searchable copy of decrypted content |
| Homeserver (main and worker processes) | container | Client and federation APIs, authorization, state resolution, fan-out |
| Replication relay (Redis) | container | Carries change notifications between processes and also serves as a shared cache; not authoritative |
| Homeserver database | store | Events, room state, membership, devices, public keys, encrypted key backups, delivery queues |
| Media storage | store | Uploaded and cached remote media |

- **Monolith warning:** the homeserver process is where most loci sit. It stays one container in the baseline, but it must be expanded into a few coarse components at iteration time, not mirrored from the directory tree.
- **Worker roles:** these are deployment variants of one container, not separate containers.

**Trust boundaries**
1. **Client to its own homeserver.** For confidentiality and key or device authenticity the homeserver is untrusted, even though it is inside the system.
2. **Homeserver to remote homeservers.** Every inbound event, key and claim is adversarial.
3. **Client to widgets and integration manager.** Third-party code running next to an authenticated session.
4. **Homeserver outbound network.** Remote names can steer requests toward internal addresses.
5. **Client device local storage.** Shared between tabs and readable by whoever controls the device profile.

**Open boundary choice:** model one system, or client and homeserver as two peer systems. I recommend one, with the untrusted homeserver shown as a deployment trust zone. The two-system option suits a design where the client must work against any third-party homeserver, which you should confirm.

## 3. Core loci and candidate falsifiable hazards

| ID | Locus (class) | Candidate hazard: must never happen | Why C4 and compilation miss it |
|---|---|---|---|
| L1 | Event authorization and signing (value algebra, trust boundary) | An event is accepted although it depends on a rejected one; or the signed content differs from the content checked and sent; or an exemption is decided on a different form of the event than the one authorized | Depends on values and room versions. Evidenced by cluster 1 |
| L2 | State resolution (value algebra) | Two servers with the same event graph reach different current state, or a result depends on arrival order | A cross-server property. Architectural candidate, not evidenced as churn here |
| L3 | Room event graph, state and membership (source-of-truth store) | An invite held outside room state grants entry the room never authorized; a user loses a pending invite or knock by forgetting; history cleanup removes state still needed | Two legitimate views diverge over time |
| L4 | Partial-state join (fault and concurrency boundary) | An event received during a join is acknowledged and then lost; or clients are never told that the room's state has completed | Needs interleaving of processes. Evidenced |
| L5 | Persist, announce, invalidate across processes (fault and concurrency boundary) | A change is announced before it is readable, or a reader stays stale indefinitely after a change or crash | Correct calls in the wrong order. Evidenced |
| L6 | Device lists, cross-signing and one-time keys (store, trust boundary) | One single-use key is issued to two claimants; a device list update is lost, so a sender keeps encrypting to a removed device or misses a new one | Concurrency and federation delivery |
| L7 | Client key-sharing and encryption policy (trust boundary) | A homeserver-injected device or changed identity receives new message keys without the policy in force being met; or history keys are shared with someone not entitled to them | A policy property spanning server data and the SDK. Invitations and joins here opt into encrypted history sharing |
| L8 | Outbound destination policy (trust boundary) | A remote-controlled name reaches a forbidden internal address, including after redirection or re-resolution | Depends on runtime values |
| L9 | Widget and integration authority (trust boundary) | Embedded content acts for the user beyond what was approved, or approval carries over to a different widget, room or user | Consent scope is semantic. Evidenced |
| L10 | Key backup and recovery (store, fault boundary) | An interrupted setup or reset leaves the user believing history is recoverable when it is not; keys go to a superseded backup | Multi-step flow across client and server |
| L11 | Single active client session (concurrency boundary) | Two instances mutate the same device's cryptographic state at once, including after one stalls and resumes | Timing-dependent; lease-style exclusion |
| L12 | Outbound federation delivery (fault boundary) | After restart or a long remote outage, events or to-device messages are silently lost or never caught up | Crash and recovery interleaving |

**Suggested `ssot-iterate` order**
1. L1 and L3
2. L4 and L5
3. L6 and L7
4. L9
5. L2, L10 and L12
6. L8 and L11

**Theory candidates:** authorization rules, state resolution and the key or identity trust value rules. `ssot-judge` should decide each one; none is admitted yet.

## 4. Peripheral noise elimination list

These stay in implementation code and should not be formalized.

**Homeserver**
- Database drivers, language-port shims, cancellation bridging, query tuning, indexes, caches as a mechanism, background migrations, state delta compaction
- Wire parsing, serialization and TLS library choice
- Media thumbnailing, URL previews and storage provider adapters
- Search, user directory, room statistics, admin APIs, reports, consent pages, email and templates
- Profiles, presence, typing, aliases and room listing, and ordinary account CRUD (unless a requirement raises one)
- Configuration, logging, metrics, tracing, worker routing scripts, container and distribution packaging, test harnesses

**Client**
- Components, view models, styling, visual baselines, accessibility, themes, translations
- Composer, editor, markdown and link handling, emoji, timeline virtualization
- Media sanitizers and playback, audio and image workers
- Analytics, crash reporting, updater, tray, window management, spellcheck
- Build tooling, lint plugins, shared test utilities, example modules
- Cryptographic primitives and ratchets (external SDK; state them as domain assumptions)

## 5. Candidate legacy invariants and human decisions

| ID | Observable behavior | Decision needed |
|---|---|---|
| D1 | The homeserver's discovery configuration can force the client to create rooms without encryption and block enabling it | Is this intended operator authority despite the untrusted-homeserver model? What must the user be told? |
| D2 | By default, message keys go to all of a user's devices, including unverified or unsigned ones. Excluding insecure devices is an opt-in experimental setting | Is this a usability compromise or the intended guarantee? The code notes that a stricter treatment of verified-user problems is still pending |
| D3 | A "strict encryption" preference (never send to unverified sessions) is still defined, but I found no code that applies it | Confirm whether it is dead, handled elsewhere or a defect. Do not assume it protects anything |
| D4 | An undocumented server option stops local users from enabling encryption; its commit calls it a temporary stop-gap | Is it a lasting product constraint? How does it compose with client defaults and remote users? |
| D5 | Encrypted history is shared on invite and accepted on join. Newly created private rooms and DMs default to history visible from invitation | Which history may a newcomer decrypt, and what applies to rooms changed later? |
| D6 | Metadata stripping from uploads is being added format by format, as an experimental feature | Is it a privacy guarantee or best effort? What about unsupported formats? |
| D7 | Deactivated local users are refused invites, including over federation | Keep as policy? It discloses account status to inviters, and existing stuck invites need a rule |
| D8 | Workers require a shared production-grade database, and the project documents a replication compatibility stance for rolling upgrades | Which mixed-version and deployment guarantees are contractual? |
| D9 | During a partial-state join, users interact before full state is known | Which actions may be provisional, and what happens to those later found unauthorized? |
| D10 | State storage must stay readable by existing tools and older versions during upgrade and rollback | Is this compatibility promise still binding? |
| D11 | Authorization behavior differs by room version, with signature exemptions for third-party invites | Which versions are in scope, and are the exemptions required compatibility? |
| D12 | An operator can control a server's rooms and metadata, and application services can act with delegated identity, sometimes skipping interactive confirmation | State the accepted trust in operators and application services explicitly |

**Next step:** settle D1 to D3 and the one-versus-two-system boundary first, since they decide what the E2EE hazards in L6 and L7 are allowed to assume. Then write the `index` and container views, and record global requirements with `ssot-requirement`.