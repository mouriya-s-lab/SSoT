# Element IM Inbound Triage Report (`ssot:hotspot` + `ssot:reader`, `ssot-migrate` Scope)

Both repositories remained strictly read-only throughout, with clean working trees upon completion. Both roles were executed directly by the main session without dispatching separate subagents.

## 1. Hotspot Ranking & True-vs-False-Positive Split

**Evidence Strength**
- Both repositories have shallow histories: `synapse` covers 2026-11-26 through 12-23 (78 commits, 40 classified as fixes by tooling); `element-web` covers 12-16 through 12-23 (49 commits, 14 classified as fixes).
- Fix classification is heuristic and counts dependency bumps and CI changes, so churn ranking serves only as a secondary signal.
- Fault context is drawn from commit messages without independently verifying linked issues or security advisories.

**True Hotspots and Architectural Loci (by Priority)**

| # | Area | Evidence | Recurring Issues Exposed |
|---|---|---|---|
| 1 | Federation event admission and authorization (`synapse`) | `9235e9f`, `6f0c63a`, `30802f9`, `0276c93`, `7632d3e` | Mismatch between signed payload and actually accepted content; events depending on rejected events still accepted; paths exempting signatures or authorization abused via forgery |
| 2 | Membership transitions, including invites and knocks when the local server is not in the room | `7632d3e`, `d54c020`, `6367e90`, `5c580eb` | Divergence between room state and locally held membership views |
| 3 | Remote joins and partial-state windows | `58b1581`, `f972c06` | Acknowledged incoming events dropped before join settles; clients never notified after state completion |
| 4 | Notification ordering and cross-process view consistency | `4606d3d`, `6dfa482` | Device changes advertised before keys are queryable; a process holds a stale copy |
| 5 | Client authorization boundaries for third-party content (`element-web`) | `777c3e1`, `ae02705`, `e602329` | Concentrated hardening across multiple security advisories: widget permissions, camera/microphone access, integration managers sending invites on the user's behalf |
| 6 | Client startup and key recovery (weak signal; included primarily by locus) | `8083d50`, `d4b7993`, `f77f44d` | Startup timing leaves the UI stuck permanently on the loading screen; recovery paths undergoing revision |

**`feature-churn false positive`**

| Location | Rationale |
|---|---|
| Rust dependency manifests, CI, dependabot, release logs | Dependency and build churn; accounts for most top-ranked scores |
| Rust outbound federation client migration | Language port. Its outbound target-address restrictions are a security boundary, left to implementation tests |
| Worker container entrypoint scripts and deployment docs | Configuration and templates |
| Rust database backend | Storage driver adaptation |
| Room state-delta storage reorganization and history purging (`36f2cb3`, `5b30e5a`, `1747d4b`) | Space/performance optimization. "State reads for retained events remain unchanged after reorganization or purging" is left to tests |
| Cross-language async cancellation propagation (`741878d`, `f5de0a9`) | Runtime bridging; belongs to `TCB` |
| Application-service delivery recovery (`648653a`) | Peripheral delivery robustness |
| Stale copies for thread participation and system-notice rooms (`9f361a7`, `ff7a0ae`, `aaab456`) | Derived view refreshes |
| User menu, status settings, visual baselines, copy | UI |
| Media metadata sanitizer | Codec / media processing |
| New timeline and virtual-scroll patches (including `a466880`) | UI behavior. Read-marker ordering by timeline order rather than sender clock is left to tests |

## 2. C4 Baseline & `SuD scoping`

**`system`**: `Element IM`, encompassing the client and the local homeserver. Federated peers, widgets, plugins, and bridge services must not invert the primary subject.

**`actor`s**: end users (including room-administrator roles), server operations administrators.

**Container Layer (do not decompose into `component`s; do not tag `#contract`)**

| Element | Kind | Responsibility |
|---|---|---|
| `webClient` | container | Sends and receives messages, performs end-to-end encryption/decryption and device-trust decisions, hosts third-party content |
| `desktopShell` | container | Hosts the web client, manages OS permissions and local integrations |
| `cryptoStore` | store | Source of truth for this device's private keys, room keys, and identity-trust records |
| `clientState` | store | Session credentials, local settings, and synced data cache |
| `searchIndex` | store | Desktop local search index; derived copy of decrypted content |
| `homeserver` | container | Account and device-key directory, event admission and state resolution, sync, federation send/receive; deployable across multiple workers |
| `homeserverDb` | store | Room events and state, accounts, public keys, one-time keys, encrypted key-backup blobs, pending outbound messages |
| `mediaStore` | store | Media objects |
| `replicationBus` | container | Carries progress and invalidation notifications in multi-process deployments; not a source of truth |

