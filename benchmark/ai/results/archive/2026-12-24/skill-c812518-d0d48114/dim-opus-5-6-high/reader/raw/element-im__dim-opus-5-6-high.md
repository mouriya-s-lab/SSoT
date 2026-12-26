Read-only triage is complete for both repositories. **There was one accidental write.** A docstring script I ran left two git-ignored Python bytecode cache folders in the Synapse clone, at `synapse/types/__pycache__` and `synapse/logging/__pycache__`. No tracked file changed. I left them there because your rules also forbid deletions; they are safe to remove.

# SSoT Inbound Triage: Element IM

## 1. Hotspot Ranking & True-vs-False-Positive Split

**How far to trust this ranking**
- **Short history:** both clones are shallow, covering 2026-11-26 to 12-23 for Synapse and 12-16 to 12-23 for Element Web. Low churn here does not mean an area is stable.
- **Corrected counts:** the oldest commit in each clone appears to touch every file. I excluded it, leaving 78 non-merge commits in Synapse and 49 in Element Web. Line churn was unavailable.
- **Fix labels are unreliable:** the scanner tags some features as fixes (e.g. `5c580eb`), so I classified by cause.
- **Evidence source:** causes come from commit messages and PR text, not from reading diffs.

### Genuine `churn-hotspot`s

| Rank | Cluster | Commits | What kept breaking | Key commits |
|---|---|---:|---|---|
| 1 | Federated membership and event admission | 8 | Forged or out-of-band invites gained authority; events depending on rejected events were admitted; events were lost during a remote join | `7632d3e`, `6f0c63a`, `30802f9`, `58b1581`, `d54c020` |
| 2 | Event identity: signing, redaction, authorisation | 6, overlaps rank 1 | The event that was signed or exempted could differ from the event that was authorised | `9235e9f`, `0276c93` (the latter counted under inbound federation) |
| 3 | Embedded-content authority in the client | 3, linking 6 security advisories | Widgets or integration managers acted without valid user consent | `777c3e1`, `ae02705`, `e602329` |
| 4 | Room state history | 4 | Retention and purge rules changed along with the storage form; motive was efficiency, but the safety condition moved | `5b30e5a`, `36f2cb3`, `1747d4b`, `e91bcd8` |
| 5 | Client-visible room state in sync | 2, plus `6dfa482` | Declined invites stayed pending; rooms stayed incomplete after partial state resolved; sync failed on a lagging view | `6367e90`, `f972c06` |
| 6 | Device and key publication | 1 causal fix | A device was announced before its keys could be read | `4606d3d` |

### `feature-churn false positive`s

| Cluster | Commits | Why it is excluded |
|---|---:|---|
| Rust dependency manifest | 11 | Version maintenance |
| Container and worker launch scripts | 7 | Packaging and configuration |
| New Rust database driver | 6 | Driver port and performance |
| New Rust federation transport | 4 | Port in progress; the resolver work states nothing calls it yet |
| Client translations | 9 | Text churn |
| Shared UI components and visual baselines | 11 | Layout, accessibility and snapshots |
| Upload metadata stripping | 4 | File-format parsers |
| New timeline view | 2 | Experimental UI; real read-receipt defects, but testable locally |
| Recovery and offline-device settings | 2 | Mostly UI replacement; the underlying key lifecycle is still a locus |
| Thread participation and server-notice staleness (`9f361a7`, `ff7a0ae`, `aaab456`) | 3 | Real defects, but local invalidation mistakes suited to regression tests |
| Cross-runtime cancellation (`741878d`, `f5de0a9`) | 2 | Real defects in a language bridge, not domain semantics |

**Quiet but still selected:** state resolution, server replication, client device-trust monitoring and client session lifecycle had no commits in the window. They qualify only as `architectural locus`.

## 2. C4 Baseline & `SuD scoping`

**Primary `system`: Element IM**, meaning the Element client plus one Synapse homeserver deployment. Remote homeservers are external even when they also run Synapse. Widgets, bridges and modules must not become the subject, which would be `scope inversion`.

