// @title: Fast Join & State Completion
// @hazard: After a fast join completes, possibly across a server crash, an event that a fully informed server refuses stays accepted, or one it accepts stays refused, and the current room state rests on that wrong verdict.
// @contracts: elementIm_homeserver_roomGraph
module partial_join {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import room_state_merge as Merge from "../.gen/contract"
  import elementIm_homeserver_roomGraph as Room from "../.gen/contract"

  // ---------- shared history of the room ----------

  pure def standing(p: Merge::Person, joined: bool): Merge::Content = Merge::Content_Standing({ person: p, joined: joined })
  pure val topic: Merge::Content = Merge::Content_Setting({ name: "topic" })

  pure def event(id: str, sender: str, content: Merge::Content, authority: Set[str], rank: int): Merge::RoomEvent =
    { id: id, sender: sender, content: content, authority: authority, rank: rank }

  pure val founded = event("founded", "alice", standing("alice", true), Set(), 1)
  pure val bobIn = event("bobIn", "alice", standing("bob", true), Set("founded"), 2)
  pure val carolIn = event("carolIn", "alice", standing("carol", true), Set("founded"), 3)
  pure val firstTopic = event("firstTopic", "alice", topic, Set("founded"), 4)
  pure val bobOut = event("bobOut", "alice", standing("bob", false), Set("founded", "bobIn"), 5)
  pure val daveJoins = event("daveJoins", "dave", standing("dave", true), Set(), 10)

  // The helping server knows both expelled Bob and joined Carol; the quick answer omits them.
  pure val FULL_STATE: Merge::RoomState = Map(
    Merge::Slot_PersonSlot({ person: "alice" }) -> founded,
    Merge::Slot_PersonSlot({ person: "bob" }) -> bobOut,
    Merge::Slot_PersonSlot({ person: "carol" }) -> carolIn,
    Merge::Slot_Setting({ name: "topic" }) -> firstTopic)
  pure val QUICK_STATE: Merge::RoomState = Map(
    Merge::Slot_PersonSlot({ person: "alice" }) -> founded,
    Merge::Slot_Setting({ name: "topic" }) -> firstTopic)

  // Older events that later ones cite; the homeserver has to obtain them.
  // eveAdmitsCarol was sent by somebody whom expelled Bob admitted; it never enters the graph, and only one event of Carol, who is a member anyway, cites it.
  pure val CITED: str -> Merge::RoomEvent = Map("bobIn" -> bobIn, "carolIn" -> carolIn,
    "eveAdmitsCarol" -> event("eveAdmitsCarol", "eve", standing("carol", true), Set("eveIn"), 13))

  // Events other servers send after the join, with the events they follow.
  pure val REMOTE: str -> { event: Merge::RoomEvent, parents: Set[str] } = {
    pure val bobExpelsFiona = event("bobExpelsFiona", "bob", standing("fiona", false), Set("bobIn"), 11)
    pure val eveIn = event("eveIn", "bob", standing("eve", true), Set("bobIn"), 12)
    pure val fionaJoins = event("fionaJoins", "fiona", standing("fiona", true), Set(), 14)
    pure val carolViaEve = event("carolViaEve", "carol", topic, Set("eveAdmitsCarol"), 15)
    pure val carolTopic = event("carolTopic", "carol", topic, Set("carolIn"), 16)
    pure val carolOut = event("carolOut", "alice", standing("carol", false), Set("founded", "carolIn"), 17)
    pure val carolBack = event("carolBack", "alice", standing("carol", true), Set("founded", "carolOut"), 18)
    Map(
      "bobExpelsFiona" -> { event: bobExpelsFiona, parents: Set("daveJoins") },
      "fionaJoins" -> { event: fionaJoins, parents: Set("bobExpelsFiona") },
      "eveIn" -> { event: eveIn, parents: Set("daveJoins") },
      "carolViaEve" -> { event: carolViaEve, parents: Set("daveJoins") },
      "carolTopic" -> { event: carolTopic, parents: Set("daveJoins") },
      "carolOut" -> { event: carolOut, parents: Set("daveJoins") },
      "carolBack" -> { event: carolBack, parents: Set("carolOut") })
  }
  pure val daveWrites = event("daveWrites", "dave", topic, Set("daveJoins"), 19)

  var room: Room::RoomGraph
  // Events other servers have yet to send.
  var unsent: Set[str]
  // Traffic already acknowledged to its sender, waiting to be judged; survives a crash.
  var received: Set[str]
  // Full state answered by the helping server, not yet recorded; lost in a crash.
  var fullStateInHand: Set[Merge::RoomState]
  var epoch: int
  var lastCall: Call

  // ---------- contract state transition ----------