**`#external`**:
- Federated peer homeservers
- Authentication service / SSO identity provider
- Identity server
- Push gateway
- Application services (bridges and bots)
- Integration managers and widget hosts
- Voice/video call infrastructure

**Deployment and Trust Boundaries**

| Node | Trust Posture |
|---|---|
| User device | The sole domain allowed to hold plaintext and private keys |
| Local homeserver | **Untrusted** for content confidentiality and device-identity authenticity; still the arbiter of accounts, membership, and ordering |
| Federated peer domains | Every inbound event and key response is untrusted |
| Third-party content domains | Widgets and integration managers may reach client capabilities only through explicit authorization |
| Inside the desktop app | Separate boundary between the web rendering context and the privileged main process |

**Preventing `unexpanded monolith black-box`**: `homeserver` and `webClient` are the two core monoliths and must be expanded to the component layer first once the baseline passes review.
- `homeserver`: event admission and authorization, state resolution, device and key directory, delivery and sync, federation send/receive.
- `webClient`: session lifecycle, cryptographic engine, device-trust policy, third-party content gateway.

**`SuD` Gap**: Cryptographic algorithms, device tracking, and cross-signing verification live in the external `matrix-js-sdk` and its crypto library, outside these two repositories. They are treated as `TCB` here and were not explored. See Section 5 on whether to bring them into scope.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

**Loci**
- **`source-of-truth store`**: `homeserverDb`, `cryptoStore`, session credentials.
- **`value algebra`** (cross-module stateless predicates): event authorization rules, state resolution, room-version capability differences, signing / content-hashing / redaction rules, history visibility, device and identity trust classification. These are theory-layer leads; whether to model them is decided by `ssot-judge`.
- **`fault/concurrency boundary`**: federation send/receive, multi-process writes and progress replication, remote joins, client offline/restart cycles, multiple client instances for the same account, third-party content.

**Candidate Hazards** (entries marked "Locus" under Evidence lack historical fix corroboration)

P1, Federation admission and membership:

| # | Falsifiable Statement | Trigger Environment | Evidence |
|---|---|---|---|
| H1 | A local user joins an invite-only room using an invite not recognized by room state | Malicious peer forges an invite | `7632d3e` |
| H2 | Accepted or forwarded event content is not covered by its sending server's signature | Redaction after hash mismatch; divergence between parsing and signing views | `0276c93`, `9235e9f` |
| H3 | An event depending on a rejected event is accepted and takes effect | Same-batch arrival, out-of-order delivery | `6f0c63a` |
| H4 | A restricted endpoint accepts an event type outside its intended purpose | Third-party invite exchange endpoint | `30802f9` |
| H5 | Two servers holding the same event set derive different room states, or an effective ban or demotion is undone by a concurrent branch | Federation partition, out-of-order delivery | Locus |

P2, Ordering and faults:

| # | Falsifiable Statement | Trigger Environment | Evidence |
|---|---|---|---|
| H6 | An event acknowledged to a peer is never processed | Remote join in progress, multi-process, restart | `58b1581` |
| H7 | An event accepted during partial state that would be rejected under full state remains effective after completion | State completion after remote join, mid-way restart | `f972c06` and design docs (partial corroboration only) |
| H8 | An observer receives a device-change notification, queries and fails to find the corresponding key, and considers its view up to date | Publication precedes persistence, cross-process lag | `4606d3d` |
| H9 | A local user still has a pending invite or knock while the room disappears from their view, or a rejected invite remains visible | Local server is not in the room | `d54c020`, `6367e90` |

P3, Keys and delivery (`cryptoStore` and server key directory):

| # | Falsifiable Statement | Trigger Environment | Evidence |
|---|---|---|---|
| H10 | The same one-time key is handed out to two claimants | Concurrent claims, crash/restart | Locus |
| H11 | A room-key message is treated as acknowledged before the receiving device persists it, causing permanent loss afterward | Client crashes between receipt and disk persistence | Locus |
| H12 | A higher-quality key in key backup is overwritten by a lower-quality one, or an upload for an old backup version pollutes a new version | Multi-device concurrent uploads, backup reset | Locus |
| H13 | An invitee receives past keys disallowed by room history visibility | Concurrent invite and visibility change | Locus |

P4, Client boundaries:

| # | Falsifiable Statement | Trigger Environment | Evidence |
|---|---|---|---|
| H14 | Permissions granted to one widget carry over to different content, origin, or room, or remain effective after revocation | Widget definition modified by another party, redirect | `777c3e1`, `ae02705` |
| H15 | An integration manager invites others into a room without user confirmation | Malicious integration manager | `e602329` |
| H16 | After logout or session takeover by another instance, the original instance can still read or write keys or credentials | Multiple tabs, interrupted cleanup | Locus |

These hazards depend on value relationships across time or arrival orderings that C4 edges and standard type checking cannot rule out.

**`ssot-iterate` Queue**

