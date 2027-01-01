

```text
loaded skill: ssot
```



```text
loaded skill: ssot-c4
```



```text
loaded skill: ssot-migrate
```

# Element IM: Inbound SSoT Triage

## 1. Hotspot Ranking & True-vs-False-Positive Split

**Evidence limits**
- Both clones are shallow. `synapse` has 78 analyzed commits (40 fixes) over about four weeks, and `element-web` has 49 (14 fixes) over about one week.
- Line-churn figures are all zero, so ranking rests on commit and fix counts.
- State resolution and key verification show no usable history. They are selected as architectural loci.

Counts are commits/fixes.

**True `churn-hotspot`s, in priority order**

| Rank | Area | Signal | What keeps breaking |
|---|---|---|---|
| 1 | Server: membership and event authorization across federation (federation handling 6/3, room membership 4/3, inbound federation 4/2, event construction 3/2) | Security release set #243, #244, #245, #253, #254 | Forged or unauthorized invites and joins were accepted. Signed content could differ from checked content. |
| 2 | Server: convergence of membership and sync views | #20383, #20483, #18182, #19858, #20501, #20497 | Events lost during a join, rooms or departures never reaching clients, stale or early views across processes |
| 3 | Server: device-key publication | #20563 (`4606d3d`) | A device was announced before its keys were available, and peers treated the keyless view as current. |
| 4 | Server: retention of room state under purge and compaction (state store 4/1) | `5b30e5a`, `36f2cb3`, `1747d4b` | Loss of history that is still referenced is the risk. The storage-size work itself is tuning. |
| 5 | Client: widget and integration-manager authority | Advisories in private#45, #47, #48 | Third-party content could obtain permissions or act for the user without adequate consent. |
| 6 | Client: session start, recovery and offline-device flows (session shell 3/1, secret access 3/1) | #36317, #36339, #36373 | Startup ordering hang. Recovery flows were consolidated, and this is partly feature work. |

**`feature-churn false positive`s**

| Area | Signal | Reason |
|---|---|---|
| Rust dependency manifest, dependabot, CI | 12/9, 4/4 | Build and dependency upkeep |
| Worker container scripts and worker docs | 5/5, 3/3 | Deployment configuration |
| Rust federation client and Postgres driver port | 5/5 | Porting work. Outbound address blocking and TLS stay on the trust-boundary watch list. |
| Translation strings, changelogs, config schema | 7/2, 12/2, 5/3 | Text and configuration |
| Media metadata sanitisers | 5/0 | Codec feature work (see section 5 for the privacy promise) |
| User menu, status, space layout, snapshots, visual baselines | up to 3/2 | UI |
| New timeline (labs), including unread fix #35997 | 3/1 | View-layer feature under construction |

## 2. C4 Baseline & `SuD scoping`

**Primary `system`:** Element IM, comprising the Element client and the Synapse homeserver as one operator deploys them.

**Actors:** end user, room administrator or moderator, server operator.

**Containers**

| Container or `store` | Responsibility | Trust domain |
|---|---|---|
| Web client | User interaction, encryption and decryption, device trust decisions | User device |
| Desktop shell | Hosts the web client and mediates operating-system privileges | User device |
| Client persistent `store` | Session, device identity and message keys | User device |
| Desktop search-index `store` | Searchable local copy of message content | User device |
| Homeserver main process | Client and federation surface, coordination | Server operator |
| Homeserver workers | Role-split request handling, event persistence, federation sending | Server operator |
| Replication channel | Passes change notices between server processes | Server operator |
| Homeserver database `store` | Authority for accounts, room events and state, public device keys, encrypted key backups | Server operator |
| Media `store` | Uploaded and cached remote media | Server operator |

The workers and replication channel are optional. A single-process deployment omits them.

**External systems:** remote homeservers, notary key servers, identity server, integration manager, embedded widgets, calling service, application services, delegated authentication and SSO providers, push gateway, policy server, URL-preview targets.

**Client crypto dependency:** `matrix-js-sdk` and its crypto core run inside the web client and are not in the provided repositories. Record their guarantees as `domain assumption`s.

**Trust boundaries**
1. Client to its own homeserver. The server is untrusted for message confidentiality and device authenticity, while it is relied on for delivery and availability.
2. Homeserver to remote homeservers. Every inbound claim is adversarial until authorized.
3. Client to widgets and integration managers.
4. Web content to desktop host privileges.
5. Homeserver to application services, authentication providers and arbitrary outbound destinations.

**Scoping cautions**
- Keep widgets, bridges and integration managers external, to avoid `scope inversion`.
- The homeserver and client each concentrate several loci. Expand them to components only during the matching iteration, to avoid an `unexpanded monolith black-box`.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

Listed in recommended `ssot-iterate` order.

**L1. Event authorization and membership** (`value algebra` and trust boundary)
- H1: A remote server can cause a local user to enter a restricted room without an invitation that the room's state authorizes.
- H2: An event depending on a rejected event is accepted because both arrive together.
- H3: The content that was signed or authorized differs from the content persisted or relayed, including after redaction.

