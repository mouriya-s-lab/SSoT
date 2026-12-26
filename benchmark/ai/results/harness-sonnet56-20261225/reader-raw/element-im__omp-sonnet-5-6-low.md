## 1. Hotspot Ranking & True-vs-False-Positive Split

**Evidence limits**
- History is shallow: about 80 commits for `synapse` and 49 for `element-web`. A low count does not show that an area is stable.
- The tool's "fix" label also catches CI and dependency work, so I re-judged the key commits by hand.
- Provenance rests on commit messages and hotspot output. I did not reproduce any failure.

**Genuine architectural `churn-hotspot`s (ranked by consequence, not raw score)**

| Rank | Area | Signal (commits/fixes) | What keeps breaking |
|---|---|---|---|
| 1 | Homeserver: federation ingress and membership lifecycle | federation handling 6/3, membership handling 4/3, federation server 4/2 | Forged or unauthorized membership, events lost during a remote join, divergent views of invites and leaves (`7632d3e`, `30802f9`, `58b1581`, `6367e90`, `d54c020`, `5c580eb`) |
| 2 | Homeserver: event construction, signature checking, authorization | event model 4/2, builder and validator 3/2 | What gets signed or checked differs from what gets authorized or sent (`9235e9f`, `0276c93`, `6f0c63a`) |
| 3 | Homeserver: visibility and derived client views | visibility 3/2 | Stale or inconsistent views across processes (`6dfa482`, `e781912`, `f972c06`, `9f361a7`) |
| 4 | Homeserver: historical room state storage | low file churn, high blast radius | Compaction and purge must not change the reconstructed state (`1747d4b`, `36f2cb3`, `5b30e5a`) |
| 5 | Client: widget and integration-manager authority | several hardening changes citing security advisories | Third-party embedded content obtaining actions or device access without clear consent (`777c3e1`, `ae02705`, `e602329`) |

**Watch list (real boundary, churn is mostly build-out)**
- The new native outbound federation client, including destination-address policy and cancellation (5/5 and 3/3). The commits describe parts of it as groundwork for future use.
- Client recovery and offline-device flows (`d4b7993`, `f77f44d`). These are mostly UI consolidation, but they sit on a key-custody boundary.

**`feature-churn false positive`s**
- Native dependency manifest (12/9), dependency-bot configuration and CI workflows.
- Worker container launch scripts and worker documentation (5/5).
- Changelog, configuration schema and translation strings.
- Native database driver build-out.
- UI snapshots and baselines, user menu and status, space panel alignment.
- Timeline scrolling and read-marking in the experimental view (`a466880`).
- Media metadata sanitisers (new codec support).
- Desktop packaging and code signing.

**Active without churn (kept because they are architectural loci):** state resolution, server signing-key verification, the device and end-to-end key directory, server key backup, and the client's cryptographic trust state.

## 2. C4 Baseline & `SuD scoping`

**`SuD`:** one Element IM deployment, meaning a homeserver together with its first-party clients. Other homeservers are external peers. The homeserver is the core subject; the clients are not plug-ins to it, and it is not an add-on to them.

**Actors:** end user, server administrator, room administrator or moderator.

**Containers and stores**

| Element | Kind | Responsibility |
|---|---|---|
| Web client | container | Holds the user session, presents rooms, mediates trust decisions, and hosts widgets |
| Desktop shell | container | Hosts the web client and enforces native permissions and local search |
| Homeserver service | container | Authenticates, authorizes and persists room events, federates, and serves clients |
| Inter-process relay | container | Carries notifications between homeserver processes; not a source of truth |
| Homeserver database | store | Events, room state, membership, device and public-key directory, encrypted key backups |
| Media repository | store | Uploaded and cached remote content |
| Server signing identity | store | The key by which peers attribute events to this server |
| Client local state | store | Session and device secrets, cryptographic trust state |
| Desktop search index | store | Local index over decrypted message content |

**Avoiding a black-box homeserver:** expand it into these components:
- federation ingress and egress
- event authorization and state resolution
- membership lifecycle
- event persistence and stream distribution
- device and key directory
- client synchronization and visibility
- session and authentication

**Open boundary choice:** single-process versus multi-worker mode can be read as one logical container with two deployments, or as separate role containers. I recommend the first unless worker roles carry distinct invariants.

**External systems:** remote homeservers, signing-key notaries, identity server, delegated authentication or single sign-on provider, application services and bridges, push gateway, email, integration manager, third-party widgets, call media and relay services, telemetry and bug-report collectors.

**Cryptographic core is outside these repositories.** The client depends on an external Matrix SDK (tracking a moving development branch) for encryption. Model it as an external library boundary with explicit assumptions, or bring it into scope (decision D1).

**Trust boundaries**
- The homeserver is **not** trusted for message confidentiality or device authenticity.
- A remote homeserver is untrusted and may be malicious. It may speak only for its own users, within room rules.
- Widgets and integration managers are untrusted relative to the user's session.
- The browser content context is separated from desktop native privileges.
- Homeserver processes and their shared database are one administrative domain, but not one failure domain.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

**`source-of-truth store`s:** room event history and membership; device and public-key directory with encrypted backups; server signing identity; client device secrets and trust state.

**`value algebra` (stateless, shared):** canonical event form, redaction and content integrity; signature attribution; event authorization rules by room version; state resolution; history visibility. These are theory candidates, not C4 boxes.

**`fault/concurrency boundary`s:** federation ingress; remote-join handoff; multi-process propagation; partial-state join completion; device-change announcement; client startup and recovery.

**Candidate hazards**, each falsified by observing the bad outcome:

| ID | Falsifiable statement | Where | Evidence |
|---|---|---|---|
| H1 | A remote server's unsubstantiated invite lets a local user join a restricted room | federation ingress → membership | `7632d3e` |
| H2 | The content whose signature was checked differs from the content authorized, persisted or forwarded, including after redaction | event algebra | `9235e9f`, `0276c93` |
| H3 | An event is accepted although something it depends on was rejected in the same delivery | authorization | `6f0c63a` |
| H4 | A path meant for one kind of third-party invitation admits a different kind of event | federation ingress | `30802f9` |
| H5 | An event acknowledged to a peer while a join is in progress is never applied | ingress ↔ join, across processes or restart | `58b1581` |
| H6 | Membership known only outside full room state gives different answers to synchronize, forget, rejoin or reject | membership lifecycle | `6367e90`, `d54c020`, `5c580eb` |
| H7 | Compaction or purge changes the state reconstructed for a retained event, including during a mixed-version or interrupted upgrade | historical state | `1747d4b`, `36f2cb3`, `5b30e5a` |
| H8 | A user learns of a new device before its keys are retrievable and then treats the incomplete list as current | key directory → clients | `4606d3d` |
| H9 | A process with a lagging view discloses, hides or fails to deliver content contrary to the authoritative state | visibility | `6dfa482` |
| H10 | A room joined with partial state is never presented correctly after completion | synchronization | `f972c06` |
| H11 | The homeserver introduces a device or identity and the client shares message keys with it, contrary to the user's trust policy | client ↔ directory | locus; no fix in window |
| H12 | Recovery reset, key rotation or offline-device activation interrupted midway leaves the account with unusable or silently replaced recovery material | client key custody | locus; `f77f44d`, `d4b7993` |
| H13 | A widget or integration manager performs an action or gains device access beyond what the user approved, including after its identity or address changes | client authority | `777c3e1`, `ae02705`, `e602329` |
| H14 | Competing state branches resolve differently on servers holding the same events | state resolution | locus; low churn |

**Suggested order for formalization**
1. H1–H4 (authorization and signatures).
2. H5–H6 (membership lifecycle).
3. H11–H12 (key trust; this depends on D1).
4. H7–H8.
5. H13.

H9, H10 and H14 qualify only if a requirement or further evidence supports them.

## 4. Peripheral Noise Elimination List

These stay in implementation code, or at most appear as C4 boxes.

**Homeserver**
- Database drivers, query tuning, indexes and storage performance. The H7 behavioural invariance is the exception.
- Caching mechanics and process-scaling knobs. Only their observable consistency matters (H9).
- Wire encodings, request parsing and port-format validation.
- Configuration schema and loading, worker launch scripts, containers, packaging, CI and dependency management.
- Admin CRUD, reports, statistics, metrics, logging and tracing.
- Profiles, presence, typing, search, user and room directories.
- Thread aggregation and participation summaries.
- Email templates, server notices and application-service retry scheduling.
- Test harnesses and benchmarks.

**Client**
- Component library, styling, theming, accessibility adjustments, layout and animations.
- Translations and analytics.
- Timeline rendering, scrolling and view-model plumbing.
- Composer previews, avatars, splash screen.
- Media metadata and thumbnail codecs.
- Desktop packaging, signing, updates and icons.
- Developer tools, end-to-end tests and visual baselines.

**Caveat:** sign-in redirect checks, the page content security policy and unauthenticated sign-in rendezvous limits are security-relevant. Keep them in code with tests, unless a requirement elevates them.

## 5. `candidate legacy invariant`s & Human Decisions

**Decisions**

| ID | Question | Why it cannot be assumed |
|---|---|---|
| D1 | Is the external SDK's cryptography inside the design, or a set of stated assumptions? | It decides whether H11 and H12 can be verified here |
| D2 | What may a malicious homeserver do: read, inject devices, impersonate, withhold, reorder or roll back? | "Untrusted homeserver" needs explicit limits, especially for availability and metadata |
| D3 | Are multi-worker deployments first-class? | It determines the process fault model for H5 and H9 |
| D4 | Which room versions must be covered? | Authorization, redaction and resolution rules differ between them |
| D5 | Are experimental protocol features in scope? | Sticky events, partial-state variants and sign-in rendezvous may still change |

**Candidate legacy invariants** (none should become a rule without your approval):

| ID | Observed constraint | Question |
|---|---|---|
| L1 | An undocumented, temporary option can stop local users enabling room encryption (`88121e8`) | Required policy, or a stop-gap that should stay out of the design? |
| L2 | Deployment or client configuration can force encryption off, or on by default | How does this rank against user choice and existing encrypted rooms? |
| L3 | Sharing with unverified devices is a user or room setting, and stricter exclusion is an optional feature | What is the intended default guarantee? |
| L4 | Third-party invitations are exempt from the usual sender-server signature check (`0276c93`) | Confirm the exact limits of the exemption |
| L5 | Invites to deactivated users are now refused, including from remote servers (`5c580eb`) | Permanent rule? It also reveals account status to the inviter |
| L6 | Some memberships exist only locally, outside shared room state | Protocol necessity or implementation compromise? |
| L7 | Communication between worker processes is not guaranteed compatible across versions (`5cc64d8`) | Is the required upgrade procedure part of the contract? |
| L8 | Temporary sign-in sessions have limited capacity and lifetime, and the oldest are evicted (`9d53858`) | Is eviction of an in-progress sign-in acceptable? |
| L9 | Signing-key notary trust defaults to a single public server, with a warning | Is that trust anchor acceptable for the target deployment? |
| L10 | History stays reconstructable across storage format changes, and older tooling can still read it (`36f2cb3`) | How far back must compatibility and rollback reach? |
| L11 | Removing media metadata before upload is a newly added, format-dependent protection | Is it a privacy guarantee or best effort? |