

```text
loaded skill: ssot
```



```text
loaded skill: ssot-c4
```



```text
loaded skill: ssot-migrate
```

# Element IM: SSoT inbound triage (read-only)

**Basis and limits**

| Repository | Commit | History seen by `ssot hotspots` |
|---|---|---|
| `element-web` | `4825122f` | 49 commits, 14 fixes, about one week (shallow clone) |
| `synapse` | `5c580eb4` | 78 commits, 40 fixes, about one month (shallow clone) |

- Line churn was reported as zero, so the ranking uses commit and fix counts. These counts are a heuristic.
- A low count here says little about long-term stability.
- Cited PR and commit evidence comes from local commit messages and file lists. I did not check the issues online.
- The client crypto engine and protocol SDK are external dependencies (the SDK tracks its development branch) and are absent from the workspace.
- I did the hotspot and reader passes myself and ran no independent review. I edited no files.

## 1. Hotspot ranking and true/false-positive split

### Genuine architectural hotspots

| Rank | Area (commits/fixes) | What keeps being repaired | Evidence |
|---|---|---|---|
| 1 | Membership and federation admission: federation handling (6/3), membership (4/3), inbound federation (4/2), event construction (3/2), visibility (3/2) | Forged or unchecked invites, signed content differing from checked content, events lost during join, forgetting a room with a pending invite | #254 `7632d3e`, #245 `9235e9f`, #244 `30802f9`, #20383 `58b1581`, #20501 `d54c020`, #20687 `5c580eb` |
| 2 | Room state storage and history purge (state store 4/1) | Purge removing state still in use, change of delta representation, state removals | #20603 `5b30e5a`, #20608 `36f2cb3`, #20556 `1747d4b` |
| 3 | Derived views after a write | Stale membership, thread and relation answers, partial-state rooms never resent | #20498 `aaab456`, #20583 `9f361a7`, #20616 `ff7a0ae`, #20484 `f972c06` |
| 4 | Device and key publication | Device announced before its keys were durable | #20585 `4606d3d` |
| 5 | Client session and crypto lifecycle: startup and shell (3/1), secret access (3/1), recovery and dehydration | Startup ordering, replacement of the recovery flows, dehydrated device activation | #36373 `8083d50`, #36317 `d4b7993`, #36339 `f77f44d` |
| 6 | Client widget and integration permissions | Security hardening of approvals, media device access, invites on a third party's behalf | private#45 `777c3e1`, private#47 `ae02705`, private#48 `e602329` |

Ranks 4 and 6 have little churn. They qualify as trust or fault boundaries. Device and key publication is also a source of truth.

### Feature-churn false positives

- Synapse: Rust manifest and dependency fixes (12/9), worker container launch script (5/5), changelog, CI, dependency bot, config schema, docs.
- Synapse: Rust federation HTTP client port (5/5) and Rust Postgres backend. These are performance and language migration work. The cancellation behaviour is noted in §5.
- Element Web: translations (7/2), screenshot baselines and snapshots, user menu and status view (3/2), timeline view model, layout and a11y fixes, flaky end-to-end tests.
- Element Web: media metadata sanitisers (5/0). These are format codecs with a privacy purpose. See the decision in §5.

## 2. C4 baseline and SuD scoping

**Primary system:** Element IM, meaning the homeserver and the client of one deployment.

**Actors:** end user, homeserver administrator.

| Container or store | Responsibility |
|---|---|
| Element client (browser, with a desktop shell variant) | User session, verification and recovery, encryption through the external crypto engine, widget hosting |
| Client local store | Device identity, message keys, session and sync position |
| Homeserver (single process, or an optional worker topology) | Client and federation interfaces, event authorisation, state resolution, key and device distribution |
| Replication transport (worker topology only) | Propagates new data and invalidations between workers |
| Homeserver database | Authority for events, room state, accounts, device and public keys, encrypted key backups |
| Media repository | Uploaded and cached remote media |

**External systems:** remote homeservers, identity server, identity or OIDC provider, application services, push gateway, TURN and real-time media services, integration manager, widgets, optional room policy server.

**Trust boundaries**

1. **Client and its own homeserver.** For message confidentiality the server is untrusted. It can withhold, reorder, replay or substitute keys and device lists.
2. **Homeserver and remote homeservers.** Every remote claim about membership, state, signatures or devices needs validation.
3. **Client and widgets or integration manager.** Third-party content acts only within permissions the user granted.
4. **Client local storage.** It can be evicted, partially lost, or opened by a second instance.

**Scoping rules**

- Remote homeservers are external peers running the same protocol.
- The crypto engine is a component inside the client. Its guarantees are domain assumptions at this stage.
- Workers are a deployment variant of the homeserver.
- The homeserver must be expanded later, because a single box would hide admission, state and key distribution.

## 3. Core loci and candidate falsifiable hazards

### Source-of-truth stores

