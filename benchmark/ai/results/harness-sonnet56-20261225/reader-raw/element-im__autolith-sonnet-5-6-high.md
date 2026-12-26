

```text
loaded skill: ssot
```



```text
loaded skill: ssot-c4
```



```text
loaded skill: ssot-migrate
```

Shallow history and possible partial clones both affect what the churn numbers mean, so I'm checking those first, then the remaining fix commits and the runtime topology.Before going further, one integrity check: `element-web` is a partial clone, so my `git show --stat` calls may have lazily fetched objects into its `.git`. I need to know that for the read-only rule.A few claims I want to use (key backup merge rule, mailbox retention, to-device dedup) aren't verified yet. I'll check them before writing.The backup replacement rule looks like it may not be a consistent ordering. That would be a significant hazard, so I'm reading the exact logic before claiming it.The merge rule is not a consistent ordering: two backup copies can each displace the other. Before I report it as a divergence, I'm checking it against the protocol text.Two more checks before writing: what the spec says about replacing backup keys, and whether the shallow-clone boundary commit is inflating the hotspot counts.Triage of `element-web` at `4825122` and `synapse` at `5c580eb`. No design directory exists yet.

**Read-only breach:** both checkouts are partial clones, so my `git show --stat` calls downloaded missing objects into `.git` (9 new packs in `element-web`, 8 in `synapse`), and `git status` refreshed the index. Working trees and HEADs are unchanged. I left the files in place and turned lazy fetching off afterwards.

The most actionable finding is **H5**: the server's key-backup replacement rule departs from the Matrix specification.

---

# Element IM: Inbound Triage Report

## 1. Hotspot Ranking & True-vs-False-Positive Split

**Evidence limits**
- History is shallow: `synapse` covers 26 Nov to 23 Dec (78 commits), `element-web` 16 to 23 Dec (49 commits).
- Line churn reads as zero, so ranking uses commit counts, fix counts and commit messages. Issue and PR bodies were not available.
- The oldest commit of each shallow history adds one change, often counted as a fix, to the files it holds.
- E2EE key handling, state resolution and replication show little or no fix activity in the window. They qualify below by architectural locus.

**Genuine churn hotspots**

| Rank | Cluster | Evidence | Observed failure |
|---|---|---|---|
| 1 | Membership held outside authoritative room state (remote invites, knocks, leaves) | `7632d3e`, `d54c020`, `6367e90`, `6dfa482`, `5c580eb` | Entry to private rooms through forged invites, pending invites hidden, client state diverging, memberships nobody can clear |
| 2 | Federated event admission and authenticity | `30802f9`, `0276c93`, `9235e9f`, `6f0c63a` | Forgeable invites, signed content differing from checked content, acceptance of events resting on rejected ones |
| 3 | Remote join and partial-state handoff across processes | `58b1581`, `f972c06` | Acknowledged events lost, clients never told the room completed |
| 4 | Authority delegated to widgets and integration managers | `777c3e1`, `e602329`, `ae02705` (security advisories) | Actions or device access beyond user approval. Low churn, high severity |
| 5 | Offline (dehydrated) device publication | `4606d3d`, client side `f77f44d` | Peers saw a new device without keys and treated their view as current |

**Feature-churn false positives**

| Area | Reason |
|---|---|
| Dependency manifests, CI, dependabot (top of the `synapse` ranking) | Build maintenance |
| Native rewrite of federation transport and database access, async cancellation bridging | Migration churn |
| Worker container scripts, worker docs | Deployment tooling |
| Translation strings, visual baselines, user menu and status | UI |
| Labs timeline, read markers, splash screen, composer preview | View behaviour |
| Media metadata sanitisers | Codecs |
| Room state storage compaction (`36f2cb3`, `5b30e5a`, `1747d4b`) | Performance. The obligation that retained history stays readable belongs in tests |
| Thread participation and server-notice staleness | Derived read views |

