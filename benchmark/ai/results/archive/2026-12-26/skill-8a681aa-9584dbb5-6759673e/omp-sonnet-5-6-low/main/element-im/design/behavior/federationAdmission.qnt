// @title: Federation Intake and Admission
// @hazard: An event acknowledged to a remote server is lost: dropped because the local join is still in flight, or removed from intake before its verdict is recorded when the worker crashes.
// @contracts: elementIm_homeserver_federationInbound, elementIm_homeserver_roomAuthority
module federationAdmission {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import elementIm_homeserver_federationInbound as In from "../.gen/contract"
  import elementIm_homeserver_roomAuthority as Auth from "../.gen/contract"

  pure val EVENT_IDS = Set("e1", "e2")
  pure def pdu(e: str): Auth::Pdu =
    if (e == "e1") { id: "e1", prev: Set(), auth: Set() }
    else { id: "e2", prev: Set("e1"), auth: Set("e1") }

  var intake: In::Intake
  var room: Auth::Room
  var acked: Set[Auth::EventId]
  var holding: Set[Auth::EventId]
  // Rooms whose local join has been recorded.
  var joinedRooms: Set[str]
  var epoch: int
  // Worker run in which each verdict was recorded.
  var judgedIn: Auth::EventId -> int
  var lastCall: Call

  def waiting(e: str): bool = e.in(intake.waiting)
  def judged(e: str): bool = e.in(room.events.keys())

  action init = all {
    intake' = In::initial,
    room' = Auth::initial,
    acked' = Set(),
    holding' = Set(),
    joinedRooms' = Set(),
    epoch' = 0,
    judgedIn' = Map(),
    lastCall' = NoCall,
  }

  // ---------- remote server ----------

  action deliver(e: str): bool = all {
    not(e.in(acked)),
    intake' = { waiting: intake.waiting.union(Set(e)) },
    acked' = acked.union(Set(e)),
    room' = room, holding' = holding, epoch' = epoch,
    judgedIn' = judgedIn,
    joinedRooms' = joinedRooms,
    lastCall' = elementIm_homeserver_federationInbound(In::receive({ e: e })),
  }

  // ---------- local join ----------

  action finishJoin = all {
    not("r1".in(joinedRooms)),
    joinedRooms' = joinedRooms.union(Set("r1")),
    intake' = intake, room' = room, acked' = acked, holding' = holding, epoch' = epoch,
    judgedIn' = judgedIn,
    lastCall' = NoCall,
  }

  // ---------- worker ----------

  action take(e: str): bool = all {
    "r1".in(joinedRooms),
    waiting(e),
    holding' = holding.union(Set(e)),
    intake' = intake, room' = room, acked' = acked, epoch' = epoch,
    judgedIn' = judgedIn,
    joinedRooms' = joinedRooms,
    lastCall' = NoCall,
  }

  action judge(e: str, v: Auth::Verdict): bool = all {
    e.in(holding),
    not(judged(e)),
    val p = pdu(e)
    val missing = not(p.prev.union(p.auth).subseteq(room.events.keys()))
    val restsOnRejected = p.auth.exists(a => judged(a) and room.events.get(a).verdict == Auth::Verdict_Rejected)
    all {
      if (missing) v == Auth::Verdict_MissingDeps
      else all { v != Auth::Verdict_MissingDeps, restsOnRejected implies v == Auth::Verdict_Rejected },
      room' =
        if (missing) room
        else {
          events: room.events.put(e, { verdict: v, auth: p.auth }),
          frontier: if (v == Auth::Verdict_Accepted) room.frontier.exclude(p.prev).union(Set(e)) else room.frontier,
        },
      holding' = if (missing) holding.exclude(Set(e)) else holding,
      intake' = intake, acked' = acked, epoch' = epoch,
      judgedIn' = if (missing) judgedIn else judgedIn.put(e, epoch),
      joinedRooms' = joinedRooms,
      lastCall' = elementIm_homeserver_roomAuthority(Auth::admit({ p: p, result: v })),
    }
  }

  action finish(e: str): bool = all {
    e.in(holding),
    judged(e),
    waiting(e),
    intake' = { waiting: intake.waiting.exclude(Set(e)) },
    holding' = holding.exclude(Set(e)),
    room' = room, acked' = acked, epoch' = epoch,
    judgedIn' = judgedIn,
    joinedRooms' = joinedRooms,
    lastCall' = elementIm_homeserver_federationInbound(In::complete({ e: e })),
  }

  // ---------- crash environment ----------

  action crash = all {
    epoch' = epoch + 1,
    holding' = Set(),
    intake' = intake, room' = room, acked' = acked,
    judgedIn' = judgedIn,
    joinedRooms' = joinedRooms,
    lastCall' = NoCall,
  }

  pure val participant_remoteServer = Set("deliver")
  pure val participant_joinProcess = Set("finishJoin")
  pure val participant_worker = Set("take", "judge", "finish")
  val epoch_worker = epoch
  pure val participant_crashEnv = Set("crash")

  action step = {
    nondet e = EVENT_IDS.oneOf()
    nondet v = Set(Auth::Verdict_Accepted, Auth::Verdict_SoftFailed, Auth::Verdict_Rejected, Auth::Verdict_MissingDeps).oneOf()
    nondet roll = 1.to(6).oneOf()
    any {
      deliver(e), finishJoin, take(e), judge(e, v), finish(e),
      all { roll == 1, epoch < 2, crash },
    }
  }

  // ---------- safety ----------

  // An acknowledged event is still waiting, or its verdict has been recorded.
  val safety = acked.forall(e => waiting(e) or judged(e))

  // ---------- reachability witnesses ----------

  val witnessHeldBeforeJoin = not("r1".in(joinedRooms)) and waiting("e1")
  val witnessHandledAfterJoin = "e1".in(acked) and not(waiting("e1")) and judged("e1")
  // The worker crashed after recording the verdict and before completing the intake entry.
  val witnessCrashAfterVerdict = waiting("e1") and judged("e1") and judgedIn.get("e1") < epoch
  pure val maxSteps_witnessCrashAfterVerdict = 30
}