| ID | Falsifiable hazard |
|---|---|
| H1 | A user is told a device list changed, fetches it before the keys are durable, and then treats an incomplete list as current. |
| H2 | After leave, redaction, purge or reply, a reader on any process still receives the earlier answer indefinitely. |
| H3 | After a history purge or a change of state representation, a surviving event resolves to different or incomplete room state. |
| H4 | After storage loss or a logout that overlaps a new login, the client runs with account data and crypto identity that disagree. |

### Value algebra

| ID | Falsifiable hazard |
|---|---|
| H5 | Two homeservers given the same event set, in any arrival order, compute different room state. |
| H6 | The event that is signed differs semantically from the event that is authorised and sent. This risk also spans the two implementation languages. |
| H7 | History visibility gives a different answer on client reads and federation reads for the same requester and event. |

### Fault and concurrency boundaries

| ID | Falsifiable hazard |
|---|---|
| H8 | A remote server obtains local membership in an invite-only room without authorisation from current room state. |
| H9 | An inbound event acknowledged to its sender is never processed, because of a join in progress, a restart or routing to another worker. |
| H10 | Events processed while a partial-state join is completing end up authorised against state that was never complete, or are lost. |
| H11 | A one-time key is handed to two claimants, or a client silently receives no usable key. |
| H12 | A server-injected or substituted device or identity receives message keys without the user being able to detect it. |
| H13 | A key backup or recovery secret replaced by the server or another device is accepted as the trusted one. |
| H14 | Two client instances on one profile both advance crypto state. |
| H15 | A widget or integration manager performs an action or gains media access that the user did not grant, or keeps it after revocation. |

H1, H2, H6, H8 and H9 have direct fix history. H5, H7, H10 to H14 rest mainly on locus and protocol role, and need confirmation before formalization.

**Suggested order for `ssot-iterate`**

1. Membership admission and event signing (H6, H8).
2. Inbound federation durability and partial state (H9, H10).
3. Device and key distribution with client trust decisions (H1, H11, H12, H13).
4. State resolution and purge (H3, H5), as a `theory module` candidate for `ssot-judge`.
5. Client session lifecycle (H4, H14).
6. Widget permissions (H15).

## 4. Peripheral noise, kept in implementation code

- **Client UI:** shared components, themes, menus, room list, timeline rendering, editor, emoji, accessibility, translations, screenshots.
- **Platform:** desktop packaging, signing, installers, icons, optional client modules.
- **Codecs and media:** metadata sanitisers, thumbnails, blurhash, audio, URL previews.
- **Server product features:** search, user directory, public room list, profiles, presence, typing, receipts, server notices, statistics, administration endpoints. A permission or erasure rule found here is escalated to its core locus.
- **Performance:** caching mechanics, state compression, database driver ports, query tuning, network client ports.
- **Operations:** container images, worker launch scripts, packaging, CI, dependency updates, metrics, logging, configuration schema.
- **Test tooling and contributed scripts.**
- **Standard protocols:** generic SSO flows and registration forms.

## 5. Candidate legacy invariants and human decisions

| # | Observed constraint or compromise | Decision needed |
|---|---|---|
| D1 | By default the client shares keys with unverified devices, and problems with a previously verified user do not block sending. A stricter mode is optional, and the code records the default as interim. | Which is the required trust guarantee? |
| D2 | Encryption can be forced off by client-side server discovery settings, and the server has an undocumented temporary option to stop local users enabling it (#20558). | May an operator or server weaken E2EE, and must users be told? |
| D3 | When a remote device query fails, the server may answer from its cached list. | Is stale device data acceptable, and must staleness be visible? |
| D4 | One-time key retention is capped on the basis of current client library behaviour. | Is the cap a protocol promise or a resource compromise? |
| D5 | Invites to deactivated users are refused, including over federation. | Is revealing deactivation to remote servers acceptable? |
| D6 | Sticky events are exempt from normal history visibility (experimental). | Is this part of the visibility contract? |
| D7 | Forgetting a room is refused while an invite or knock received from outside the room is pending. | Intended user-facing rule? |
| D8 | Only one client instance per profile is active, and a newer one can take over. | Product invariant or storage limitation? |
| D9 | Sessions holding the older crypto storage format are treated specially at startup. | How long must they be supported, and may their keys be lost? |
| D10 | Mixed-version worker upgrades have a newly documented compatibility stance (#20319). | Which skew and rollback guarantees are promised, including for the new state representation? |
| D11 | Media metadata stripping is being extended format by format. | Is it a privacy guarantee or best effort, especially for unsupported formats? |
| D12 | Cancelling a federation request now also aborts work in the Rust layer (#20576, #20587). | Must a cancelled outbound action be guaranteed to have no effect, or may it still arrive? |

**Also to decide before building the C4 baseline**

- Whether the worker topology is a supported target. If it is, H2 and H9 need a multi-process behaviour model.
- Whether to bring the SDK and crypto engine sources into scope. Without them, H12 and H13 can only be stated as assumptions about a dependency.