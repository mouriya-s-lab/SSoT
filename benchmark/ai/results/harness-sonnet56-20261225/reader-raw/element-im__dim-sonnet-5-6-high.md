# Element IM: inbound triage (`ssot:hotspot` + `ssot:reader`)

## 1. Hotspot ranking and true/false-positive split

**Basis and limits**
- Baselines are `element-web` at `4825122` (48 commits, 2026-12-16 to 12-23) and `synapse` at `5c580eb` (77 commits, 2026-11-26 to 12-23). Both clones are shallow, so anything older is invisible.
- The boundary commit counts almost every file as newly added. Per-file counts below have that commit removed.
- Both clones also omit file contents. Causes come from commit messages, release notes and titles of linked public PRs and issues, not from diffs.
- I ran both roles in one context, so hotspot and reader were not isolated from each other. No business source was read.
- Both repositories are clean. I briefly wrote two hotspot result files to `$TMPDIR`, against the no-files rule, and then deleted them.

**Genuine `churn-hotspot`s**

Commit counts per cluster are manual groupings, and a commit can sit in two clusters.

| Rank | Cluster | Evidence | What keeps breaking |
|---|---|---|---|
| 1 | Federation inbound authorization and event signing (server) | 5 commits: `9235e9f`, `30802f9`, `6f0c63a`, `0276c93`, `7632d3e`. Release 1.167.1 lists 5 federation advisories | Remote servers could bypass room rules, forge events or invites, or get local signatures on their content |
| 2 | Membership transitions, including rooms the server has not joined | 5 commits: `7632d3e`, `6367e90`, `d54c020`, `5c580eb`, `6dfa482`. Membership handler: 3 commits, 2 fixes | Room state and the user's locally held membership disagree |
| 3 | Widget and integration-manager capability boundary (client) | 3 security commits: `777c3e1`, `ae02705`, `e602329`, citing 6 advisories | Third-party content obtained more authority than the user granted. The tool's fix classifier misses these |
| 4 | Read views and notifications lagging authoritative writes (server) | 6 commits: `4606d3d`, `9f361a7`, `ff7a0ae`, `aaab456`, `6dfa482`, `f972c06` | Consumers see old facts, or are never told about new ones |
| 5 | Work handed across process or runtime boundaries | 4 commits: `58b1581`, `741878d`, `f5de0a9`, `648653a` | Acknowledged work is dropped, cancelled work keeps running, or recovery stops partway |

**Watch list: high-risk locus, but not yet repeated repair**
- Room-state storage restructure and history purge: `36f2cb3`, `5b30e5a`, `1747d4b`.
- Client key recovery and offline-device flow: `d4b7993`, `f77f44d`, `0ec8159`.

**`feature-churn false positive`s** (commits / fixes)

| Area | Why it is excluded |
|---|---|
| Rust dependency manifest (11/8), dependency automation, CI workflows | Version and build maintenance |
| Container worker configuration script (4/4), config schema (4/2) | Deployment templates and configuration |
| Rust federation client (4/4), Rust database backend (5/0) | Performance-motivated ports. Outbound address filtering is security-relevant but belongs in code and tests |
| Release notes (11/1), UI translation strings (6/2) | Text |
| User menu and status components and their visual baselines (2/2 each) | UI |
| Attachment metadata stripping (4/0) | Per-format codec work |
| New-timeline view model (2/1), application startup race (2/1) | UI lifecycle. `a466880` fixes read-receipt defects, but only in a labs feature |
| Playwright stability changes | Test harness |

State resolution and the server-side E2EE key services show no real churn in this window. They qualify below as `architectural locus`, not as hotspots.

## 2. C4 baseline and `SuD scoping`

**`system`**: Element IM, meaning the Element client together with the Synapse homeserver it connects to. Modules, widgets, bridges and calling components must not displace it (`scope inversion`).

**Actors**: end user (including room moderators) and homeserver operator.

**External systems**
- Peer homeservers, of any implementation
- Signing-key notary
- Identity server
- External authentication or identity provider
- Application services and bridges
- Push gateway
- Integration manager and widgets
- MatrixRTC media backend and TURN relay
- Ancillary services: email, captcha, map tiles, URL-preview targets, analytics and error reporting

**Containers and stores**