**L2. Room state resolution** (`value algebra`, architectural locus only)
- H4: Two honest servers holding the same event set resolve different membership or power state.
- H5: A late or backdated event revives authority that had been revoked.

**L3. Membership convergence across join, leave and multiple processes** (`source-of-truth store` and `fault/concurrency boundary`)
- H6: An event acknowledged to a remote server during an in-progress join is permanently lost.
- H7: A rejected or rescinded invite stays pending for a client indefinitely.
- H8: A room joined with incomplete state is never corrected for clients after completion.
- H9: A restart or lagging process exposes membership that contradicts the authoritative record.

**L4. Device identity and key distribution** (`source-of-truth store` and trust boundary)
- H10: A homeserver adds or replaces a device or user identity, and a client sends it message keys without the trust change being observable.
- H11: A device is announced before its keys are retrievable, and peers keep the stale view.
- H12: One single-use key is handed to two requesters.
- H13: A removed member or device can decrypt messages sent after its removal.

**L5. Recovery, key backup and offline device** (`source-of-truth store` and `fault/concurrency boundary`)
- H14: A client accepts or uploads to a backup that its user's identity does not authenticate.
- H15: An interrupted recovery reset leaves the user told that history is recoverable when it is not.

H10 and H12 to H15 come from locus analysis. No fix history here confirms them, and much of the behavior depends on the external crypto library.

**L6. History retention and purge** (`source-of-truth store`)
- H16: Purge or compaction changes the state observable at a retained event.

**L7. Third-party authority in the client** (trust boundary)
- H17: A widget or integration manager invites, reads, sends or captures media beyond what the user approved.
- H18: An approval carries over to content whose identity or origin has changed.

**Theory lead:** event authorization, membership transition and state resolution form one shared `value algebra`. Send it to `ssot-judge` to decide on a `theory module`.

## 4. Peripheral Noise Elimination List

Keep these in implementation code.

**Client**
- UI components, shared component library, styling, theming, accessibility announcements, visual baselines
- View models, timeline rendering, room list, spaces layout, composer, dialogs
- Localization, analytics, telemetry, crash reports
- Media sanitisers, media playback, Markdown and link rendering
- Spellcheck, tray, window management, updater, packaging
- Client build tooling, lint plugin, test helpers

**Server**
- Rust port scaffolding, database driver layer, async runtime bridging
- Database engine adapters, migrations, indexes, caches, state-compaction strategy
- Sync filtering and pagination tuning, serialization and parsing performance
- Rate limiting, metrics, tracing, logging
- Admin API, user directory, room directory, search, statistics, profile CRUD
- Thumbnailing, URL-preview parsing, email, templates, static pages
- Configuration parsing, container and distribution packaging, CI, dependency upgrades, benchmarks

## 5. `candidate legacy invariant`s & Human Decisions

None of these is accepted as a requirement yet.

| # | Observed constraint | Decision needed |
|---|---|---|
| D1 | Server-published client configuration can disable encryption for newly created rooms. | Is this downgrade power acceptable under an untrusted-server model? |
| D2 | An undocumented, temporary server option can stop local users from enabling room encryption. | Supported policy, or a stopgap to exclude and remove? |
| D3 | Encryption is on by default, but a direct chat depends on whether the peer has published keys. | Is fallback to plaintext intended, given that the server influences which keys are visible? |
| D4 | A deprecated configuration namespace for encryption settings is still honored. | Keep as a compatibility obligation? |
| D5 | Recovery is encouraged but optional. Custom passphrases work but are not offered at setup. | Which recovery guarantees does the product promise? |
| D6 | Third-party invites are exempt from the sending server's signature check. | Confirm the protocol-mandated scope of the exemption. |
| D7 | Invites to deactivated accounts are now refused, locally and over federation. | Product invariant, or local policy? It also lets inviters learn something about account status. |
| D8 | A room cannot be forgotten while an invite or knock is pending. | Intended user-visible rule? |
| D9 | Departures from remote rooms are specially reflected to clients so declined invites disappear. | Lasting contract, or client compatibility workaround? |
| D10 | Replication compatibility between worker versions is unsupported during rolling upgrades. | Accept whole-deployment restart as a `domain assumption`? |
| D11 | Each device has a cap on stored single-use keys. | Treat as an observable limit or a resource choice? |
| D12 | Server signing keys can be obtained through configured notary servers. | Are notaries trusted for federation authenticity? |
| D13 | Media metadata stripping exists only as a labs feature with per-format coverage. | Is there a privacy promise, and for which formats? |

**Scope decisions**
- **D14:** Bring `matrix-js-sdk` and the Rust crypto library into triage, or treat their E2EE guarantees as assumptions? I recommend bringing them in before formalizing L4 and L5.
- **D15:** Should native mobile clients be in the system? This triage treats them as outside it.
- **D16:** Should a fuller git history be fetched before fixing the queue order? The current ranking rests on a few weeks of commits.