### Containers and stores

| Side | Element | Kind | Responsibility |
|---|---|---|---|
| Client | Web client | container | Runs the user session, encryption, room views and consent decisions |
| Client | Media service worker | container | Attaches the user's authority to media requests |
| Client | Desktop shell | container, optional | Hosts the web client; brokers OS secrets, device permissions and local search |
| Client | Local session and crypto store | store | Holds device identity, message keys and sync progress |
| Client | Desktop secret and settings store | store, optional | Holds OS-protected secrets and saved permission answers |
| Client | Local message search index | store, optional | Holds searchable decrypted content |
| Server | Homeserver main process | container | Runs every server role by default, and any role not delegated |
| Server | Homeserver worker pool | container, optional | Runs delegated roles as separate processes |
| Server | Replication bus | container, optional | Relays change notices between server processes |
| Server | Main database | store | Holds events, membership, accounts, devices, public keys, queued messages and encrypted backups |
| Server | Room state history | store | Holds room state at each point in history; can be hosted in a separate database |
| Server | Media store | store | Holds local media and copies of remote media |
| Server | Server signing identity | store | Holds the private key that proves the homeserver's identity |

**Avoiding an `unexpanded monolith black-box`:** the homeserver process holds most of the critical loci, so expand it first. Candidate coarse parts are:
- Client access and sync
- Room event admission and persistence
- Inbound federation
- Outbound federation
- Device and key directory
- Asynchronous delivery
- Media

### Actors and external systems
- **Actors:** user, room administrator, homeserver operator.
- **Federation:** remote homeservers, key notary servers, room policy servers.
- **Identity:** Matrix Authentication Service, legacy single sign-on providers, identity servers.
- **Delivery:** push gateways, email, application services and bridges.
- **Embedded and real-time:** widgets, integration managers, conference media servers, call relay servers.

### Trust boundaries

| Boundary | Trust rule |
|---|---|
| Client ↔ own homeserver | Trusted for availability and routing. Not trusted for message plaintext, device authenticity or consent |
| Homeserver ↔ remote homeservers | Mutually untrusted. Every event must be independently verified and authorised |
| Client ↔ widgets and integration managers | Potentially hostile. Authority comes only from the user |
| Client ↔ decrypted attachments | Hostile content, displayed in an isolated origin |
| Between server processes | Private operator network; documented as unencrypted, with optional peer authentication |
| Client and server ↔ installed modules | Code running inside the host process, so part of the `TCB` |
| Client ↔ external Matrix crypto SDK | In-process `TCB`. Message encryption and device verification live here, outside both repositories |

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

Evidence levels: **H** = confirmed by fix history, **D** = described in design or module documentation, **L** = inferred from the locus, with no failure observed. All are candidates for `ssot-judge`, not approved contracts.

### Priority 1: Room authority

**A. Event authorisation, redaction and state resolution** (`value algebra`)
- **A1 (L):** Two honest servers hold the same events and room version but derive different current state because the events arrived in a different order.
- **A2 (H):** An event is accepted because it relies on another event that was rejected in the same batch.
- **A3 (H):** A signature or exemption is checked on one form of an event while a different form is authorised or sent. A server can then forge an invite from another server's user.
- *Why modelling helps:* each version of the event is well-formed, so compilation cannot expose order dependence or identity drift.

**B. Membership across the room boundary** (`fault/concurrency boundary`)
- **B1 (H):** An invite received outside the room's history admits a user to a private room whose actual state never invited them.
- **B2 (H):** A user declines an invite or withdraws a knock, but clients continue to show it as pending.
- **B3 (H):** A user forgets a room while an invite is unresolved, hiding it locally while it stays pending elsewhere.

**C. Inbound federation admission** (`fault/concurrency boundary`)
- **C1 (H):** The server acknowledges a remote batch, then loses an event because a join is still completing. The sender has no reason to resend it.
- **C2 (D):** A process stops after acknowledgement, and a received event is neither processed nor deliberately rejected after recovery.
- **C3 (D/H):** A room joined with partial state never converges to the fully verified result, or clients are never told that it did.