| Element | Kind / technology | Responsibility |
|---|---|---|
| Client asset host | container, static web server | Delivers the client code users run |
| Web client | container, browser application | Messaging UI, sync consumption, E2EE, key and device trust, widget mediation |
| Desktop shell | container, Electron process | Hosts the client and mediates operating-system access and permissions |
| Untrusted content sandbox | container, isolated-origin browser frame | Presents decrypted attachments and documents away from the client's session |
| Client local storage | store, browser storage | Device private keys, message session keys, synced data, session credentials |
| Desktop search index | store, encrypted local index | Searchable text of decrypted messages |
| Homeserver | container, service process | Accounts, rooms, authorization, federation, E2EE directory and relay, client delivery |
| Homeserver database | store, transactional database | Room event graph and derived state, membership, devices, public keys, pending device messages, encrypted key backups, change streams |
| Media store | store, file or object storage | Uploaded and remotely fetched media |
| Coordination channel | container, publish/subscribe broker | Relays change notices between homeserver processes (multi-process deployments only) |

**Main relationships**
- The user uses the web or desktop client, which calls the homeserver.
- The client reads and writes its local storage and hands decrypted content to the sandbox.
- The homeserver reads and writes its two stores.
- The homeserver and peer homeservers call each other.
- The homeserver calls the push gateway, identity provider and key notary.
- The homeserver and application services call each other.
- The client mediates widgets and calls the identity server, integration manager and media backend.

**Trust boundaries** (express as deployment tags)

| Zone | Trusted for | Not trusted for |
|---|---|---|
| User device | Private keys, plaintext | Durable retention of its storage |
| Client delivery origin | Code integrity (an assumption, see D3) | — |
| Home homeserver domain | Availability, account service | Message content, truthfulness about devices and identities |
| Peer server domains | Speaking for their own users, within room rules | Authorization decisions, other servers' users |
| Widgets, bridges, third parties | Only what is explicitly granted | Acting with the user's full authority |

**Avoiding an `unexpanded monolith black-box`**: expand the two main containers at component level, coarsely.
- **Homeserver**
  - Event authorization and state resolution
  - Membership transitions
  - Federation exchange
  - E2EE directory and relay
  - Change streams and client delivery
  - Peripheral services, merged into one
- **Web client**
  - E2EE trust and key lifecycle
  - Session and local persistence
  - Widget capability gate
  - Peripheral UI, merged into one

These splits are candidates for `ssot-write-level`, inferred from module layout and documentation.

## 3. Core architectural loci and candidate `falsifiable hazard`s

| Locus | Class |
|---|---|
| Room event graph, membership, device and key records, client key storage | `source-of-truth store` |
| Room authorization rules and state resolution, per room version; signing and redaction forms; device and identity trust evaluation | stateless `value algebra` |
| Federation ingress, multi-process stream writers, join handoff, crash and restart, client storage loss, widget boundary | `fault/concurrency boundary` |

Priority order for `ssot-iterate`. "History" means a repair in the window shows the failure class. "Architecture" means it is inferred and unproven. C4 and compilation cannot detect any of these, because each depends on values or interleavings.

| # | Area and target | Violated if… | Basis | Suggested carrier |
|---|---|---|---|---|
| H1 | Authorization: `synapse/synapse/event_auth.py`, `federation/` | A remote event or invite enters room state, or authorizes a later event, when room rules forbid it, including through a rejected event in the same batch | History | theory + contract |
| H2 | Signing: `synapse/synapse/crypto/`, `events/` | An accepted event was not signed by the sender's server over exactly the form that is authorized and stored, or the local server signs content a remote server shaped | History | theory + contract |
| H3 | State resolution: `synapse/synapse/state/` | Two honest servers with the same events derive different state for one room version, or a ban or revoked power returns | Architecture | theory |
| H4 | Membership: `synapse/synapse/handlers/` | Join, leave, forget and client delivery disagree on a user's membership, or a pending remote invite is lost or misused as authorization | History | contract + behavior |
| H5 | Remote and partial join | An event acknowledged to a peer is never applied, or a room is not redelivered once its full state arrives | History | behavior |
| H6 | Change publication | A consumer is notified before the fact is readable, reads the old value and treats it as current | History | behavior |
| H7 | Derived read views | After an authoritative change, some process answers with the old value indefinitely, or bounded lag makes a whole request fail | History | behavior |
| H8 | Change streams: `synapse/synapse/replication/`, `storage/` | A consumer resuming from a position skips a fact that completed out of order, or progress stalls permanently after a writer crash | Architecture | behavior |
| H9 | Client audience for keys: `element-web` crypto integration | New message keys reach a device its owner has not vouched for, a member injected only by the homeserver, or a removed member or device | Architecture | contract + behavior (**blocked by D1**) |
| H10 | Identity and encryption downgrade | A replaced identity still shows as trusted, or server-supplied data makes the client send plaintext in an encrypted room | Architecture | contract (**blocked by D1**) |
| H11 | E2EE relay: `synapse/synapse/handlers/` key and device-message services | One one-time key is issued to two claimants, a key-carrying message is discarded before the device has it, or an older backup overwrites better keys | Architecture | contract + behavior |
| H12 | Widget capability gate: `apps/web/src/stores/widgets/`, `ScalarMessaging.ts`, desktop permissions | A widget or manager acts, reads, obtains identity or uses camera or microphone without a current grant for that widget and room | History | contract |
| H13 | State storage and purge: `synapse/synapse/storage/` | State at any retained point changes after restructure, purge or mixed-version operation, such as a removed entry reappearing | History (changes, not failures) | contract |
| H14 | Client persistence and recovery: `apps/web/src/utils/StorageManager.ts`, `SecurityManager.ts` | Partial storage loss silently continues under the old device identity, or an interrupted setup or reset reports recoverability with no usable key | Architecture, with weak history (`f77f44d`) | behavior |

