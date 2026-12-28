// @title: Acknowledged Events Survive Crashes
// @hazard: A crash between acknowledging an event and judging it leaves the event lost or never picked up again.
// @contracts: im_homeserver_admission
module inboundDelivery {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import im_homeserver_admission as Adm from "../.gen/contract"

  pure val PARENT = "e1"
  pure val CHILD = "e2"
  pure def citesOf(e: str): Set[str] = if (e == CHILD) Set(PARENT) else Set()

  var graph: Adm::Graph
  // Events the remote server still has to get acknowledged.
  var unsent: Set[str]
  // Events this server has acknowledged; the remote will not send them again.
  var acked: Set[str]
  // Received but not yet acknowledged, lost on a crash.
  var inHand: Set[str]
  // In-memory judging queue, lost on a crash.
  var work: Set[str]
  // Events picked up again from the durable graph after a restart.
  var takenOver: Set[str]
  var epoch: int
  var lastCall: Call

  pure def graphAfter(s: Adm::Graph, call: Call): Adm::Graph = match call {
    | im_homeserver_admission(op) => match op {
        | receive(a) => if (a.e.in(s.events.keys())) s
                        else { events: s.events.put(a.e, Adm::Event_Pending({ cites: a.cites })) }
        | admit(a) => match s.events.get(a.e) {
            | Event_Pending(p) => { events: s.events.set(a.e, Adm::Event_Judged({ cites: p.cites, verdict: a.result })) }
            | Event_Judged(_) => s
          }
      }
    | _ => s
  }
  action commit(call: Call): bool = all {
    lastCall' = call,
    graph' = graphAfter(graph, call),
  }

  def isJudged(e: str): bool =
    e.in(graph.events.keys()) and match graph.events.get(e) {
      | Event_Judged(_) => true
      | Event_Pending(_) => false
    }
  def isPending(e: str): bool = e.in(graph.events.keys()) and not(isJudged(e))
  def verdictIs(e: str, v: Adm::Verdict): bool =
    e.in(graph.events.keys()) and match graph.events.get(e) {
      | Event_Judged(j) => j.verdict == v
      | Event_Pending(_) => false
    }

  action init = all {
    graph' = Adm::initial,
    unsent' = Set(PARENT, CHILD),
    acked' = Set(),
    inHand' = Set(),
    work' = Set(), takenOver' = Set(),
    epoch' = 0,
    lastCall' = NoCall,
  }

  action arrive(e: str): bool = all {
    e.in(unsent),
    inHand' = inHand.union(Set(e)),
    unsent' = unsent, acked' = acked, work' = work, takenOver' = takenOver, epoch' = epoch,
    commit(NoCall),
  }

  // A redelivered event is received again; the contract keeps the first copy.
  action persist(e: str): bool = all {
    e.in(inHand),
    work' = if (isJudged(e)) work else work.union(Set(e)),
    unsent' = unsent, acked' = acked, inHand' = inHand, takenOver' = takenOver, epoch' = epoch,
    commit(im_homeserver_admission(Adm::receive({ e: e, cites: citesOf(e) }))),
  }

  // Acknowledgement is allowed only once the event is durably held.
  action acknowledge(e: str): bool = all {
    e.in(inHand),
    e.in(graph.events.keys()),
    acked' = acked.union(Set(e)),
    unsent' = unsent.exclude(Set(e)),
    inHand' = inHand.exclude(Set(e)),
    work' = work, takenOver' = takenOver, epoch' = epoch,
    commit(NoCall),
  }

  action judge(e: str, v: Adm::Verdict): bool = all {
    e.in(work),
    isPending(e),
    citesOf(e).forall(c => isJudged(c)),
    citesOf(e).exists(c => verdictIs(c, Adm::Verdict_Rejected)) implies v == Adm::Verdict_Rejected,
    work' = work.exclude(Set(e)),
    unsent' = unsent, acked' = acked, inHand' = inHand, takenOver' = takenOver, epoch' = epoch,
    commit(im_homeserver_admission(Adm::admit({ e: e, result: v }))),
  }

  // A crash loses memory; the restart reads pending events back from the durable graph.
  action crashAndRestart = all {
    epoch < 2,
    epoch' = epoch + 1,
    inHand' = Set(),
    val pending = graph.events.keys().filter(e => isPending(e))
    all {
      work' = pending,
      takenOver' = takenOver.union(pending),
    },
    unsent' = unsent, acked' = acked,
    commit(NoCall),
  }

  action step = {
    nondet e = Set(PARENT, CHILD).oneOf()
    nondet v = Set(Adm::Verdict_Accepted, Adm::Verdict_SoftFailed, Adm::Verdict_Rejected).oneOf()
    any { arrive(e), persist(e), acknowledge(e), judge(e, v), crashAndRestart }
  }

  pure val participant_remoteServer = Set("arrive")
  pure val participant_homeserver = Set("persist", "acknowledge", "judge", "crashAndRestart")
  val epoch_homeserver = epoch

  // An acknowledged event is still held, and while unjudged it is queued for judging.
  val safety = acked.forall(e => e.in(graph.events.keys()) and (isPending(e) implies e.in(work)))

  val witnessReloadedAfterCrash = takenOver.exists(e => e.in(acked) and isPending(e))
  val witnessJudgedAfterReload = takenOver.exists(e => e.in(acked) and isJudged(e))
}