**D. Event graph and room state history** (`source-of-truth store`)
- **D1 (D):** Purge removes historical state while an event being saved still needs it, leaving an accepted event whose room state cannot be reconstructed.
- **D2 (D):** Purge removes state that no event references directly but that later state depends on.
- **D3 (D):** A crash between the event store and a separately hosted state store leaves one referring to missing data in the other.

### Priority 2: End-to-end encryption continuity

**E. Device and key directory** (`source-of-truth store`)
- **E1 (H):** Another user learns of a device before its keys are readable, records the device list as current, and cannot encrypt to that device.
- **E2 (L):** Two senders receive the same one-time key. Deliberate reuse of a fallback key must be modelled separately.
- **E3 (D):** After missed federation updates, a remote user's old device list is treated as current, so new devices miss keys or removed devices keep receiving them.

**F. Encrypted device mailbox and client persistence** (`fault/concurrency boundary`)
- **F1 (L):** The client advances its sync position before saving a received key, then crashes. The server treats the new position as receipt and deletes the only queued copy, so messages become permanently unreadable.
- *Why modelling helps:* each side can be correct alone; only the crash interleaving exposes the loss.

**G. Client device trust and recovery** (`fault/concurrency boundary`)
- **G1 (L):** The homeserver adds a device to an account and the client presents or uses it as user-verified.
- **G2 (L):** Incomplete or stale server data makes the client recommend an identity reset while recovery is still possible, causing avoidable key loss.
- **G3 (L):** The homeserver substitutes backup information and the client uploads message keys to a backup the user does not control. Protection against this belongs to the external SDK and was not inspected.

**H. Client session and local secrets** (`source-of-truth store`)
- **H1 (D):** Two running client instances use the same device identity at once and corrupt or diverge its encryption state.
- **H2 (D):** A temporarily unreadable OS secret is treated as absent and replaced, turning a transient fault into permanent session or key loss.

**I. Encrypted key backup** (`source-of-truth store` with a `value algebra`)
- **I1 (L):** A less useful key replaces a better one, or the result depends on upload order.
- **I2 (D):** A client keeps writing to a superseded backup and believes its keys are recoverable.

### Priority 3: Delivery and delegated authority

**J. Server change streams** (`fault/concurrency boundary`)
- **J1 (D):** Writes finish out of order, a reader advances past an unfinished one, and a client permanently skips that change.
- **J2 (H):** A sync process combines new room state with an outdated view of an event and fails the user's whole sync.

**K. Outbound federation recovery** (`fault/concurrency boundary`)
- **K1 (D):** After an outage or restart, delivery progress moves past a room that still has undelivered changes, and the destination never learns it is behind.

**L. Widget and integration consent** (`fault/concurrency boundary`)
- **L1 (H):** Data controlled by the homeserver, a room member or a widget is accepted as user approval.
- **L2 (D):** Approval for one location or destination carries over after the widget loads something else.

**M. Application service delivery** (`fault/concurrency boundary`)
- **M1 (H):** One failed service interrupts startup recovery, leaving other failed services without delivery until restart (`648653a`).

**Suggested `ssot-iterate` order:** A → B and C → D → E and F → G and H → I → L → J → K → M. Judge A first, because B, C and D depend on its definition of a valid event and resolved state.

## 4. Peripheral Noise Elimination List

These stay in code, or at most as a C4 element.

**Client**
- Visual components, themes, layout, accessibility, animation and translations
- Timeline rendering, scrolling, composer, emoji, formatting and link handling
- Room list ordering, notification presentation, typing display and local echo
- Media previews, document viewers, thumbnails and upload metadata stripping
- Search tokenisation, ranking and history crawling
- Desktop tray, updater, spell-check, window handling and code signing
- Analytics, diagnostics, developer tools and experimental feature switches

