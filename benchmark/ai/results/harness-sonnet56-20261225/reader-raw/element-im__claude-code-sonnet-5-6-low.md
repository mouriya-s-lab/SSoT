I have completed read-only hotspot exploration and key commit verification across both repositories; below is the final triage report.

# Element IM Inbound Triage Report (`ssot:hotspot` + `ssot:reader`, Read-Only)

**Scope and Limitations**
- Both roles were performed directly by the main session without dispatching separate subagents. Both repositories had clean working trees after exploration.
- Git history is very shallow: ~50 commits in `element-web` (2026-12-16 to 12-23) and ~80 commits in `synapse` (late November to 12-23). Hotspot findings reflect only the recent window; low churn does not imply stability.
- The E2EE cryptographic engine lives in the external dependency `matrix-js-sdk`, outside both repositories. This report covers only how the client uses it.

## 1. Hotspot Ranking & True-vs-False-Positive Split

### True `churn-hotspot`s (by Priority)

| # | Hotspot Cluster | Evidence | Reconstructed Faults |
|---|---|---|---|
| 1 | Federation inbound event authorization and signatures | `7632d3e`, `0276c93`, `9235e9f`, `6f0c63a`, `30802f9` (all security advisory fixes) | Remote servers could admit local users into private rooms, forge invites, trick the local server into signing arbitrary events, or bypass room authorization |
| 2 | Divergence between out-of-band membership and local room views | `d54c020` (#20501), `6367e90` (#20438), `7632d3e` | When the server is not in the room, invite, knock, or rejection state diverges from room state |
| 3 | Remote joins, partial state, and multi-process handoff | `58b1581` (#20383), `f972c06` (#20484) | Events acknowledged as received are lost; client views stay stale long after state completion |
| 4 | Visibility ordering of device-key publication | `4606d3d` (#20585) | Other users receive a new-device notification first, query and see a device without keys, and treat their view as up to date |
| 5 | History purging and state-snapshot dependencies | `5b30e5a` (#20603), `36f2cb3` (#20608), `1747d4b` | Purging history rewrites or deletes state still depended upon |
| 6 | Client widget and integration-manager authorization | `777c3e1`, `ae02705`, `e602329` (multiple security advisories) | Untrusted embedded content performs actions using the user's identity, permissions, or devices |
| 7 | Client key recovery and dehydrated devices | `d4b7993` (#36317), `f77f44d` (#36339) | Primarily flow convergence and new features (medium signal); value comes from `locus` rather than fix density |

### `feature-churn false positive`
- **Copy and snapshots**: i18n strings, visual baseline screenshots, component snapshots, UserMenu and Space panel styling.
- **Build and dependencies**: `rust/Cargo.toml`, dependabot, Docker scripts, release commits, changelogs.
- **Transport and database driver ports**: Rust federation client (TLS, address resolution, cancellation propagation) and Rust Postgres backend. Fix density is high, but they are adapter layers. Outbound address-blocking policy is listed separately in Section 5.
- **Media metadata sanitization**: The EXIF sanitizer series is a codec feature expansion.
- **Cache-invalidation fixes**: `9f361a7`, `ff7a0ae`, `aaab456` are stale derived views; leave in implementation code and tests.
- **UI timing**: splash screen, new timeline unread state, composer reply preview.
- **Other**: duplicate appservice restarter startup, SSO redirect scheme validation (input-validation security fix).

## 2. C4 Baseline & `SuD scoping`

**Primary `system`**: Element IM, comprising the Element client and Synapse homeserver in this project.

**Actors**: end users, homeserver administrators.

**`#external`**:
- Remote Matrix homeservers
- Identity providers (OIDC / SSO / authentication services)
- Identity server (third-party invites)
- Push gateway
- Application services
- Widgets and integration managers
- Real-time call backends
- Room policy services

**Container Layer (kept coarse-grained)**

| Element | Kind | Responsibility |
|---|---|---|
| Element client app | `container` | Sessions, sync, timeline rendering, E2EE operations, and device-trust decisions |
| Desktop shell | `container` | Hosts the client and grants native capabilities and permissions |
| Client local persistence | `store` | Local source of truth for device identity, session keys, and sync cache |
| Local message search index (optional) | `store` | Local index of decrypted content |
| Homeserver service | `container` | Client and federation ingress, event authorization and persistence, state resolution |
| Homeserver database | `store` | Local server's events, memberships, accounts, device public keys, and encrypted key backups |
| Media store | `store` | Uploaded and remotely cached media |
| Inter-process replication channel | `container` | Delivers change notifications only in multi-worker deployments; not an authoritative source |

Worker decomposition belongs in deployment views and internal homeserver `component`s, not at the top level. To avoid an `unexpanded monolith black-box`, the homeserver should drill down into these `component`s: event admission and authorization, state resolution, membership coordination, E2EE key directory and distribution, federation send/receive, and single-writer/replication. Merge the rest into one peripheral block.

**Trust Boundaries**
1. **Client vs. local homeserver**: For message plaintext and key authenticity, the homeserver is untrusted, though it remains authoritative for delivery and directories.
2. **Local homeserver vs. remote homeservers**: All remote inputs are untrusted.
3. **Client vs. widgets / integration managers**: Embedded content is untrusted.
4. **In-process extension modules**: Inside the homeserver trust domain; part of the `TCB`.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

### `source-of-truth store`

| Locus | Candidate Hazard (Must Be Falsifiable by Counterexample) | Evidence |
|---|---|---|
| Room event graph and current state | A rejected event, or an event depending on it, affects accepted room state | `6f0c63a` |
| Local user membership | A remote invite unsupported by room state serves as authorization for a local user to join a room | `7632d3e` |
| Device and cross-signing public-key directory | A device-change notification arrives before keys are queryable, causing the receiver to solidify an incomplete view | `4606d3d` |
| One-time key pool | The same one-time key is issued to two requesters | Locus inference only |
| Room key backup | An older version or lower-quality session key overwrites a better one; writes still target an old version after switching backup versions | Locus inference only |

### Stateless `value algebra`

| Locus | Candidate Hazard | Evidence |
|---|---|---|
| Event canonicalization, content hashing, signatures, and redaction | The content covered by signing or signature verification differs from the event actually authorized or sent | `9235e9f`, `0276c93` |
| Per-room-version authorization rules | Signature exemption is evaluated on a different event form than the one finally authorized | `0276c93`, `30802f9` |
| State resolution | The same set of forked states yields different outcomes under different arrival orders or on different servers | Almost no recent churn; included by locus |
| History visibility and room ACLs | Client APIs and federation APIs reach inconsistent visibility conclusions for the same event | `e781912` |
| Client device-trust determination | An unverified device or one with a changed identity is presented as trusted, or still receives session keys under an isolation policy | Locus inference only |

### `fault/concurrency boundary`

| Locus | Candidate Hazard | Evidence |
|---|---|---|
| Inbound events during remote join | An event is acknowledged to the sender yet never enters the local room | `58b1581` |
| Partial-state completion | An event that should be rejected under full state is accepted during incomplete state, or subscribers never observe the correction after completion | `f972c06` confirms the second half |
| Single-writer and replication catch-up | A reader advances its cursor past writes that are not yet visible, permanently missing changes | Locus inference only |
| Outbound federation and to-device delivery | A crash/restart drops to-device messages or device changes so the recipient cannot decrypt, or redelivery produces duplicate effects | Locus inference only |
| History purging and concurrent writes | Purging deletes state still depended upon by retained events | `5b30e5a` |
| Client key setup and recovery flow | After mid-flow interruption, the client considers recovery available while a new device cannot retrieve historical keys | `d4b7993`, medium signal |
| Widget authorization | A single grant carries over to a different recipient, room, or capability | `777c3e1`, `e602329` |

**Recommended `ssot-iterate` Order**
1. Event admission and signatures (including out-of-band membership)
2. E2EE key directory, distribution, and trust determination
3. Remote join, partial state, and delivery handoff
4. State resolution and room versions
5. Widget authorization
6. History purging and single-writer replication

Whether to create a `theory`, `contract`, or `behavior` module must still be decided by `ssot-judge` under the `formalization admission criteria`.

## 4. Peripheral Noise Elimination List

The following remain at C4 or in implementation code without formalization:
- **Client presentation**: UI components, themes and CSS, layout and scroll virtualization, animations, i18n, accessibility announcements, emoji and rich-text editor, autocomplete, keyboard shortcuts.
- **Client periphery**: analytics and error reporting, rageshake, toasts, settings pages, devtools, desktop tray, updater, spellchecker, and installer hooks.
- **Media processing**: thumbnails, URL previews, EXIF sanitization, blurhash, audio/video recording and encoding.
- **Generic homeserver features**: routine CRUD for profiles, directories and search, statistics, server notices, email, consent, and admin APIs.
- **Performance mechanisms**: query optimization, indexing, caching and invalidation, background data migrations, and state-snapshot compression encodings.
- **Adapter layers**: Rust porting layers (database drivers, HTTP and TLS clients, async bridges), wire codecs, configuration parsing, worker startup scripts, packaging, metrics, and logging.
- **Standard protocol boilerplate**: SSO / OIDC / SAML / CAS integration wrappers, rate limiting, routine push-rule management.
- **Engineering infrastructure**: CI, builds, dependency upgrades, test fixtures.

Two exceptions: state-snapshot **encoding** is not modeled, but "purging must not lose depended-upon state" stays as a hazard; cache implementation is not modeled, but single-writer visibility ordering stays.

## 5. `candidate legacy invariant`s & Human Decisions

None of the items below may be written as established constraints without a decision:

| # | Item | Decision Needed |
|---|---|---|
| 1 | Third-party invites exempt sender-server signature verification (`0276c93`) | Accept as a protocol constraint fixed per room version, and where are its boundaries? |
| 2 | Out-of-band membership is a second membership record outside room state | Which is authoritative on conflict, and which actions may rely solely on it? |
| 3 | An undocumented switch can block local users from enabling room encryption (`88121e8`; commit message calls it a temporary measure) | Include in design? If so, "users can enable E2EE" does not hold unconditionally |
| 4 | Only outbound federation strictly validates port numbers; other entry points retain permissive parsing (`3dfc923`) | Should this legacy compatibility be kept long-term? |
| 5 | Replication compatibility posture during rolling worker upgrades (`5cc64d8`) | Is mixed-version execution part of the fault model? |
| 6 | Legacy authorization and state-resolution behavior across historical room versions | Should formalization cover all versions or only current versions? |
| 7 | Outbound address-blocking policy reimplemented in the porting layer (`5ac318d`, `2c163ce`) | Should it be listed as an SSRF security requirement? |
| 8 | Rooms can be used immediately under partial state | What weakening of authorization is acceptable during this window? |
| 9 | `matrix-js-sdk` and its cryptographic engine are outside the explored repositories, and the client tracks its development branch | Treat under `#external` trust assumptions, or add the repo into the `SuD`? |
| 10 | The "untrusted homeserver" threat model in the target description | Can the homeserver forge devices or identities? Verbatim requirements are needed for trust-on-first-use and unverified-device default policies |

**`REQ-*` Not Yet Captured**: Overview documentation and protocol specifications were not read in full during this round to extract verbatim requirements. Sources must be supplied before entering `ssot-requirement`, especially for item 10.