  pure def roomAfter(s: Room::RoomGraph, call: Call): Room::RoomGraph = match call {
    | elementIm_homeserver_roomGraph(op) => match op {
        | joinRoom(a) => { record: Room::joined(a.e, a.supplied) }
        | recordCited(a) => { record: Room::withCited(a.e, s.record) }
        | admit(a) => { record: Room::withEntry(Room::judged(a.e, a.parents, s.record), s.record) }
        | supplyFullState(a) => { record: Room::informed(a.i, a.full, s.record) }
        | rejudge(a) => { record: Room::withEntry(Room::rejudged(a.i, s.record), s.record) }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    room' = roomAfter(room, call),
  }

  action init = all {
    room' = Room::initial,
    unsent' = REMOTE.keys(),
    received' = Set(),
    fullStateInHand' = Set(),
    epoch' = 0,
    lastCall' = NoCall,
  }

  def inGraph(id: str): bool = room.record.entries.keys().contains(id)
  def open: Set[str] = Room::unsettled(room.record)

  // ---------- joining and local writing ----------

  action quickJoin = all {
    room.record.entries == Map(),
    unsent' = unsent, received' = received, fullStateInHand' = fullStateInHand, epoch' = epoch,
    commit(elementIm_homeserver_roomGraph(Room::joinRoom({ e: daveJoins, supplied: QUICK_STATE }))),
  }

  // The homeserver places what its user writes on top of whatever it presently regards as the newest events.
  action writeLocally = {
    val parents = Room::frontier(room.record)
    all {
      parents != Set(),
      not(inGraph(daveWrites.id)),
      unsent' = unsent, received' = received, fullStateInHand' = fullStateInHand, epoch' = epoch,
      commit(elementIm_homeserver_roomGraph(Room::admit({ e: daveWrites, parents: parents,
        result: Room::verdictOf(Room::judged(daveWrites, parents, room.record)) }))),
    }
  }

  // ---------- traffic from other servers ----------

  action receive(id: str): bool = all {
    id.in(unsent),
    unsent' = unsent.exclude(Set(id)),
    received' = received.union(Set(id)),
    fullStateInHand' = fullStateInHand, epoch' = epoch,
    commit(NoCall),
  }

  action obtainCited(id: str): bool = all {
    inGraph(daveJoins.id),
    not(id.in(room.record.cited.keys())),
    CITED.get(id).authority.subseteq(Room::known(room.record)),
    received.exists(r => REMOTE.get(r).event.authority.contains(id)),
    unsent' = unsent, received' = received, fullStateInHand' = fullStateInHand, epoch' = epoch,
    commit(elementIm_homeserver_roomGraph(Room::recordCited({ e: CITED.get(id) }))),
  }

  // Traffic waits until the join is recorded and everything it follows or cites is known.
  action judgeReceived(id: str): bool = all {
    id.in(received),
    val it = REMOTE.get(id)
    all {
      it.parents.forall(p => inGraph(p)),
      it.event.authority.subseteq(Room::known(room.record)),
      commit(elementIm_homeserver_roomGraph(Room::admit({ e: it.event, parents: it.parents,
        result: Room::verdictOf(Room::judged(it.event, it.parents, room.record)) }))),
      unsent' = unsent, received' = received.exclude(Set(id)),
      fullStateInHand' = fullStateInHand, epoch' = epoch,
    }
  }

  // ---------- completion in the background ----------

  // Asks the helping server and holds its answer.
  // REQ-14: the only starting condition is recorded in the room itself, so a restarted server asks again.
  action askFullState = all {
    daveJoins.id.in(open),
    fullStateInHand == Set(),
    fullStateInHand' = Set(FULL_STATE),
    unsent' = unsent, received' = received, epoch' = epoch,
    commit(NoCall),
  }

  action recordFullState = all {
    daveJoins.id.in(open),
    fullStateInHand == Set(FULL_STATE),
    fullStateInHand' = Set(),
    unsent' = unsent, received' = received, epoch' = epoch,
    commit(elementIm_homeserver_roomGraph(Room::supplyFullState({ i: daveJoins.id, full: FULL_STATE }))),
  }

  // REQ-12: provisional verdicts are reached again, parents before children.
  action settle(id: str): bool = all {
    id.in(open),
    id != daveJoins.id,
    Room::awaited(room.record.entries.get(id).event, room.record.entries.get(id).parents, room.record) == Set(),
    unsent' = unsent, received' = received, fullStateInHand' = fullStateInHand, epoch' = epoch,
    commit(elementIm_homeserver_roomGraph(Room::rejudge({ i: id, 
      result: if (Room::verdictOf(Room::rejudged(id, room.record)) == Room::Verdict_Accepted) Room::Rejudge_Result_Accepted else Room::Rejudge_Result_Rejected }))),
  }

  // ---------- crash environment ----------

  // A crash matters only while the answer is in hand; at any other time nothing volatile is at stake.
  action crash = all {
    fullStateInHand != Set(),
    epoch' = epoch + 1,
    fullStateInHand' = Set(),
    unsent' = unsent, received' = received,
    commit(NoCall),
  }

  // ---------- participants ----------

  pure val participant_remoteServers = Set("receive")
  pure val participant_homeserver = Set("quickJoin", "writeLocally", "obtainCited", "judgeReceived", "askFullState", "recordFullState", "settle")
  val epoch_homeserver = epoch
  pure val participant_crashEnv = Set("crash")

  action step = {
    nondet id = REMOTE.keys().oneOf()
    nondet citedId = CITED.keys().oneOf()
    nondet waitingId = REMOTE.keys().union(Set("daveWrites")).oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      quickJoin,
      receive(id),
      obtainCited(citedId),
      judgeReceived(id),
      recordFullState,
      settle(waitingId),
      all { roll <= 3, askFullState },
      all { roll == 4, writeLocally },
      all { roll == 5, epoch < 2, crash },
    }
  }

