# Matrix Federated State Resolution Upgrade (Project Hydra) and Untrusted-Server E2EE Formal Analysis: Pruning Boundaries, State-Reset Bugs, and Product Contract Forks

These notes synthesize two complementary threads of Matrix protocol security and formal analysis: (1) the Matrix.org Foundation, Element backend, and Spec Core Team post *"Project Hydra: Improving state resolution in Matrix"* (August 14, 2025, https://matrix.org/blog/2025/08/14/project-hydra-improving-state-resolution-in-matrix) and its companion specification proposal **MSC4297 (State Resolution v2.1)** (https://github.com/matrix-org/matrix-spec-proposals/blob/main/proposals/4297-state-resolution-v2_1.md); and (2) *"Practically-Exploitable Cryptographic Vulnerabilities in Matrix"* (codenamed **Nebuchadnezzar**, IEEE S&P 2023, DOI: https://doi.org/10.1109/SP46215.2023.10351027) by Martin R. Albrecht, Sofía Celi, Benjamin Dowling, and Daniel Jones, together with its formal follow-up *"Device-Oriented Group Messaging: A Formal Cryptographic Analysis of Matrix's Core"* (**DOGM**, IEEE S&P 2024, DOI: https://doi.org/10.1109/SP54263.2024.00075) by Albrecht, Dowling, and Jones. Examining a decentralized federated messaging ecosystem spanning hundreds of thousands of lines across Synapse, Dendrite, Conduit, and Element clients, these works answer four concrete questions: how to prune sprawling server and client codebases into two orthogonal 5% formal cores (a pure-function event-DAG state resolution algebra and a multi-device group-key state machine facing a malicious Homeserver); how just two set-definition oversights in State Resolution v2 triggered a high-severity privilege-reset vulnerability (CVE-2025-49090) and why upgrading to v2.1 necessarily introduces an explicit contract fork between legacy room-version compatibility and security; why practical Matrix E2EE breaks stemmed not from broken cryptographic primitives but from missing domain separation and unauthenticated membership boundaries; and why product requirements for new-device history/key sharing and cloud backup are logically incompatible with strict Forward Secrecy (FS) and Post-Compromise Security (PCS), requiring an explicit human-adjudicated contract fork.

## 1. Federated State Resolution (Project Hydra / MSC4297): How Two Set Definitions Govern Authorization Safety

### 1.1 Pruning Boundary: Stripping Homeserver Runtimes Down to Event-DAG Auth-Subgraph Folding

In Matrix's decentralized federation, no central consensus leader establishes a global order of events. A room's state evolves over a distributed directed acyclic graph (DAG) where every event links to causal predecessors (`prev_events`) and authorization basis events (`auth_events`). After network partitions, concurrent state updates, or partial state sync (e.g., `/state_ids`), participating Homeservers independently run a deterministic **State Resolution** algorithm to converge onto identical room state (membership, join rules, power levels, etc.).

Project Hydra and MSC4297 strip away HTTP federation transport, database schemas, retry queues, caches, and message payloads across Synapse, Dendrite, and Conduit, focusing strictly on the pure-function core of State Resolution: **the definition of the initial state map and the replay event set in iterative auth checks**.

### 1.2 Root Cause of CVE-2025-49090 and the Two Surgical Fixes in State Resolution v2.1

In the high-severity protocol vulnerability disclosed by Project Hydra—**CVE-2025-49090** (CVSS 7.1, along with related federation resync flaws)—an attacker could exploit concurrent DAG forks and partial sync under State Resolution v2.0 to induce ordering discrepancies between `prev_events` and `auth_events`, triggering **state resets**: legitimate member power levels or join rules unexpectedly failed authorization during replay, allowing room control to be hijacked or room state to be wiped.

MSC4297—shipped in the August 11, 2025 security release as part of **Matrix Specification v1.16** and **Room Version 12** (alongside explicit creator privileges MSC4289 and hashed room IDs MSC4291)—introduces **State Resolution v2.1** via just two targeted set-definition fixes to Step 2 of State Resolution v2.0:

1. **Start iterative auth checks from the empty state map (Empty Set vs. Unconflicted Set)**: State Resolution v2.0 initialized conflict replay with the unconflicted state map; v2.1 starts from an **empty state map**, preventing states that have not yet been validated in causal order from prematurely contaminating the authorization baseline.
2. **Replay the full Conflicted State Subgraph**: State Resolution v2.0 replayed only directly conflicted events and their auth difference, omitting intermediate state events sitting *between* conflicted events along `auth_events` paths; v2.1 expands replay to the full **conflicted state subgraph** connecting conflicted events and the auth difference, closing the state-reset window opened by skipped intermediate authorization chains.

### 1.3 Legacy Protocol Precisification Fork: Backward Compatibility vs. Security Upgrade

Beyond the algorithmic bug itself, the rollout highlights an unavoidable **contract fork** in legacy federated systems: every Matrix room is bound to an immutable historical Room Version, and all federated Homeservers must compute bit-identical state resolution results for existing rooms. Silently overwriting v2.0 with v2.1 on existing rooms would immediately trigger permanent split-brain divergence between upgraded and un-upgraded servers. Consequently, Matrix had to introduce **Room Version 12** to carry State Resolution v2.1—forcing "deterministic compatibility for legacy rooms" and "reset-resistant authorization semantics for new rooms" to coexist explicitly as distinct versioned contracts rather than being silently merged.

## 2. E2EE Trust Boundaries Under an Untrusted Homeserver Threat Model (IEEE S&P 2023)

### 2.1 Pruning Boundary: Collapsing the Entire Server Into an Adversarial Environment

Turning to client-side End-to-End Encryption (E2EE), Albrecht, Celi, Dowling, and Jones (IEEE S&P 2023, *Nebuchadnezzar*) analyzed the Matrix open standard and flagship Element client. Rather than auditing elliptic-curve arithmetic, AES implementations, UI rendering, or federation networking, they made a classic Dolev-Yao boundary cut:

- **Collapse the Homeserver into a fully malicious adversarial environment**: Although the Homeserver routes messages, hosts user directories, distributes device lists, and stores encrypted key backups, it is **untrusted** under E2EE—capable of tampering with device lists, forging semi-trusted identities, or manipulating key-backup parameters.
- **Extract only the 5% core trust state machine**: Device-list management, Cross-Signing (users signing and trusting their own multiple devices with a master signing key), and Megolm group-session key sharing and server-side backup workflows.

### 2.2 Essence of the Exploits: Missing State Boundaries and Type/Domain Separation

The researchers constructed practical attacks against real Matrix deployments that broke both confidentiality and authenticity. Crucially, almost every critical exploit stemmed from **protocol-level state-machine boundaries and missing type/domain separation**, not from breaking cryptographic primitives:

1. **Malicious Homeserver device-list manipulation (MitM)**: Absent cryptographically authenticated binding of group membership and device lists, a malicious Homeserver could silently inject attacker-controlled devices into a victim's directory and trick peers into establishing encrypted sessions with them.
2. **Missing domain separation between device keys and cross-signing master keys**: Because verification and cross-signing lacked strict type/domain separation between device keys and user master signing keys, an attacker could trick a victim during out-of-band verification into signing and trusting an attacker-controlled cross-signing master key.
3. **Megolm historical key-request and server-backup hijacking**: To enable seamless multi-device history sync, Matrix relies on key sharing and encrypted server backups; a malicious Homeserver could exploit weak identity and backup-configuration checks to coerce victims into backing up historical and future group keys under server-controlled keys.

This underscores a foundational lesson for reverse-modeling E2EE systems: low-level cryptographic operations can safely be abstracted as ideal black-box primitives (`token` or ideal operators), while verification effort must focus squarely on **cross-principal trust-transition boundaries and domain-separation invariants** across users, devices, master keys, and groups.

## 3. Formal Model of Device-Oriented Group Messaging (DOGM, IEEE S&P 2024) and Product Contract Forks

### 3.1 Introducing DOGM: Extracting the `User → Device → Group` State Machine

Following the 2023 disclosures and ecosystem patches, Albrecht, Dowling, and Jones published *"Device-Oriented Group Messaging: A Formal Cryptographic Analysis of Matrix's Core"* at IEEE S&P 2024. Classical secure-messaging formalisms—tailored to single-device users or Signal/MLS tree-based group protocols—fail to capture real multi-device federated messengers like Matrix, where every user owns multiple independently keyed devices and Megolm (a Sender-Keys-like group protocol) must distribute and synchronize session keys across three layers: `User → Device → Group`.

The authors formulate **DOGM (Device-Oriented Group Messaging)**, stripping away federated DAG routing, offline caching, and low-level arithmetic to model only the core state machine of three-tier membership changes, session-key distribution, and state sync. Within DOGM, they formally prove that—provided group membership lists themselves carry cryptographic authentication (closing the 2023 unauthenticated-injection loophole that otherwise grants adversaries a "trivial win")—Matrix's core Megolm protocol achieves baseline message confidentiality and authenticity.

### 3.2 The Hardest Ambiguous Invariant: New-Device History Sharing vs. Strict FS / PCS

DOGM's sharpest methodological contribution is mathematically exposing an **irreconcilable logical conflict** between real-world messaging product requirements and textbook cryptographic security goals:

- **Product requirement (multi-device history sync and account recovery)**: Real IM users expect a newly logged-in phone or laptop to read past chat history seamlessly. Matrix therefore supports cross-device Megolm key sharing and encrypted server backups so existing devices or backups can hand historical session keys to newly added devices.
- **Classical cryptographic baselines (strict Forward Secrecy and Post-Compromise Security)**:
  - **Forward Secrecy (FS)** demands that compromising a device's current or long-term state must *never* allow decrypting previously sent messages.
  - **Post-Compromise Security (PCS)** demands that after a compromised device recovers control, strict ratcheting automatically restores confidentiality for future messages.

DOGM formally proves that **retaining and replicating historical session keys across devices to enable seamless history sharing and onboarding logically contradicts strict cryptographic definitions of FS and PCS**. Whenever older devices or persistent backups can transmit historical keys to newly joined devices, compromising a new device expands the exposure radius of historical plaintext, and cross-device key replication weakens the PCS self-healing properties achieved by strictly linear per-device ratchets like Signal's.

## 4. Takeaways for Reverse-Modeling Legacy Systems

1. **Slice sprawling multi-concern systems along orthogonal mechanisms**: Matrix simultaneously harbors a decentralized DAG state-resolution algorithm and an untrusted-server multi-device E2EE key state machine. Project Hydra and DOGM show they decouple cleanly—the former reduces to pure graph-folding algebra (ignoring crypto and HTTP), while the latter collapses the Homeserver into a single adversarial environment and tracks only `User → Device → Group` trust transitions (ignoring DAG routing and elliptic-curve math).
2. **Surface hidden "UX vs. security" clashes explicitly as precisification families**: Faced with logically incompatible candidate invariants like "seamless history sync" vs. "strict FS/PCS," legacy codebases accumulate ad-hoc compromises. During reverse modeling, neither an AI nor an engineer may silently hardcode textbook strict FS (invalidating a core product requirement) nor silently drop security goals; instead, mutually exclusive contracts (`@strict_fs` vs. `@history_sharing`, just like legacy room compatibility vs. v2.1 reset resistance in Project Hydra) must be modeled explicitly as a **precisification family** and escalated to product and security owners for resolution.
3. **Focus verification on state boundaries and domain separation rather than re-modeling primitives**: Just as State Resolution v2.1 closed a critical privilege-reset bug by fixing two set definitions (initial state map and conflicted subgraph closure), and Nebuchadnezzar showed missing key domain separation broke E2EE without touching AES or Curve25519, focusing reverse-modeling on the 5% boundary and domain invariants exposes the highest-impact architectural vulnerabilities.