## 2. C4 Baseline & SuD Scoping

**System under design:** one federated messaging system made of the Element client and the Synapse homeserver. Desktop wrapper features, client modules, widgets and bridges are periphery.

**Actors:** end user, homeserver administrator.

**Containers**

| Container or store | Responsibility |
|---|---|
| Web client (browser application) | User interaction, sync, encryption through an embedded SDK |
| Desktop shell (privileged process) | Hosts the web client, operating system integration, secret custody |
| Client session and crypto store | Credentials, device identity, message keys |
| Desktop secret store | Protects the key guarding local data |
| Desktop message search index | Searchable local copy of message content |
| Homeserver main process | Client and federation APIs, coordination |
| Homeserver worker pool | Role-specialised processes for event writing, federation, sync, device and mailbox updates, background work |
| Replication relay (Redis) | Change notification between processes, optional shared cache |
| Homeserver database | Authority for accounts, rooms, device keys, mailboxes, key backups |
| Media store | Uploaded content |

**External systems:** remote homeservers, authentication and identity providers, identity server, push gateway, application services, widgets and integration manager, call component with its media backend, room policy server.

**Trust boundaries**
1. Client to its own homeserver: the server is untrusted for message content and device authenticity.
2. Homeserver to remote homeservers: all events and key data are untrusted until checked.
3. Client to embedded third-party content.
4. Desktop web content to the privileged desktop process.
5. Homeserver to application services, which hold delegated privileges.

**Scoping notes**
- The client depends on `matrix-js-sdk` (tracking its development branch) for encryption. Key sharing and trust evaluation therefore sit largely **outside both repositories**.
- Keep the homeserver at container level in the baseline and expand it first. Membership, event admission, state resolution and key services must not stay one opaque box.

## 3. Core Architectural Loci & Candidate Falsifiable Hazards

| ID | Locus | Falsifiable statement | Basis and fault environment |
|---|---|---|---|
| H1 | Source of truth: membership | Join, forget and sync decisions reflect the user's latest accepted membership, whether or not the server is in the room | Hotspot 1. Duplicate delivery, lagging workers |
| H2 | Value algebra and trust boundary: event admission | The content whose signature is checked is the content authorised, stored and forwarded, including redacted form. Nothing resting on a rejected event is accepted | Hotspot 2. Hostile remote server |
| H3 | Value algebra: state resolution | Servers holding the same events compute the same room state in any arrival order | Locus only. Partitions, late events |
| H4 | Fault boundary: join handoff | Every event acknowledged during a join is eventually processed and reaches clients | Hotspot 3. Cross-process routing, restart |
| H5 | Value algebra: key backup preference | The retained key copy is independent of upload order, and a verified copy is never displaced by an unverified one | **Current rule violates both** (read from source, not executed) |
| H6 | Source of truth: one-time keys | Each one-time key is issued at most once. After exhaustion only the designated reusable fallback key is issued | Locus only. Concurrent and retried claims |
| H7 | Concurrency boundary: device lists | No device change is visible before its keys, and each change eventually reaches every peer sharing an encrypted room | Hotspot 5, leaving and rejoining shared rooms |
| H8 | Source of truth: device mailbox | A key message is discarded only after the recipient has durably stored it. Federated redelivery causes no duplicate | The server treats an advancing sync position as receipt. Client crash, delayed redelivery |
| H9 | Concurrency boundary: client crypto state | At most one live client instance changes a session's crypto state | Source commentary admits a gap when a suspended tab resumes |
| H10 | Fault boundary: local secrets | A temporary secret-store failure never replaces an existing key or silently downgrades protection | Keychain unavailable, interrupted login |
| H11 | Trust boundary: embedded content | No widget or integration manager action exceeds explicit user approval | Hotspot 4 |

