// @title: Federation Intake
// @hazard: An event the remote homeserver no longer owes us vanishes because it arrived during a join or a crash, or arrival order lets a forged grant of authority stand or a banned member speak on (REQ-4, REQ-6).
// @contracts: elementIM_synapse_eventAuthority, elementIM_synapse_federationInbound
module federation_intake {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import room_authority as Rules from "../.gen/contract"
  import elementIM_synapse_eventAuthority as Authority from "../.gen/contract"
  import elementIM_synapse_federationInbound as Inbound from "../.gen/contract"

  // ---------- the room as the remote homeserver knows it ----------

  pure val ROOM = "room"
  pure val CREATOR = "carol"
  pure val MEMBER = "eve"

  pure def member(who: str, change: Rules::Standing): Rules::Content =
    Rules::Content_Membership({ subject: who, change: change })
  pure def table(levels: str -> int): Rules::Content = Rules::Content_PowerTable({ levels: levels })
  pure def rule(r: Rules::Rule): Rules::Content = Rules::Content_Admission({ rule: r })

  pure val GRAB = 6
  pure val LOCKOUT = 7
  pure val BAN = 5
  pure val LATE = 8
  // Eve may join and speak. She then grants herself authority (6), uses it to close the room (7),
  // and sends a message (8) from a point before her ban (5).
  pure val EVENTS: int -> Rules::Event = Set(
    { id: 1, sender: CREATOR, content: member(CREATOR, Rules::Standing_Joined), cites: Set(), follows: Set(), stamp: 1 },
    { id: 2, sender: CREATOR, content: table(Map()), cites: Set(1), follows: Set(1), stamp: 2 },
    { id: 3, sender: CREATOR, content: rule(Rules::Rule_Public), cites: Set(1, 2), follows: Set(2), stamp: 3 },
    { id: 4, sender: MEMBER, content: member(MEMBER, Rules::Standing_Joined), cites: Set(2, 3), follows: Set(3), stamp: 4 },
    { id: BAN, sender: CREATOR, content: member(MEMBER, Rules::Standing_Banned), cites: Set(1, 2, 4), follows: Set(4), stamp: 5 },
    { id: GRAB, sender: MEMBER, content: table(Map(MEMBER -> 100)), cites: Set(2, 4), follows: Set(4), stamp: 6 },
    { id: LOCKOUT, sender: MEMBER, content: rule(Rules::Rule_InviteOnly), cites: Set(GRAB, 4), follows: Set(GRAB), stamp: 7 },
    { id: LATE, sender: MEMBER, content: Rules::Content_Message, cites: Set(2, 4), follows: Set(4), stamp: 8 },
  ).map(e => (e.id, e)).setToMap()
  pure val IDS = EVENTS.keys()
  pure val WHOLE_ROOM: Rules::Room = { creator: CREATOR, events: EVENTS }

  // ---------- state ----------

  var rooms: Authority::Rooms
  var intake: Inbound::Intake
  // Join handshake with the remote homeserver.
  var toAsk: Set[str]
  var joinRequests: Set[str]
  var joinReplies: Set[str]
  // Events the remote homeserver will keep sending, and those it considers delivered.
  var undelivered: Set[int]
  var delivered: Set[int]
  var wire: Set[int]
  var receipts: Set[int]
  // Judged but not yet taken off the inbox; held in memory by the judging worker.
  var judged: Set[int]
  // What local clients have been shown, in order.
  var shown: List[int]
  var epoch: int
  var lastCall: Call

  def isOpen: bool = ROOM.in(rooms.timelines.keys())
  def timeline: Authority::Timeline = rooms.timelines.get(ROOM)
  def isKnown(i: int): bool = isOpen and i.in(timeline.entries.keys())
  def verdictOf(i: int): Authority::Outcome = timeline.entries.get(i).verdict

  // ---------- contract state transition ----------

  pure def roomsAfter(s: Authority::Rooms, call: Call): Authority::Rooms = match call {
    | elementIM_synapse_eventAuthority(op) => match op {
        | openRoom(a) => { timelines: s.timelines.put(a.r, { creator: a.creator, entries: Map() }) }
        | admit(a) =>
            if (a.result == Authority::Outcome_Deferred) s
            else { timelines: s.timelines.put(a.r, Authority::recorded(s.timelines.get(a.r), a.e, a.result)) }
      }
    | _ => s
  }

