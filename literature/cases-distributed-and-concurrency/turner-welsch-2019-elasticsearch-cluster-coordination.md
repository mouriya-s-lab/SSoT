# Rebuilding Elasticsearch Cluster Coordination: From Legacy Zen Discovery to the Single Rewritable Register Formal Model (`ZenWithTerms`)

> Authors: David Turner, Yannick Welsch
> Source: Elastic official engineering blog *"A new era for cluster coordination in Elasticsearch"* (March 13, 2019), https://www.elastic.co/blog/a-new-era-for-cluster-coordination-in-elasticsearch
> Type: English reading notes (original copyright remains with the respective authors/publishers)

These notes synthesize David Turner and Yannick Welsch's March 13, 2019 Elastic engineering blog post *"A new era for cluster coordination in Elasticsearch"*. The post explains Elasticsearch 7.0's ground-up redesign of its long-serving cluster coordination subsystem—retiring the organically evolved **Zen Discovery** in favor of a consensus-theoretic, formally verified coordination architecture whose core TLA+ specification (`ZenWithTerms.tla`) maintains a direct 1-to-1 correspondence with production code (`CoordinationState.java`). It answers four concrete questions: why an organically evolved coordination layer became trapped relying on error-prone manual `minimum_master_nodes` configuration and conservative timeouts to stave off split-brain; how Elasticsearch 7.0 replaced dangerous silent auto-recovery after losing a majority of master-eligible nodes with a strict "safety first" contract; how `ZenWithTerms.tla` collapsed search-engine cluster metadata coordination into a "single rewritable register with terms" while cleanly decoupling the minimal safety core from a rich liveness layer; and why the team chose to design and formally verify a custom consensus protocol tailored to legacy constraints rather than dropping in off-the-shelf Raft.

## 1. Legacy Cluster Coordination Context and Three Structural Flaws of Zen Discovery

Elasticsearch scales smoothly from a handful of servers to hundreds of nodes thanks to its **cluster coordination subsystem**. Search routing, primary-replica document replication, and client request forwarding all depend on every node agreeing on the **cluster state**—index mappings and settings, shard allocations across nodes, and which shard copies belong to the in-sync set. Core features such as sequence-number-based replication and cross-cluster replication depend directly on cluster-state consistency.

Amidst slow nodes, GC pauses, sudden power loss, network partitions, packet drops, high latency, and message reordering, Elasticsearch elects a single master node to publish cluster-state updates, requiring each update to be acknowledged by a **quorum**—a carefully chosen subset of master-eligible nodes—before taking effect. Whenever every pair of quorums intersects, the cluster cannot elect two independent masters making conflicting decisions and losing data (with 3 master-eligible nodes recommended to tolerate single-node failure).

Through Elasticsearch 6.x, this role was performed by **Zen Discovery**. Built before distributed consensus algorithms were widely understood in industry, Zen Discovery evolved organically and powered countless deployments, yet carried three deep architectural liabilities:

1. **Error-prone, unverifiable `discovery.zen.minimum_master_nodes`**: Quorum thresholds were left to human operators. Scaling master-eligible nodes up or down required updating this parameter consistently across *every* node, yet **Elasticsearch had no way to detect misconfiguration**; missed updates routinely created silent split-brain and data-loss hazards.
2. **Slow failover caused by conservative defensive timeouts**: To hedge against human misconfiguration, Zen Discovery hardcoded multi-second waits into leader election and used similarly conservative timeouts elsewhere—forcing multi-second unavailability on every master failure, paired with opaque failure diagnostics when elections stalled.
3. **Rare consensus edge-case bugs**: Elasticsearch's resiliency status page long listed an open rare failure mode—*"Repeated network partitions can cause cluster state updates to be lost"*—which was finally closed only by the 7.0 rewrite.

## 2. Safety-First Contract Redesign: Automated Quorums and Blocking Silent Data Loss

Elasticsearch 7.0's most visible external shift was pulling consensus preconditions back inside the system and replacing silent risky behavior with explicit safety boundaries:

### 2.1 Eliminating `minimum_master_nodes` via System-Managed Voting Configurations