**H5 detail:** the [specification](https://raw.githubusercontent.com/matrix-org/matrix-spec/main/content/client-server-api/modules/end_to_end_encryption.md) ranks copies by verified status, then earliest starting position, then fewest forwarding hops. Synapse replaces the stored copy if the new one is better on *any* of the three in turn, without first requiring a tie on the earlier ones. Two consequences:
- An unverified copy that starts earlier replaces a verified one.
- Two copies that each win on a different criterion replace each other, which can lose readable history.

These properties range over orderings, histories and combinations of values, which C4 and compile checks do not cover.

**Proposed `ssot-iterate` order:** H5, H1, H2 with H3, H6 to H8, H4, H9 with H10, H11. Shared-algebra candidates for `ssot-judge`: membership transitions, event authorisation and redaction, state resolution, backup preference.

## 4. Peripheral Noise Elimination List

Leave these in implementation code.

**Client**
- Shared UI components, stories and visual baselines, themes, styling, translations
- Timeline rendering and scrolling, room list, menus, user status, composer, autocomplete, slash commands
- Media codecs, thumbnails, metadata sanitisers, audio and voice recording
- Desktop tray, menus, window state, auto-launch, spellcheck, updater, installer hooks, badges
- Feature modules, lint plugin, end-to-end tests, build scripts, dependency patches

**Homeserver**
- Database drivers, connection handling, indexing, derived read views, state storage compaction
- Federation transport mechanics (name resolution, TLS, address parsing), async bridging
- Configuration schema, container and packaging scripts, metrics, logging, tracing, benchmarks
- Presence, typing, receipts, push rules, user directory, search, profiles, account data
- Admin APIs, statistics, rate limiting, server notices, sign-in rendezvous relay, thumbnails

The outbound address blocklist and destination validation were ported to native code. Cover parity with tests rather than formal models.

## 5. Candidate Legacy Invariants & Human Decisions

| # | Observed constraint | Decision needed |
|---|---|---|
| 1 | Backup replacement departs from the specification (H5) | Align with the specification (recommended), or keep for compatibility |
| 2 | By default, the client does not exclude devices lacking owner cross-signing. Exclusion is a labs option, and a source note defers stricter handling of verified-user problems until the UI improves. SDK behaviour was not inspected | Is this acceptable against an untrusted server that can add devices? The specification advises against sending keys to such devices by default |
| 3 | Server-published client configuration can force encryption off for new rooms | Does the threat model let the homeserver decide this? |
| 4 | An undocumented, temporary server option blocks local users from setting up encryption | Supported behaviour or stopgap to remove? |
| 5 | The client crypto store can open without an encryption key, and credentials can be stored unencrypted if no local key can be made | Accept degraded protection, or refuse to continue? |
| 6 | Cached device lists are dropped once no room is shared. Old messages from users on vanished servers may become undecryptable | Accept, or retain the cached data? |
| 7 | The one-time key ceiling is sized around client library limits, and fallback behaviour with application services is ambiguous | Is the ceiling a contract? What is the fallback rule? |
| 8 | Invites to deactivated users are now refused, including remote ones | Accept that remote servers can infer deactivation? |
| 9 | Client invites opt into sharing encrypted history | Who is entitled to history, given that membership comes from the server? |
| 10 | Metadata removal blocks the send on failure for supported formats and passes other types unchanged | Is this the privacy promise? |
| 11 | Opening a second client instance shuts down the first | Product requirement or workaround? |
| 12 | Sessions with the legacy crypto store are refused and cannot be migrated | Confirm as permanent |
| 13 | Mixed-version workers may fail temporarily during rolling upgrades, provided there is no lasting damage and service self-heals | Adopt as a system requirement? |
| 14 | Encryption logic lives in an external SDK | Bring it into scope, or record it as a trusted assumption? |

**Boundary choices still open**
- One system containing client and homeserver (used here), or two designs joined by the protocol. One system keeps end-to-end properties such as H7 and H8 in view.
- One worker pool box (used here), or separate containers per writer role. Split them if H4 or H7 modelling needs the roles.