| Priority | Area | `target` | Corresponding Hazards |
|---|---|---|---|
| 1 | Event admission and state resolution | `synapse/synapse/event_auth.py`, `synapse/synapse/state`, `synapse/synapse/federation` | H1–H5 |
| 2 | Membership and remote joins | `synapse/synapse/handlers` | H6, H7, H9 |
| 3 | Device and key directory, backup, delivery | `synapse/synapse/handlers`, `synapse/synapse/storage` | H8, H10–H12 |
| 4 | Client trust decisions and session lifecycle | `element-web/apps/web/src` | H11, H13, H16 |
| 5 | Third-party content authorization | `element-web/apps/web/src/stores/widgets`, `element-web/apps/desktop/src` | H14, H15 |

## 4. Peripheral Noise Elimination List

All items below stop at C4 or remain in implementation code without formalization.

**`synapse`**
- Database driver and dialect adaptation, background data migrations, query and index optimization, state-delta compression, and physical history-purging strategies.
- Rust porting layer, cross-language async bridging, TLS library selection, and serialization codecs.
- Configuration parsing and schemas, container images, worker startup scripts, packaging, CI, and dependency upgrades.
- Metrics, logging, tracing, and rate-limit thresholds.
- Media thumbnails and URL previews, user/room directory search, room summaries, statistics, and thread aggregation.
- Routine CRUD for presence, typing indicators, profiles, account data, and push rules.
- Admin APIs, server notices and system notifications, consent pages, emails, and templates.
- Third-party module plugin interfaces themselves, and application-service delivery mechanics.

**`element-web`**
- Component styling, layout, theming, accessibility polish, visual baselines, and i18n copy.
- Timeline virtual scrolling, room-list sorting and grouping, space navigation, menus, and dialogs.
- Rich-text editor, Markdown and link rendering, emoji, media metadata sanitization, and voice waveforms.
- Telemetry and bug reporting, updater, tray, spellchecker, and window state.
- Test frameworks and E2E test-stability fixes.

Leaving items in implementation code does not mean skipping tests. Rendering sanitization, Content Security Policy, outbound address restrictions, and login redirect-URL validation (`431cddd`, `5425cc3`) are security controls that must keep implementation-side tests.

## 5. `candidate legacy invariant`s & Human Decisions

None of the items below may be recorded as established constraints by default or silently discarded.

| # | Current Behavior | Decision Needed |
|---|---|---|
| D1 | By default, room keys are sent to unverified devices too; anomalies on a verified identity do not block sending. Code comments note plans to tighten once UI matures. "Exclude insecure devices" is an off-by-default experimental flag | Under the untrusted-homeserver model, is the current default a long-term contract or a transitional state? |
| D2 | "Send only to verified devices" is off by default | Is this part of the product commitment? |
| D3 | Room membership and history visibility are supplied by server state, and the client relies on them when deciding whether to share past keys upon invite. Whether the external library performs extra checks was not inspected here | Is a malicious homeserver injecting members/devices or forging visibility in the threat model? |
| D4 | Exhausting one-time keys falls back to a reusable fallback key | Is the resulting weakening of forward secrecy acceptable? |
| D5 | Key-backup overwrite checks trust the uploader's self-reported "verified" flag | Is allowing any device on the same account to influence backup priority acceptable? |
| D6 | Administrators can open a window allowing users to replace master identity keys without re-authentication | Under what conditions does this exception apply? |
| D7 | After a federated peer is offline for an extended period, only newer events per room are actively pushed; older ones rely on peer backfill | How strong is the peer-convergence guarantee? |
| D8 | Rooms are usable during partial state, with authorization checks explicitly documented as best-effort approximations | What deviations are acceptable, and what remediation is required after completion? |
| D9 | The "own membership at the time" annotation in sync responses is simply omitted when unavailable (`6dfa482`) | Is omission allowed? May clients rely on this annotation? |
| D10 | An undocumented temporary switch prevents local users from enabling room encryption (`88121e8`) | How does this coexist with the E2EE promise, and when will it be removed? |
| D11 | The client's local keystore is stored unencrypted when no protection key is supplied | Is encryption at rest left to each platform? |
| D12 | Interoperability between old and new versions during rolling worker upgrades is explicitly unsupported | Should mixed versions be excluded from the fault model? (Recommend excluding and recording as a `domain assumption`) |
| D13 | Invites to deactivated users are now rejected (`5c580eb`) | Do invites left pending before the fix need handling? |

**Scope Question to Settle Before Scoping**: Whether `matrix-js-sdk` and its cryptographic library are brought into the `SuD` or kept as `TCB` with `domain assumption`s only. This determines how deeply H10–H13 and D1–D3 can be formalized. Recommend treating them as `TCB` initially and modeling only the client's policy decisions.