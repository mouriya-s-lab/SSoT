# Element IM: inbound triage (`ssot:hotspot` + `ssot:reader`)

**Evidence limits**
- Both repositories are shallow clones. The synapse analysis covers 78 commits (40 fix commits) and element-web covers 49 (14). The line-churn figures came back as zero, so the ranking rests on commit counts and fix counts.
- Issue and PR lookups were skipped for the subdirectory passes. The fault narratives below come from commit messages.
- The client's cryptographic core (`matrix-js-sdk` and the underlying crypto engine) is an external dependency that is **not in either repository**. Claims about client-side E2EE internals are `[INFERENCE]`.
- No repository files were modified.

## 1. Hotspot ranking and true/false-positive split

### Genuine `churn-hotspot`s (ranked by architectural weight)

| # | Cluster | Signal (commits/fixes) | Provenance | What kept breaking |
|---|---|---|---|---|
| 1 | synapse: federation inbound, join and event authorization | federation handler 6/3, federation server 4/2, member handler 4/3 | `58b1581` (#20383), `6f0c63a`, `30802f9`, `0276c93`, `7632d3e`, `9235e9f` | Untrusted remote servers got invalid or forged events accepted. Events arriving during a remote join were acknowledged and then lost. |
| 2 | synapse: membership and room visibility as clients see them | sliding sync 2/2, sync 2/2 | `6367e90` (#20438), `f972c06` (#20484), `7632d3e` | Client views diverged from authoritative membership or state after out-of-band transitions and partial-state completion. |
| 3 | synapse: device identity publication | device handler 2/2 | `4606d3d` (#20585) | A new device was announced before its keys were durable, so peers could cache a keyless view as current. |
| 4 | synapse: derived-view freshness | relations 2/2, membership storage 2/2 | `9f361a7`, `ff7a0ae`, `aaab456` | Derived answers stayed stale after the authoritative facts changed. |
| 5 | synapse: state-group persistence and purge | state store 4/1, purge 2/1 | `5b30e5a`, `36f2cb3`, `1747d4b` | Mainly a storage-efficiency rework. It matters because purge and representation changes must preserve historical room state. |
| 6 | element-web: widget and integration trust boundary | low fix count, security-advisory driven | `777c3e1`, `e602329`, `ae02705` | Embedded third-party content could act with more user authority than was approved. |
| 7 | element-web: session startup and secret storage | app shell 3/1, security manager 3/1 | `8083d50`, `d4b7993`, `f77f44d` | One startup-ordering defect. The rest is recovery-UI migration, so this is a weak churn signal and a strong locus (section 3). |

### `feature-churn false positive`s
- **Dependencies and build:** Rust manifests, Dependabot, CI workflows, Docker worker scripts, and version bumps.
- **Rust porting:** the federation HTTP client and the database backend. These are mostly transport and performance work. Destination filtering and TLS verification remain a trust-boundary concern, but not a formalization target here.
- **Config, docs and changelogs:** config schema, `CHANGES.md`, worker docs.
- **UI and presentation:** translation strings, visual baselines, snapshots, the user status menu, space panel layout, accessibility fixes.
- **Media codecs:** EXIF sanitisers. This is a privacy feature built from parsers, best covered by tests.
- **Timeline rendering:** virtualised scrolling. The unread-room fix (`a466880`) is a view-layer trigger defect.

## 2. C4 baseline and `SuD scoping`

**Primary `system`:** the Matrix messaging deployment made up of the Element client and the Synapse homeserver. Neither is a plugin of the other.

**Actors:** end user, homeserver administrator.

**Coarse containers**

| Container or store | Responsibility |
|---|---|
| Element web application | User sessions, room interaction, device trust and recovery flows. It hosts the external crypto library in-process. |
| Client service worker | Mediates authenticated media fetching in the browser. |
| Element desktop shell | Hosts the web application and provides OS-level secret protection, local search indexing and permission enforcement. |
| Client local store | Session credentials, device cryptographic identity and keys, sync cache, local search index. |
| Homeserver main process | Core of client and federation APIs, room DAG, state resolution, device and key directory. |
| Homeserver workers (optional) | Horizontally split roles of the same logical server. |
| Replication and cache relay (optional) | Carries change notifications between server processes. It is not a source of truth. |
| Homeserver database | Authoritative events, room state, membership, device keys, encrypted key backups, queued device messages. |
| Media store | Uploaded and cached remote media. |

**External systems:** remote homeservers, auth provider (delegated auth or SSO), identity server, integration manager, third-party widgets, the calling stack (Element Call and its media backend), application services, push gateway, email.

**Trust boundaries**
1. **Client and its own homeserver.** For E2EE the homeserver is untrusted: it relays and stores ciphertext and key material but must not be able to silently impersonate a device or user.
2. **Homeserver and remote homeservers.** All inbound events, invites and device information are adversarial input.
3. **Client and embedded widgets or integration manager.** These get only explicitly granted capabilities.
4. **Desktop privileged host and web content.**

**Scoping cautions**
- Do not promote workers, the relay or widgets to `system`, which would be `scope inversion`.
- The homeserver main process and the web application are both monoliths. At `component` level, separate only federation ingress, event authorization and state resolution, change-stream distribution, and the device/key directory on the server. On the client, separate session lifecycle, device trust and recovery, and the widget permission gate. Group everything else coarsely.

## 3. Core architectural loci and candidate `falsifiable hazard`s

### `source-of-truth store`
| Locus | Candidate hazard (must never happen) | Evidence |
|---|---|---|
| Room event DAG and current state | A rejected or unauthorized event influences authoritative state, including through another event in the same batch. | `6f0c63a` |
| Same | History purge or compaction changes the state reported for any retained event. | `5b30e5a`, `36f2cb3` |
| Membership | A remote server's unverified assertion grants a local user entry to a restricted room. | `7632d3e` |
| Device and key directory | A peer learns of a device change, then reads a view older than that change and treats it as current. | `4606d3d` |
| One-time keys and queued device messages | A one-time key is handed to two claimants, or a queued message is discarded before the recipient has it durably. | `[INFERENCE]`, locus only |
| Server-side key backup | A concurrent or stale-version upload replaces better key material, or lands in a superseded backup. | `[INFERENCE]`, locus only |
| Client local crypto store | Two live client instances mutate one device identity, or logout and restart leave a half-cleared identity that is reused. | locus; documented single-instance mechanism |

### Stateless `value algebra` (theory candidates; whether to build them is for `ssot-judge`)
- **Event authorization and state resolution.** Servers given the same event graph must reach the same state, regardless of arrival order.
- **Canonical form, hashing, signing and redaction.** What is signed, what is verified and what is acted on must be the same value. Redaction must not turn a check-exempt event into a different, unchecked one (`9235e9f`, `0276c93`).
- **History visibility.** The same rule must give the same answer for client reads and federation serving (`e781912`).
- **Device trust derivation** (cross-signing and isolation mode). An unverified or substituted identity is never reported as verified. The core of this lives in the external library.

### `fault/concurrency boundary`
| Boundary | Candidate hazard | Evidence |
|---|---|---|
| Remote join vs. inbound events, across processes | An acknowledged event is lost because the join is not yet durable. | `58b1581` |
| Acknowledged inbound transaction vs. crash | An accepted event is never processed after restart. | `[INFERENCE]`, same boundary |
| Partial-state join to full state | Decisions made on partial state stay uncorrected, or clients never see the completed room. | `f972c06`, faster-joins design notes |
| Multi-writer change streams | A reader advances past a change that becomes visible later, and never delivers it. | streams design notes |
| Write vs. derived view on another process | A stale membership or participation answer persists indefinitely. | `9f361a7`, `aaab456` |
| Outbound federation delivery | Device-list changes or device messages are permanently lost while a destination is unreachable or across a restart. | `[INFERENCE]`, locus only |
| Client startup and recovery setup | Interruption or event reordering leaves the client stuck, or believing recovery is protected when it is not. | `8083d50` covers the stuck case only |
| Widget permission gate | A widget exercises a capability, or invites a user, without a current matching approval. | `777c3e1`, `e602329`, `ae02705` |

**Suggested `ssot-iterate` queue**
1. Federation ingress, event authorization and state resolution (`synapse`: federation, event authorization, state).
2. Join, membership and partial-state lifecycle (`synapse`: federation and membership handlers).
3. Device and key publication, claim, backup and delivery (`synapse` handlers plus client trust flows).
4. Change-stream distribution and derived-view freshness (`synapse`: replication, storage).
5. Client session, crypto-identity lifecycle and recovery (`element-web`: session lifecycle, security management, device listener).
6. Widget and integration permission gate (`element-web`).

## 4. Peripheral noise elimination (stays in implementation code or at C4)

**Synapse**
- Admin API and CRUD: profiles, account data, tags, directory, room and user search, stats, reports.
- Presence, typing, receipts, push rules and pushers, URL previews, media transcoding and thumbnails.
- Auth-provider adapters (SSO, CAS, SAML, OIDC, JWT, password providers), registration and email templates.
- Application service delivery, server notices, module API and spam-checker hooks, rendezvous endpoints.
- Config parsing and schema, metrics, logging, tracing.
- Performance work: query tuning, cache sizing, state storage encoding, the Rust ports of database and HTTP client.
- Packaging and operations: Docker, Debian, Complement, benchmarks.

**element-web**
- UI and CSS, shared components, view models for presentation, visual baselines, accessibility.
- Translations, theming, emoji, markdown and HTML rendering, autocomplete, editor.
- Room list sorting, spaces layout, timeline virtualisation.
- Media sanitisers and other codecs, voice recording, location display.
- Analytics, crash reporting, settings screens.
- Desktop tray, updater, spellcheck, window management and build signing.

## 5. Candidate legacy invariants and human decisions

None of these should be written as a constraint until someone with authority confirms the intent.

| # | Observable constraint or compromise | Decision needed |
|---|---|---|
| 1 | By default the client does not isolate unverified devices. A source comment says stricter handling of verified-user problems waits on better UI (the setting can restrict to signed devices). | Is the permissive default intended, or temporary? |
| 2 | A server-side undocumented option stops local users enabling encryption in rooms (`88121e8`, #20558). Client discovery can also force encryption off. | Is "E2EE may be administratively disabled" part of the model? What must users be told? |
| 3 | When no at-rest protection secret is available, session tokens are kept unprotected. | Is this an accepted degradation or a defect? |
| 4 | Only one active client instance per browser profile; a newer one takes over from the older. | Is this a product invariant or an implementation workaround? |
| 5 | Sessions predating the current crypto engine cannot be migrated. | Is forced re-login an acceptable permanent boundary? |
| 6 | Unauthenticated sign-in rendezvous sessions are evicted oldest-first at capacity (`9d53858`). | Is losing an in-progress sign-in under load acceptable? |
| 7 | Multi-process scaling requires the production-grade database; the embedded one is demo-only. | Should the model cover single-process mode only, multi-process only, or both? |
| 8 | Partial-state rooms are authorized on best-effort state. | Which guarantees are deliberately weakened until the full state arrives? |

**Scope questions to settle before formalizing**
- **Crypto library:** should `matrix-js-sdk` and its crypto engine be added to the system under design, or treated as an external assumption? Without them, the E2EE trust hazards can only be stated at the integration boundary.
- **Other clients:** native mobile clients are outside these repositories. Is only Element web and desktop in scope?