- **Dynamic voting configuration**: 7.0 removes `minimum_master_nodes` completely. Elasticsearch itself tracks the set of master-eligible nodes participating in votes, defining quorums uniformly as simple majorities of the voting configuration. Adding or removing nodes automatically and safely evolves the voting configuration (shutting down fewer than half the master-eligible nodes at once is safe without manual config edits, while a dedicated API supports large shrink operations or special orchestrators).
- **Explicit initial cluster bootstrapping**: Single-node development clusters still auto-bootstrap effortlessly, but multi-node production clusters must explicitly declare initial master-eligible peers via `cluster.initial_master_nodes` on first boot to prevent slow discovery from splitting a brand-new cluster in two. This setting is needed only once—joined nodes persist the voting configuration in their data directories across restarts, and newly added nodes sync it from the active master.
- **Sub-second elections and actionable diagnostics**: Typical master election time dropped to **well under 1 second**. If a fresh node lacks `cluster.initial_master_nodes` and cannot find an existing cluster, 7.0 emits periodic, crystal-clear diagnostic warnings instead of leaving operators guessing:

```text
master not discovered yet, this node has not previously joined a bootstrapped (v7+) cluster,
and [cluster.initial_master_nodes] is empty on this node
```

### 2.2 Configuration Consolidation and Smooth Upgrade Paths

To shed legacy clutter while preserving smooth production upgrades, 7.0 streamlined and renamed several `discovery.zen.*` settings (retiring legacy `discovery.zen.fd.*` fault-detection settings altogether in favor of `cluster.fault_detection.*`):

| Legacy Setting (6.x and earlier) | New Setting (7.0+) |
| :--- | :--- |
| `discovery.zen.ping.unicast.hosts` | `discovery.seed_hosts` |
| `discovery.zen.hosts_provider` | `discovery.seed_providers` |
| `discovery.zen.no_master_block` | `cluster.no_master_block` |

Two upgrade paths were supported:

- **Recommended: Zero-downtime rolling upgrade from 6.7**: Upgrade to 6.7 first, then roll nodes to 7.0 one by one. The cluster auto-bootstraps using existing node counts and `minimum_master_nodes` (no `cluster.initial_master_nodes` required), and during the rolling upgrade 7.0 master-eligible nodes preferentially vote for 6.7 nodes so a 6.7 master leads smoothly until all master-eligible nodes reach 7.0.
- **Full-cluster restart upgrade**: Supported from any 6.x release by explicitly configuring `cluster.initial_master_nodes` prior to restarting on 7.0.

### 2.3 Losing More Than Half of Master-Eligible Nodes: From Silent Corruption to Explicit Operator Consent

In its "Safety first" section, the post dissects the legacy architecture's most dangerous failure mode: suppose a 3-master-eligible cluster permanently loses 2 nodes, leaving only 1 survivor. By consensus theory, the cluster **cannot safely make progress**, because the lone survivor cannot know whether it holds the latest cluster state—for example, an outdated shard copy may already have been dropped from the in-sync set, and promoting it unknowingly would silently lose acknowledged writes.

- **Pre-7.0 behavior**: The cluster **silently allowed** operators to spin up fresh empty master-eligible nodes to replace the lost ones and "revive" the cluster—unwittingly breaking consistency and causing silent data anomalies discovered only weeks or months later.
- **7.0+ behavior**: The cluster deliberately stays unavailable rather than silently risking consistency. Recovery follows an explicit three-tier hierarchy:
  1. **Restore lost nodes or their data directories**: If data directories survive, restarting with them safely recovers the latest cluster state.
  2. **Restore from recent incremental snapshots**: Roll back to a known-consistent snapshot and reindex subsequent changes (snapshots being incremental, taking them every 30 minutes is common).
  3. **Explicit unsafe recovery tool as last resort**: If no backups exist, operators must invoke the `elasticsearch-node` CLI to perform an explicitly unsafe action (e.g., electing a stale master from a minority), forcing explicit acknowledgment of consistency risk and preventing accidental data loss.

## 3. Minimal Formal Safety Core + Decoupled Liveness Layer: `ZenWithTerms.tla`

At the architectural level, the post illustrates how the team carved a tiny, rigorous formal kernel out of a huge Java search engine.

### 3.1 Collapsing Cluster Coordination Into a "Single Rewritable Register with Terms"

Unlike Zen Discovery's ad-hoc borrowing of consensus ideas, 7.0 leaned heavily on upfront formal modeling before coding, open-sourcing its models in `elastic/elasticsearch-formal-models`. The core safety specification **`ZenWithTerms.tla`** is remarkably compact, and the team deliberately preserved a **direct 1-to-1 structural correspondence between the formal model and production class `CoordinationState.java`**:

- **Extreme abstraction**: Inverted indices, Lucene shards, query routing, and wire serialization are stripped completely; cluster metadata consensus collapses to a classic distributed ADT—a **single rewritable register** augmented with a **master term** (analogous to Paxos ballots, Raft terms, and Viewstamped Replication views).
- **Full-lifecycle safety closure**: Rather than modeling only static leader election, this compact safety kernel unifies **cluster bootstrapping, persistence across node restarts, and dynamic reconfiguration** within one verified safety core.

### 3.2 The Independent Liveness Layer Surrounding the Safety Core

The authors highlight a striking engineering insight: **implementing safety took far less effort than achieving liveness—the vast majority of implementation work went into the liveness layer.** Wrapping the formally verified safety core, the team built a dedicated liveness layer ensuring rapid election and state publication once networks heal and sufficient nodes are online:

- **Adaptive election scheduler**: Adjusts dynamically to network conditions to damp fruitless election storms.
- **Raft-style pre-voting**: Filters out doomed candidacies before incrementing terms, stopping reconnecting partitioned nodes from disrupting healthy clusters.
- **Lag detection**: Prevents severely lagging nodes from destabilizing the cluster.
- **Active bidirectional fault detection**: Replaces legacy `discovery.zen.fd.*` checks, ensuring mutual reachability awareness across nodes.
- **Incremental diff publishing and graceful abdication**: Publishes most cluster-state updates as compact diffs; allows a master undergoing planned shutdown to hand off cleanly to a chosen successor without a full election pause.
- **Pathological failure simulation infrastructure**: Dedicated test harnesses efficiently simulate severe network disruptions lasting seconds, minutes, or hours to verify swift post-recovery convergence.

## 4. Why Not Just Drop In Off-the-Shelf Raft?

Answering the community's most frequent question—"why didn't you just use Raft?"—the authors present four concrete mismatches rooted in legacy industrial reality:

| Dimension | Standard Academic Consensus (e.g., Raft) | Elasticsearch's Legacy Architectural Needs |
| :--- | :--- | :--- |
| Data representation | Organized around a **log of operations** | Naturally **state-based** (cluster state), making it straightforward to batch multiple related changes into a single broadcast |
| Membership changes | Restricted reconfiguration transitions; many operational changes require multi-step sequences | Supports **arbitrary single-step reconfiguration**, eliminating hazardous intermediate orchestration states |
| Safety vs. liveness balance | Literature emphasizes safety while leaving unhealthy-node handling unspecified | Must preserve Elasticsearch's battle-tested health checks; most engineering effort lies in liveness, not safety |
| Zero-downtime legacy upgrade | Hard to bridge heterogeneous legacy protocols seamlessly | Hard requirement: **zero-downtime rolling upgrade from 6.7 (Zen Discovery) to 7.0** (auto-bootstrapping from 6.7 counts/`minimum_master_nodes` and preferentially voting for 6.7 masters until all master-eligible nodes upgrade) |

The team actually built an early Raft-like proof of concept, only to find that integrating it deeply into existing Elasticsearch carried steep engineering cost. Because industrial customizations to standard consensus algorithms are notorious for introducing subtle bugs, the team drew a sharp engineering conclusion: **rather than bolting murky modifications onto a textbook algorithm, treat the customized protocol as a first-class new protocol—specify it in TLA+ first, verify it, then implement it.**

## 5. Engineering Takeaways for Reverse-Modeling Legacy Systems

1. **When historical patches bury a subsystem, step back to its simplest abstract datatype**: Zen Discovery had accumulated manual quorum settings, multi-second safety sleeps, and defensive heuristics that obscured its core invariants. Rather than reverse-mirroring Zen Discovery 1-to-1, collapsing the problem to a "single rewritable register with terms" immediately exposed which legacy features (`minimum_master_nodes`, silent empty-node recovery) were dangerous band-aids.
2. **Partition formalization along the "minimal safety core + peripheral liveness layer" seam**: Keeping the data-safety kernel (`ZenWithTerms.tla`) small enough for a 1-to-1 mapping to a single production class (`CoordinationState.java`), while confining adaptive backoff, diff compression, and bidirectional fault detection to an outer liveness layer covered by fault-injection simulation, is a proven discipline for taming formal methods in huge legacy codebases.
3. **Real legacy constraints (rolling upgrades, state batching) legitimately shape protocol design**: Formal modeling does not mean forcing textbook Raft onto every system. Respecting Elasticsearch's four hard legacy constraints—state-based batching, arbitrary single-step reconfiguration, existing health checks, and 6.7→7.0 rolling upgrades—and formally verifying the resulting custom protocol in TLA+ yielded both safety and seamless production compatibility.