  pure def intakeAfter(s: Inbound::Intake, call: Call): Inbound::Intake = match call {
    | elementIM_synapse_federationInbound(op) => match op {
        | expectRoom(a) => { ...s, expected: s.expected.union(Set(a.r)) }
        | receive(a) =>
            if (a.result == Inbound::Receipt_NotOurRoom or a.e.id.in(s.inbox.keys())) s
            else { ...s, inbox: s.inbox.put(a.e.id, { room: a.r, event: a.e }) }
        | settle(a) => { ...s, inbox: s.inbox.keys().exclude(Set(a.i)).mapBy(i => s.inbox.get(i)) }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    rooms' = roomsAfter(rooms, call),
    intake' = intakeAfter(intake, call),
  }

  action handshakeUnchanged = all { toAsk' = toAsk, joinRequests' = joinRequests, joinReplies' = joinReplies }
  action deliveryUnchanged = all { undelivered' = undelivered, delivered' = delivered, wire' = wire, receipts' = receipts }
  action workerUnchanged = all { judged' = judged, shown' = shown, epoch' = epoch }

  action init = all {
    rooms' = Authority::initial, intake' = Inbound::initial,
    toAsk' = Set(), joinRequests' = Set(), joinReplies' = Set(),
    undelivered' = Set(), delivered' = Set(), wire' = Set(), receipts' = Set(),
    judged' = Set(), shown' = List(), epoch' = 0,
    lastCall' = NoCall,
  }

  // ---------- joining ----------

  action prepareJoin = all {
    not(ROOM.in(intake.expected)),
    toAsk' = toAsk.union(Set(ROOM)), joinRequests' = joinRequests, joinReplies' = joinReplies,
    deliveryUnchanged, workerUnchanged,
    commit(elementIM_synapse_federationInbound(Inbound::expectRoom({ r: ROOM }))),
  }

  action askToJoin(r: str): bool = all {
    r.in(toAsk),
    toAsk' = toAsk.exclude(Set(r)), joinRequests' = joinRequests.union(Set(r)), joinReplies' = joinReplies,
    deliveryUnchanged, workerUnchanged,
    commit(NoCall),
  }

  action completeJoin(r: str): bool = all {
    r.in(joinReplies),
    joinReplies' = joinReplies.exclude(Set(r)), toAsk' = toAsk, joinRequests' = joinRequests,
    deliveryUnchanged, workerUnchanged,
    commit(elementIM_synapse_eventAuthority(Authority::openRoom({ r: r, creator: CREATOR }))),
  }

  // ---------- remote homeserver ----------

  // From the moment it lets us in, the remote homeserver sends room traffic, in any order.
  action letIn(r: str): bool = all {
    r.in(joinRequests),
    joinRequests' = joinRequests.exclude(Set(r)), joinReplies' = joinReplies.union(Set(r)), toAsk' = toAsk,
    undelivered' = IDS, delivered' = delivered, wire' = wire, receipts' = receipts,
    workerUnchanged,
    commit(NoCall),
  }

  action send(i: int): bool = all {
    i.in(undelivered),
    not(i.in(wire)),
    wire' = wire.union(Set(i)), undelivered' = undelivered, delivered' = delivered, receipts' = receipts,
    handshakeUnchanged, workerUnchanged,
    commit(NoCall),
  }

  action noteReceipt(i: int): bool = all {
    i.in(receipts),
    receipts' = receipts.exclude(Set(i)),
    undelivered' = undelivered.exclude(Set(i)), delivered' = delivered.union(Set(i)), wire' = wire,
    handshakeUnchanged, workerUnchanged,
    commit(NoCall),
  }

  action loseReceipt(i: int): bool = all {
    i.in(receipts),
    receipts' = receipts.exclude(Set(i)),
    undelivered' = undelivered, delivered' = delivered, wire' = wire,
    handshakeUnchanged, workerUnchanged,
    commit(NoCall),
  }

  // ---------- receiving ----------

  action takeIn(i: int): bool = all {
    i.in(wire),
    val res = if (ROOM.in(intake.expected)) Inbound::Receipt_Kept else Inbound::Receipt_NotOurRoom
    all {
      wire' = wire.exclude(Set(i)), receipts' = receipts.union(Set(i)),
      undelivered' = undelivered, delivered' = delivered,
      handshakeUnchanged, workerUnchanged,
      commit(elementIM_synapse_federationInbound(Inbound::receive({ r: ROOM, e: EVENTS.get(i), result: res }))),
    }
  }

  // ---------- judging ----------

  // REQ-4, REQ-6: a deferred event stays in the inbox; an accepted one is shown to the clients of the room.
  action judge(i: int): bool = all {
    i.in(intake.inbox.keys()),
    isOpen,
    not(isKnown(i)),
    val e = intake.inbox.get(i).event
    val v = Authority::verdictOn(timeline, e)
    all {
      judged' = if (v == Authority::Outcome_Deferred) judged else judged.union(Set(i)),
      shown' = if (v == Authority::Outcome_Accepted) shown.append(i) else shown,
      epoch' = epoch,
      handshakeUnchanged, deliveryUnchanged,
      commit(elementIM_synapse_eventAuthority(Authority::admit({ r: ROOM, e: e, result: v }))),
    }
  }

  action clearJudged(i: int): bool = all {
    i.in(judged),
    i.in(intake.inbox.keys()),
    judged' = judged.exclude(Set(i)), shown' = shown, epoch' = epoch,
    handshakeUnchanged, deliveryUnchanged,
    commit(elementIM_synapse_federationInbound(Inbound::settle({ i: i }))),
  }

  // A kept event that already has a verdict was judged before a crash, or was delivered twice.
  action clearLeftover(i: int): bool = all {
    i.in(intake.inbox.keys()),
    isKnown(i),
    not(i.in(judged)),
    judged' = judged, shown' = shown, epoch' = epoch,
    handshakeUnchanged, deliveryUnchanged,
    commit(elementIM_synapse_federationInbound(Inbound::settle({ i: i }))),
  }

  action crash = all {
    judged' = Set(), shown' = shown, epoch' = epoch + 1,
    handshakeUnchanged, deliveryUnchanged,
    commit(NoCall),
  }

  // Sampling only: retrying an event that must be deferred again is rarely worth a step.
  def isReadyToJudge(i: int): bool = isOpen and i.in(IDS) and
    EVENTS.get(i).cites.union(EVENTS.get(i).follows).forall(j => isKnown(j))

  // ---------- participants ----------

  pure val participant_joiner = Set("prepareJoin", "askToJoin", "completeJoin")
  pure val participant_remoteHomeserver = Set("letIn", "send", "noteReceipt")
  pure val participant_receiver = Set("takeIn")
  pure val participant_judge = Set("judge", "clearJudged", "clearLeftover")
  val epoch_judge = epoch
  pure val participant_faultyNetwork = Set("loseReceipt")
  pure val participant_crashEnv = Set("crash")

  action step = {
    nondet i = IDS.oneOf()
    nondet sent = wire.union(Set(0)).oneOf()
    nondet kept = intake.inbox.keys().union(Set(0)).oneOf()
    nondet roll = 1.to(12).oneOf()
    any {
      prepareJoin, askToJoin(ROOM), letIn(ROOM), completeJoin(ROOM),
      send(i), takeIn(sent), noteReceipt(i),
      all { roll == 4 or isReadyToJudge(kept), judge(kept) },
      clearJudged(kept), clearLeftover(kept),
      all { roll == 2, loseReceipt(i) },
      all { roll == 3, epoch < 2, crash },
    }
  }

  // ---------- safety on observable state ----------

  // What the remote homeserver no longer owes us is either still kept or has its verdict.
  val nothingVanishes = delivered.forall(i => i.in(intake.inbox.keys()) or isKnown(i))
  // REQ-1, REQ-4: whatever the arrival order, nothing stands that the complete history refuses.
  val arrivalOrderIrrelevant = isOpen implies
    timeline.entries.keys().forall(i => i.in(Rules::refused(WHOLE_ROOM)) implies verdictOf(i) == Authority::Outcome_Rejected)
  // REQ-1: the member never gains authority over the room.
  val authorityStaysPut = isOpen implies {
    val now = Authority::currentState(timeline)
    now.keys().forall(k => not(now.get(k).in(Set(GRAB, LOCKOUT))))
  }
  // REQ-6: once clients have seen the ban, nothing further from the banned member is shown, however old it claims to be.
  val bannedStaysSilent = shown.indices().forall(x => shown.indices().forall(y =>
    (shown[x] == BAN and x < y) implies EVENTS.get(shown[y]).sender != MEMBER))
  val safety = nothingVanishes and arrivalOrderIrrelevant and authorityStaysPut and bannedStaysSilent

  // ---------- reachability witnesses ----------

  // An event is kept although the join has not completed yet.
  val witnessKeptDuringJoin = not(isOpen) and delivered.exists(i => i.in(intake.inbox.keys()))
  // The dependent forgery is judged before the forgery it cites is known.
  val witnessForgeryDeferred = lastCall == elementIM_synapse_eventAuthority(
    Authority::admit({ r: ROOM, e: EVENTS.get(LOCKOUT), result: Authority::Outcome_Deferred }))
  pure val maxSteps_witnessForgeryDeferred = 60
  // In the end it is refused.
  val witnessForgeryRefused = isKnown(LOCKOUT) and verdictOf(LOCKOUT) == Authority::Outcome_Rejected
  pure val maxSteps_witnessForgeryRefused = 90
  // REQ-6: a message from a point before the ban is judged after it.
  val witnessLateMessageHeldBack = isKnown(BAN) and verdictOf(BAN) == Authority::Outcome_Accepted and
    isKnown(LATE) and verdictOf(LATE) == Authority::Outcome_SoftFailed
  pure val maxSteps_witnessLateMessageHeldBack = 90
  // After a crash, a kept event already has its verdict, left behind by the crash or by a repeated delivery.
  val witnessLeftoverAfterCrash = epoch > 0 and intake.inbox.keys().exists(i => isKnown(i) and not(i.in(judged)))
  pure val maxSteps_witnessLeftoverAfterCrash = 60
}