  // ---------- safety on observable state ----------

  // The same events judged by a server that knew the full state from the start.
  // Whether an accepted event is soft failed depends on when it arrived, so that distinction is taken from the present record.
  def informedView: Room::RoomRecord = {
    val r = room.record
    val start: Room::RoomRecord = { ...Room::informed(daveJoins.id, FULL_STATE, Room::joined(daveJoins, QUICK_STATE)), cited: r.cited }
    List("bobExpelsFiona", "eveIn", "fionaJoins", "carolViaEve", "carolTopic", "carolOut", "carolBack", "daveWrites").foldl(start, (acc, id) =>
      if (not(r.entries.keys().contains(id))) acc else {
        val own = r.entries.get(id)
        val fresh = Room::judged(own.event, own.parents, acc)
        Room::withEntry(
          if (Room::verdictOf(fresh) == Room::Verdict_Rejected or Room::verdictOf(own) == Room::Verdict_Rejected) fresh
          else { ...fresh, ruling: own.ruling }, acc)
      })
  }

  def ruled(id: str, v: Room::Verdict): bool = inGraph(id) and Room::verdictOf(room.record.entries.get(id)) == v
  val complete = room.record.entries != Map() and open == Set()

  // REQ-12, REQ-13: once nothing is unsettled, neither the fast join nor a crash leaves a trace in the current state, soft failures aside.
  val completedRoomMatchesInformedServer =
    complete implies Room::currentState(room.record) == Room::currentState(informedView)
  // REQ-13: once nothing is unsettled, exactly the events an informed server refuses are refused.
  val completedVerdictsMatchInformedServer =
    complete implies room.record.entries.keys().forall(id =>
      ruled(id, Room::Verdict_Rejected) iff Room::verdictOf(informedView.entries.get(id)) == Room::Verdict_Rejected)
  // REQ-13: once nothing is unsettled, no accepted event cites a refused one, not even through an event outside the graph.
  val nothingAcceptedRestsOnRefusal = complete implies room.record.entries.keys().forall(id => {
    val direct = room.record.entries.get(id).event.authority
    val indirect = direct.filter(c => c.in(CITED.keys())).map(c => CITED.get(c).authority).flatten()
    not(ruled(id, Room::Verdict_Rejected)) implies
      direct.union(indirect).forall(c => not(ruled(c, Room::Verdict_Rejected)))
  })
  val safety = completedRoomMatchesInformedServer and completedVerdictsMatchInformedServer and nothingAcceptedRestsOnRefusal

  // ---------- reachability witnesses ----------

  // An unsettled event was let through, and an event it rests on through a citation is now refused.
  val witnessVerdictReversed = "carolViaEve".in(open) and ruled("carolViaEve", Room::Verdict_Accepted) and ruled("eveIn", Room::Verdict_Rejected)
  pure val maxSteps_witnessVerdictReversed = 60
  // The opposite direction: an unsettled event is refused because of an expulsion that turned out to be refused itself.
  val witnessRefusalReversed = "fionaJoins".in(open) and ruled("fionaJoins", Room::Verdict_Rejected) and not("bobExpelsFiona".in(open))
  pure val maxSteps_witnessRefusalReversed = 60
  // An admission by an expelled person falls, and everything resting on it falls with it, even through an event that never entered the graph.
  val witnessRefusalInherited = complete and ruled("eveIn", Room::Verdict_Rejected) and ruled("carolViaEve", Room::Verdict_Rejected)
  pure val maxSteps_witnessRefusalInherited = 60
  // REQ-14: a join interrupted by a crash is still completed.
  val witnessCompletedAfterCrash = complete and epoch > 0
  // Expulsion and topic change by the expelled person end up side by side in the graph.
  val witnessConcurrentExpulsion = complete and ruled("carolOut", Room::Verdict_Accepted) and ruled("carolTopic", Room::Verdict_Accepted)
  pure val maxSteps_witnessConcurrentExpulsion = 60
  // Soft failures are set aside in the comparison: the topic change of an expelled person arrived after the expulsion, and she returns later.
  val witnessSoftFailedThenReturned = ruled("carolTopic", Room::Verdict_SoftFailed) and ruled("carolBack", Room::Verdict_Accepted)
  pure val maxSteps_witnessSoftFailedThenReturned = 60
  // A local event was written on top of an event that later turned out to be refused.
  val witnessWrittenOnRefusedEvent = complete and inGraph(daveWrites.id) and
    room.record.entries.get(daveWrites.id).parents.exists(p => ruled(p, Room::Verdict_Rejected))
  pure val maxSteps_witnessWrittenOnRefusedEvent = 60
}
