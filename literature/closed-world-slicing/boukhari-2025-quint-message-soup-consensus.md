# Message Soup: The Secret Sauce for Consensus Specifications

These notes summarize the Quint blog post *Message Soup: the Secret Sauce for Consensus Specifications* by Yassine Boukhari, Josef Widder, and Gabriela Moreira (August 11, 2025; URL: https://quint.sh/posts/soup ). The Informal Systems team has authored Quint specifications for multiple modern consensus protocols, including Solana's Alpenglow, Category Labs's MonadBFT, Malachite, Espresso (HotShot), Minimmit, and ChonkyBFT. The post contrasts *explicit message-by-message bookkeeping* against the *message soup* pattern, running a controlled apples-to-apples refactoring experiment on MonadBFT's initial Quint specification. It demonstrates how aggressively stripping away network delivery and local inbox bookkeeping—while closing Byzantine fault modeling via pre-injected adversarial messages and validating behaviors with reachability witnesses—dramatically improves clarity and analysis speed. The article answers four concrete questions: why modeling per-message reception in implementation style causes trace and state-space explosion; how the message soup collapses network history into a monotonic set plus quorum-threshold guards; when bookkeeping details should be kept versus cut; and how much refactoring MonadBFT improves trace length, witness search speed, and Byzantine fault injection performance.

## 1. Motivation: Why Two Comparable Consensus Specs Differed by 126k Lines

The authors open with a familiar frustration from debugging consensus implementations: an algorithm stalls, yet testnet logs bury the single question that matters—"have enough validators voted to advance to the next phase?"—under hundreds of noisy housekeeping steps. Consensus is among the hardest distributed systems problems, and formal specifications catch protocol bugs before deployment—provided the model sits at the right level of abstraction.

When the team initially translated papers for Solana's Alpenglow and Category Labs's MonadBFT into Quint, they followed the straightforward approach of translating each paper directly. Yet when they asked Quint to produce a sample trace showing a finalized block, usability diverged dramatically:

- **Initial MonadBFT specification**: because it explicitly recorded every received message, just **26 states** printed **126k lines** of output—requiring endless scrolling to inspect a single state.
- **Alpenglow specification**: produced traces concise enough to display directly in a blog post.

Both consensus protocols are comparable in intrinsic complexity; the stark gap came entirely from modeling abstraction: Alpenglow used **message-soup** guarded predicates, whereas initial MonadBFT performed **explicit bookkeeping**.

## 2. Message Soup vs. Explicit Bookkeeping: Removing One Layer of Indirection

### What a Message Soup Is

In Alpenglow's specification, `blockNotarizedAction(v, slot)` is enabled as soon as **60% of voting weight** has emitted notarization votes. Its underlying data structure is trivial: a single global set variable `msgBuffer` storing every message ever sent—the **message soup**.

The authors candidly note that this is a deliberate modeling abstraction, not a literal reproduction of production systems:

- In production, messages traverse the network stack and disappear from the wire once delivered;
- Production nodes store summaries or logs of received messages locally, turning local state into an "imperfect snapshot of network history" upon which local transitions trigger.

That creates **a layer of indirection**: network history → receive message-by-message into local storage → decide based on local storage. In a formal specification, we can collapse that indirection and state transition guards directly as predicates over the network history (the message soup), letting the Quint simulator evaluate predicates like "has 60% of voting stake voted?".

All implementation-level inbox choreography—**reading messages one by one, storing them locally, eliminating duplicates, and pruning old entries**—vanishes wholesale, leaving only protocol-meaningful state transitions in Quint traces.

### The Cost of Explicit Bookkeeping and Where to Draw the Boundary

By contrast, MonadBFT's initial spec had a `receive_message` action that most of the time did nothing interesting beyond inserting a vote into local state; only when the tally finally crossed the quorum threshold did it emit a new message or commit a block. `blockNotarizedAction(v, slot)` fires less frequently, yet every firing marks a genuine protocol milestone. `receive_message` dragged irrelevant bookkeeping noise into both spec readability and state-space exploration.

The authors draw a crisp boundary between **core protocol logic** and **bookkeeping worth modeling**:

- If your modeling goal specifically targets **bookkeeping optimizations** or **exact predicate evaluation ordering**, modeling bookkeeping explicitly makes sense (as the team did in Malachite's `driver` and `voterkeeper` specifications);
- If your goal is analyzing the **core consensus algorithm**, abstracting away implementation bookkeeping is essential.

To avoid confounding cross-protocol differences between Alpenglow and MonadBFT, the authors refactored MonadBFT itself into the message-soup style for a controlled within-protocol benchmark.

## 3. Refactoring Technique: From Per-Vote Ingestion to Atomic Quorum Transitions

Converting explicit bookkeeping into a message soup is direct: identify every protocol transition triggered by a quorum of messages, drop individual vote-arrival steps, and model the threshold crossing directly—jumping straight from "quorum exists in the soup" to executing the resulting protocol action.

MonadBFT is naturally organized around quorum certificates: voting quorums form a QC (Quorum Certificate), timeout quorums form a TC (Timeout Certificate), and these certificates drive protocol progression. After refactoring, forming a certificate becomes a single atomic transition rather than a long chain of incremental message receives.

The post illustrates the before/after transformation on a simplified vote-handling transition:

**Before (explicit per-message vote bookkeeping):**

```quint
pure def upon_vote_msg(vote: VoteMsg, s: LocalState): Transition =
  if (s.is_leader() and s.is_valid(vote))
    val s1 = s.add_vote(vote)
    if (s1.get_votes(vote.id).size() >= Q)
      val qc = s1.build_qc(vote.id)
      val p = s1.build_proposal(qc)
      { postState: s1, effects: Set(BroadcastProp(p)) }
    else
      nop(s1)
  else
    nop(s)
```

**After (atomic quorum transition directly over the vote soup):**

```quint
pure def upon_vote_quorum(vote_soup: Set[VoteMsg], s: LocalState): Set[Transition] =
  if (s.is_leader())
    vote_soup
      .filter(v => s.is_valid(v))
      .groupBy(v => v.id)
      .values()
      .filter(q => q.size() >= Q)
      .map(votes => {
        val qc = s.build_qc(vote.id)
        val p = s.build_proposal(qc)
        { postState: s, effects: Set(BroadcastProp(p)) }
      })
  else
    Set(nop(s))
```

Local state `s` drops intermediate buffer methods (`add_vote`, `get_votes`); vote accumulation folds into a pure set filter and grouping over `vote_soup`, leaving only the essential transition "quorum exists → form QC and broadcast new proposal".

## 4. Controlled Pure-Model Witness Experiments

To quantify the impact, the authors benchmarked both MonadBFT specs with Quint's simulator using **witnesses** (reachability properties expected to hold in at least one state of some execution, asking the simulator to find an exhibiting trace). They measured:

1. How fast a single simulation finds a target witness;
2. How frequently each witness is hit across repeated samples.

Scenarios spanned short paths (e.g., simple reproposal) through four complex edge-case behaviors:

- A proposal committed via a TC (Timeout Certificate);
- A QC not immediately followed by a proposal referencing it;
- A TC carrying a tip that is lost in a subsequent view;
- A view with no active timeouts.

Results stood out across three dimensions:

### 1. Trace Length: 500+ Steps Compressed to ~37 Steps

For the same reproposal scenario, explicit bookkeeping required **500+ steps**, whereas the message-soup version averaged **37 steps**. Beyond raw speed, this is the difference between seeing consensus logic at a glance and drowning in message-shuffling logs—and it equally helps LLM-assisted trace explanation focus on consensus mechanics rather than inbox plumbing.

### 2. Search Speed: At Least 3× Faster Even in the Worst Case

Across every benchmark, the message-soup spec found witnesses **at least 3× faster** in the worst case than explicit bookkeeping. On harder scenarios, explicit bookkeeping frequently timed out or ran out of memory (OOM), while the message-soup spec finished smoothly—shortening debugging loops and expanding explored state-space coverage per unit time.

### 3. Closed Byzantine Fault Modeling: Pre-Injecting All Adversarial Messages Without Explosion

How can one enclose Byzantine faults inside a closed model without writing an elaborate Byzantine node state machine? The authors highlight a technique uniquely suited to message soups (also used in their Alpenglow fault-tolerance analysis): **pre-populate the message soup with every message Byzantine nodes could possibly send**, eliminating Byzantine node transition logic altogether.

The two abstractions reacted completely differently under heavy Byzantine pre-injection:

- **Message soup**: because transitions fire only when quorum predicates hold, pre-populating the soup with abundant Byzantine messages **causes no combinatorial explosion**; witness hit rates under Byzantine injection stayed nearly identical to honest runs.
- **Explicit bookkeeping**: every single Byzantine message spawned an extra `receive_message` branching choice, causing exponential state-space blowup and a sharp performance cliff compared to honest runs.

## 5. Summary and Related Resources

Effective distributed consensus specifications do not mirror network stacks and node inboxes; they collapse the local-bookkeeping indirection by representing network history as a single monotonic set (message soup), firing protocol transitions directly on quorum predicates, representing Byzantine adversaries via pre-populated messages, and validating behavioral reachability with normal and corner-case witnesses. Re-introducing explicit bookkeeping is justified only when bookkeeping optimizations or evaluation order are themselves the subject of study.

The original post links to Quint consensus specifications and write-ups across the ecosystem, including the refactored MonadBFT spec, Solana Alpenglow, Informal Systems's Espresso HotShot, Igor Konnov's ZKsync ChonkyBFT, Malachite, Commonware's Minimmit, and textbook consensus and Tendermint specs in the official Quint repository.