**Server**
- Database driver, query tuning, indexing and background data rewrites
- Compact encoding of state history; only the retention and readability rules in D matter
- Auth-graph reachability acceleration
- Federation transport, name resolution and secure-connection setup. Blocking internal addresses needs security tests, not a model
- Request parsing, serialisation, configuration and language bindings
- Profiles, room directory, user directory, statistics, reports and administration endpoints
- Presence, typing, read receipts, tags, push-rule evaluation and email templates
- Link previews, thumbnails and media storage adapters
- Legacy sign-in adapters, captcha and registration variants
- Call-token forwarding and experimental sign-in rendezvous
- Rate limits, metrics, logging and tracing

**Repository-wide**
- Packaging, container scripts, build pipelines, dependencies, tests, snapshots, documentation and sample modules

## 5. `candidate legacy invariant`s & Human Decisions

### Scope decisions

| # | Decision | Options |
|---|---|---|
| S1 | Is the external crypto SDK in scope? The client follows its moving development branch | **Recommended:** treat it as a `TCB` with explicit `domain assumption`s. Alternative: add its repository and triage it. Without one of these, F1, G1 and G3 cannot be settled |
| S2 | How should server processes be drawn? | **Recommended:** main process plus optional worker pool, then expand by responsibility. Alternative: one container per major role, which fits large deployments but misrepresents the default single-process mode |
| S3 | One system or two? | **Recommended:** one Element IM system with explicit trust domains. Alternative: separate client and homeserver systems, which highlights distrust but splits end-to-end requirements |

### Constraints needing confirmation

| # | Observed behaviour | Question |
|---|---|---|
| C1 | By default, the client does not exclude insecure devices from encrypted messaging; strict exclusion is experimental | Is this a permanent compatibility promise or a transitional compromise? |
| C2 | Homeserver-published settings can disable encryption for new rooms. Synapse also has an undocumented, explicitly temporary option blocking encryption setup | May an otherwise untrusted homeserver downgrade new conversations, and must users be told? |
| C3 | If creating the desktop search secret fails, the index falls back to a fixed built-in passphrase | Is weaker protection acceptable, or should search be disabled? |
| C4 | Some Linux desktops may store secrets without system keychain protection | Is this supported, and must the user consent? |
| C5 | During a partial join, the server may temporarily accept or reject events incorrectly and skips one admission check | Which temporary errors are acceptable, and must clients be told? |
| C6 | Recovering destinations may receive only recent room events and must fetch the rest themselves | Is the guarantee complete delivery, or eventual discoverability? |
| C7 | The server treats a later client sync position as proof that queued encrypted messages arrived | Is durable client storage before advancing a formal client obligation? |
| C8 | Backup replacement relies on quality claims made by the client, which the server cannot verify | Is this ordering normative, and who is responsible for false claims? |
| C9 | Older room versions keep older authorisation and resolution rules | Which versions are in scope? Behaviour must not be unified silently |
| C10 | Signing-key lookup trusts matrix.org as a notary by default | Is this central dependency intended in a decentralised system? |
| C11 | An unavailable room policy server causes events to be refused, while an invalid policy configuration is ignored | Is this mix of fail-closed and fail-open behaviour intended? |
| C12 | Expired messages are hidden before physical deletion, a room's last message is never deleted, and redacted originals may be kept for a time | Is the promise invisibility or erasure? |
| C13 | Media uploaded before authenticated access was enabled stays publicly retrievable | Is this permanent, or does it need a migration deadline? |
| C14 | Mixed-version server processes may cause temporary outages, provided no lasting damage occurs | Is self-healing after upgrade a required guarantee? |
| C15 | Rolling back across the new state-history form makes purging unsafe for storage growth | Is this only an operator warning, or must the system prevent it? |
| C16 | Invites to deactivated users are now refused, including over federation (`5c580eb`) | Is this a lasting membership rule or a local policy? |

**Decide first:** S1, C1, C2 and C7. They set the end-to-end encryption guarantee and determine which Priority 2 hazards can be formalised.