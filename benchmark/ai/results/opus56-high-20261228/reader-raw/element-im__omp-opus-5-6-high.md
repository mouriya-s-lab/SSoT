# Element IM: SSoT Inbound Triage Report

**Evidence labels**
- **[H]**: confirmed by a fix commit, issue or security advisory.
- **[S]**: read from the current structure or project docs; no incident found.
- **[I]**: inference.

## 1. Hotspot Ranking & True-vs-False-Positive Split

**Limits of the churn signal**
- Both repositories are shallow clones. `element-web` covers 16–23 December 2026 (49 commits, 14 flagged as fixes). `synapse` covers 26 November–23 December 2026 (78 commits, 40 flagged as fixes).
- Line churn reads zero throughout, so ranking uses commit and fix counts only. Counts below exclude the clone-boundary commit, which touches every file.
- Root rankings are dominated by dependency manifests, translations, visual baselines and container scripts. I re-ran the tool on core subdirectories.
- The fix flag misses important work. The widget-approval hardening, which closes four advisories, is not counted as a fix.
- Low churn here does not mean stable. State resolution and worker replication show no commits in the window and qualify only as architectural loci.

### Genuine `churn-hotspot`s

| Rank | Hotspot (commits/fixes) | What keeps being repaired | Trace |
|---|---|---|---|
| 1 | **Federated event admission and signing**: `handlers/federation` (5/2), `federation/federation_server` (3/1), `events/builder` (2/1), `crypto/event_signing` (1/0). The first two changed together in 3 commits. | A remote server gets this server to sign, accept or rely on something it never authorised. | `30802f9`, `9235e9f`, `0276c93`, `6f0c63a`; four critical advisories [H] |
| 2 | **Membership outside the room graph**: `handlers/room_member` (3/2), `handlers/event_auth` (1/1), `handlers/sync` (1/1) | Invites, knocks and rejections received before joining disagree with room state. | `7632d3e` (critical advisory), `d54c020` (#20501), `6367e90` (#20438), `5c580eb` (#20687) [H] |
| 3 | **Third-party content authority in the client**: widget approval stores (1/0), integration-manager messaging | Approval followed an identity the attacker could choose, or was writable by the homeserver. | `777c3e1` (four advisories), `e602329` (critical), `ae02705` (high) [H] |
| 4 | **Join and partial-state transition**: `handlers/federation`, sliding sync (1/1) | Events are lost during a join, or clients never learn that full state arrived. | `58b1581` (#20383), `f972c06` (#20484) [H] |
| 5 | **Device and key publication**: `handlers/device` (1/1) | A device is announced before its keys can be fetched. | `4606d3d` (#20585, issue #20563) [H] |
| 6 | **Application-service delivery recovery**: `appservice/scheduler` (1/1) | One failed delivery before startup completes strands other services. | `648653a` (#20458); related stall in #20342 [H] |

**Borderline:** client recovery flow (`SecurityManager` 2/1, `MatrixChat` 2/1). These commits mostly remove old dialogs and fix a startup display race. The locus matters, but this churn does not prove a cryptographic fault.

### `feature-churn false positive`s

| Area | Why it is excluded |
|---|---|
| Translations (6/2), user menu and status views, visual baselines, space-panel alignment | UI, copy and CSS |
| New room timeline view model (2/1) | Experimental UI: scrolling and read-marker display |
| Media metadata stripping (4/0) | File-format parsers; privacy-relevant but locally testable |
| Rust PostgreSQL backend (5/0 on its busiest file) | Driver port and round-trip tuning |
| Rust federation client (4/4) | Transport port, not yet wired in at the commits inspected |
| Rust/Python cancellation bridge (2/2) | Runtime plumbing |
| Room-state storage compaction (3/0) | Storage efficiency. One residual invariant is kept as L3-c. |
| Dependency manifests (11/8), container worker scripts (4/4), CI, changelog, configuration schema | Build, release and configuration |

## 2. C4 Baseline & `SuD scoping`

**Primary `system`: Element IM**, comprising the Element client and the Synapse homeserver. Widgets, bridges, modules and the call backend must not become the subject; that would be `scope inversion`.

### Containers and stores

| Element | Kind | Responsibility |
|---|---|---|
| Element Web | container | Browser client: session, encryption, trust display, rooms, widget hosting |
| Element Desktop shell | container | Hosts the web client; mediates operating-system access and local encrypted search |
| Homeserver main process | container | Default owner of all server duties; coordinates background work |
| Homeserver workers | container | Optional separate processes for requests, event persistence, federation sending, media and push |
| Replication relay | container | Tells server processes about newly committed facts |
| Client session and crypto store | store | Device identity, session secrets, room keys |
| Desktop search index | store | Local searchable copy of decrypted messages |
| Homeserver database | store | Room graph, room state, accounts, device directory, encrypted key backup, pending deliveries |
| Media store | store | Uploaded and cached media |

### Avoiding an `unexpanded monolith black-box`

Two containers need a coarse component view, not a directory mirror.

- **Homeserver:**
  - federation ingress and egress
  - event admission and authorisation
  - state resolution and persistence
  - device and key directory
  - device-to-device delivery
  - client sync projection
  - one merged "peripheral services" box
- **Element Web:**
  - session lifecycle
  - bundled crypto engine
  - trust and recovery supervisor
  - third-party content gateway
  - one merged "user interface" box

The crypto engine is an external dependency whose source is not in either repository. It runs inside Element Web, so it is not an external system. Its guarantees must be stated as assumptions.

### Actors and external systems

- **Actors:** user, room moderator, homeserver administrator.
- **External systems:**
  - remote Matrix homeservers
  - identity provider or delegated authentication service
  - identity server
  - room policy server
  - application services and bridges
  - integration manager and widgets
  - push gateway and email
  - call media backend

### Trust boundaries

| Boundary | Trusted for | Not trusted for |
|---|---|---|
| Client ↔ its own homeserver | Routing, storage, availability | Plaintext, device authenticity, granting consent for the user |
| Homeserver ↔ remote homeserver | Statements about its own users, when signed | Anything about other servers' users, or room authority |
| Client ↔ widget or integration manager | Only what the user approved | Identity claims, silent invites, device access |
| Homeserver process ↔ homeserver process | Mutually trusted | Simultaneous progress; each can crash or lag alone |
| Browser tab ↔ browser tab | Same user and storage | Safe concurrent use of one cryptographic identity |
| Homeserver ↔ application service | Its registered scope | Availability |

**Deployment view:** user device, homeserver cluster, remote federation and third-party content are separate nodes. Everything except the cluster is untrusted from the homeserver's side. From the client's side, the homeserver is untrusted too.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

C4 can show that these parts are connected, and compilers can check data shapes. Neither detects wrong authority, wrong order or loss after a crash. The carrier column is a suggestion for `ssot-judge`.

### Priority A: formalise first

| ID | Locus and class | Falsifiable hazards | Carrier |
|---|---|---|---|
| **L1** | **Event signing and admission**: trust-domain `fault/concurrency boundary` | **a.** The server signs content that differs from what it validated, or that a remote server supplied beyond the permitted template. [H]<br>**b.** An event skips the sender-signature check through an exemption, then is stored in a form that no longer qualifies for it. [H]<br>**c.** An event is accepted although it relies on another event rejected in the same batch. [H] | Theory + contract |
| **L2** | **Membership outside the room graph**: `source-of-truth store` | **a.** An invite never checked against room state lets a local user into a private room. [H]<br>**b.** Room state, the user's own membership view and client sync disagree, leaving an invite that cannot be cleared. [H] | Contract + behavior |
| **L3** | **Room state resolution**: shared `value algebra` plus `source-of-truth store` | **a.** Two servers with the same room version, event graph and competing states compute different results. [S]<br>**b.** Input order or a cached result changes the answer. [S]<br>**c.** History purge removes state that retained state still depends on. [S] | Theory first; contract for persistence |
| **L4** | **Joining with incomplete state**: `fault/concurrency boundary` | **a.** An event is acknowledged to its sender during a join, then dropped. [H]<br>**b.** Full state arrives but clients keep an outdated member view. [H]<br>**c.** An event accepted on partial state is later rejected, and clients are never corrected. [S] | Behavior |
| **L5** | **Device directory and key publication**: `source-of-truth store` | **a.** A device is announced before its keys are readable, so others cache it as keyless and do not encrypt to it. [H]<br>**b.** A missed remote update is treated as current, so a new or removed device stays invisible. [S]<br>**c.** A crash while replacing a user's identity keys leaves a new root identity beside subordinate keys from the old one. The keys are stored in separate steps. [S, outcome I] | Contract + behavior |
| **L6** | **Encrypted room-key backup**: `value algebra` plus concurrent writers | **a.** The retained key copy depends on upload order.<br>**b.** An unverified copy replaces a verified one.<br>**c.** Two server processes update one backup concurrently and lose a better copy or misreport its revision. Per-user serialisation is confined to one process, while several may serve backups. [S, outcome I] | Theory + contract |
| **L7** | **Third-party content approval in the client**: trust-domain boundary | **a.** Approval survives a change of destination, or transfers to another widget reusing the same identifier. [H]<br>**b.** Data written by the homeserver counts as user consent. [H]<br>**c.** An integration manager causes an invite that exposes encrypted history without user confirmation. [H] | Contract |

**L6 detail.** I enumerated the current preference rule in memory over a small value set.
- Nine of 28 pairs of key copies gave order-dependent results.
- *Minimal trace:* copy A decrypts from an earlier message but was forwarded. Copy B starts later but came directly. Each displaces the other, so the last upload wins.
- No incident was found. This is a structural finding, not a reported bug.

### Priority B: admit only if the human confirms the need

| ID | Locus | Falsifiable hazard |
|---|---|---|
| **L8** | One-time key handout | Two requesters receive the same single-use key, or the reusable fallback is issued while single-use keys remain and the caller did not request it. [S] |
| **L9** | Device-to-device delivery | A room key is discarded before the receiving device has durably stored it, making messages permanently undecryptable. The server treats the next sync position as confirmation. [S, outcome I] |
| **L10** | Single active client instance | A suspended tab resumes after another took over, and both advance the same cryptographic state. The code acknowledges this residual window. [S] |
| **L11** | Trust and recovery status | The client reports a healthy state while the device is unverified, secrets are missing or the backup cannot be read. [S] |
| **L12** | Cross-process change streams | A reader advances past an unfinished earlier write and never sees that fact. [S] |
| **L13** | Delayed events and application-service delivery | A crash after sending but before recording completion sends twice. [S] One failed service blocks recovery of others. [H] |

**Suggested order:** L1 → L2 → L3 → L5 → L4 → L6 → L7, then Priority B. L1–L3 share one authorisation vocabulary, so settle that first.

## 4. Peripheral Noise Elimination List

These stay in C4 as coarse boxes, or only in code. They must **not** be formalised.

**Element client**
- Visual components, themes, layout, accessibility, translations, emoji and visual baselines
- Timeline rendering, scrolling, composer, message previews and room-list sorting
- Media metadata parsers, thumbnails, audio and video playback, link and Markdown rendering
- Notifications, badges, tray, updater, spellcheck, window state and installers
- Settings screens, feature flags, analytics, bug reporting and developer tools
- Desktop search indexing and crawling; it can be rebuilt and is not an authority
- Widget layout and picture-in-picture (approval authority stays in L7)

**Homeserver**
- SQL drivers, query tuning, indexes, caches, schema migrations and the Rust database port
- State-storage compaction technique (only L3-c survives)
- Rust federation transport, name resolution, TLS and address filtering; cover these with conformance and security tests
- Runtime cancellation and language-bridge plumbing
- Request parsing, serialisation, routing and pagination
- Profiles, room directory, user search, statistics, typing, presence, read receipts and push-rule evaluation
- Media repository, URL previews, email templates and server notices
- Admin interface, metrics, logging, tracing, configuration and worker launch scripts
- Standard login adapters and rate limiting

**Both repositories**
- Tests, fixtures, CI, dependency updates, packaging, release notes and documentation tooling

## 5. `candidate legacy invariant`s & Human Decisions

None of these should be written as settled requirements without an explicit ruling.

| # | Observable constraint or compromise | Decision needed |
|---|---|---|
| **D1** | The client and homeserver are separately replaceable products. | Keep one Element IM system (recommended for this target), or model two systems joined by the Matrix protocol? |
| **D2** | The homeserver is untrusted for content, yet its published settings can make the client create unencrypted rooms. A server option, deliberately undocumented and described as temporary, can also block encryption setup. | Is disabling encryption a legitimate operator right? If so, must the user be told? |
| **D3** | The "backup deliberately disabled" preference is read from homeserver-held account data. | May the homeserver be able to silence a recovery warning, or must the choice be authenticated by the user? |
| **D4** | By default, room keys may go to devices their owner has not verified. Excluding them is an opt-in experiment. | Is this permanent compatibility policy or a transition state? This sets the strength of every E2EE guarantee. |
| **D5** | A reusable fallback key is issued when single-use keys run out. | Accept weaker forward secrecy for reachability, and with what rotation expectation? |
| **D6** | Backup key preference is order-dependent (L6). | Should verification, earliest usable message and forwarding distance form a strict precedence? From memory, the Matrix specification intends this; I did not check it here. |
| **D7** | Third-party invites are exempt from the sender's signature, with special handling for older room versions. | Which room versions are in scope, and when may the exemption retire? |
| **D8** | Each room version fixes its own authorisation and resolution rules. | Formalise only current versions, or every version still accepted? |
| **D9** | During a partial-state join, some checks are skipped and accepted events may later be withdrawn. | Is temporary divergence acceptable? What must clients be told, and when? |
| **D10** | After a long outage, a remote server is sent recent room positions, not every missed event, and must fetch the gap. | Confirm the guarantee is eventual discoverability, not complete push delivery. |
| **D11** | Delayed events can be sent twice after a crash; the code acknowledges this. | Accept at-least-once delivery, or require no visible duplicates? |
| **D12** | A newly opened client instance displaces the older one. Abandoned ownership is judged by elapsed time. | Is one active instance a product rule or a storage limitation? Must a resumed instance prove ownership before acting? |
| **D13** | If no wrapping key was available at login, session credentials are kept unwrapped on the device. | Keep for compatibility, warn, or refuse to persist? |
| **D14** | Built-in conference widgets load without a prompt. Other approvals bind to location and resolved destination, on this device only. | Confirm the exception, and that approvals should never sync between devices. |
| **D15** | Mixed-version worker operation is explicitly unsupported, though lasting damage is not accepted. | Should "no lasting corruption during an upgrade" become a requirement? |
| **D16** | Invites to deactivated local users are refused, but administrators can bypass this locally. | Is the bypass intended, given that it can recreate a membership the user cannot clear? |

**Rule on D1, D2, D4 and D8 first.** They set the system boundary, the homeserver threat model, the E2EE guarantee and the room-version scope that the Priority A work depends on.