## 4. Peripheral noise elimination list

These stay in implementation code and are **not** formalized.

**`synapse`**
- Media processing, thumbnails, storage adapters, URL previews
- Email, templates, consent pages
- SSO protocol adapters and provider mappings (redirect safety stays under security tests)
- Admin API, server notices, statistics, usage limits
- Profiles, presence, typing, room directory, user directory, search
- Rate limiting, metrics, tracing, logging
- Configuration schema, container and distribution packaging, worker config generation
- Query performance and derived-view tuning (the freshness guarantees in H6 and H7 remain in scope)
- Performance ports, protocol codecs, canonical encoding plumbing
- Extension callback plumbing and application-service recovery scheduling

**`element-web`**
- UI components, styling, theming, accessibility announcements, visual baselines
- Translations, onboarding, settings screens
- Timeline virtualization, scrolling, read-marker display
- Composer, markdown, emoji, maps, audio playback
- Attachment metadata-stripping codecs
- Sandbox and content-security-policy mechanics (verify with security tests)
- Analytics, crash reporting
- Desktop tray, updater, window management, spellcheck
- Build tooling, dependency bumps, end-to-end test harness

Push-rule evaluation is shared by client and server. Record it as a `theory module` clue only, with no queued work until a hazard appears.

## 5. `candidate legacy invariant`s and human decisions

None of these is assumed to be a settled constraint.

**Scope and modelling decisions**

| ID | Decision needed | Why |
|---|---|---|
| D1 | Include the crypto engine sources, or treat them as a trusted assumption with stated guarantees? | E2EE logic comes from `matrix-js-sdk` (pinned to a development commit) and its WASM crypto package. Neither is in the supplied repositories, so H9 and H10 cannot be grounded |
| D2 | Model the homeserver as (A) one container with multi-process roles in deployment, or (B) separate writer, reader, sender and media containers? | I recommend A, because the default is a single process. B shows concurrency boundaries in structure |
| D3 | Is the client delivery origin independent of, and trusted more than, the homeserver operator? | If one operator serves both, "untrusted homeserver" cannot hold for web users |
| D4 | Which room versions are in scope? | Older versions keep different authorization and resolution rules |

**Observable constraints and compromises to confirm**

| ID | Constraint | Source / tension |
|---|---|---|
| D5 | Server-published client settings can disable encryption for new rooms and stop users enabling it | E2EE documentation. Conflicts with an untrusted homeserver |
| D6 | A temporary, undocumented server option can block local users from enabling encryption | `88121e8`. Keep, retire or exclude? |
| D7 | New direct chats default to encrypted only if the other user appears to have keys | Documentation. The homeserver influences the answer |
| D8 | Device verification is not skippable by default, while recovery is encouraged but optional | Changelog 1.12.31 and documentation. Which are guarantees? |
| D9 | Live delivery follows arrival order, while history follows causal order | Server design notes. Clients can see two orderings |
| D10 | Per-event membership annotation is best-effort and may be missing | `6dfa482` |
| D11 | Invites to deactivated users are refused, including from peers that cannot know this in advance | `5c580eb`. A new federation-visible behaviour |
| D12 | While temporarily "sticky", events are visible to any joined server regardless of history visibility | `e781912`, experimental |
| D13 | Third-party invites are exempt from the usual sender-server signature requirement | `0276c93`. Protocol compatibility exception that was recently abused |
| D14 | Rejecting an invite that room state no longer supports may end as a local-only leave | `7632d3e`. Local and peer views can differ |
| D15 | Each stream normally has one writer, changing the sender set requires restarting all senders, and rolling upgrades have a stated compatibility limit | Worker documentation and `5cc64d8`. Guarantee or operational advice? |
| D16 | Existing custom recovery passphrases still work but are no longer offered | Documentation. Historical compatibility |