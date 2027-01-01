// @title: Federated Join Inbound Queue
// @hazard: Federated events for a room whose remote join is accepted but not yet locally persisted are dropped or acknowledged before a room state decision.
// @contracts: elementIm_homeserver_federation, elementIm_homeserver_roomState
module federatedJoin {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import elementIm_homeserver_federation as Fed from "../.gen/contract"
  import elementIm_homeserver_roomState as Room from "../.gen/contract"

  pure val ROOMS = Set("r1")
  pure val USERS = Set("u1")
  pure val EVENTS = Set("e1", "e2")
  pure val FOUNDER = "u1"
  pure val ROOT = "root"
  pure val KEY_NEW = "k1"

  var fed: Fed::FederationInbox
  var room: Room::RoomStateStore
  var toAck: Set[(str, str)]
  var lastCall: Call

  pure def usersOf(m: str -> Set[str], r: str): Set[str] =
    if (r.in(m.keys())) m.get(r) else Set()
  pure def eventsOf(m: str -> Set[str], r: str): Set[str] =
    if (r.in(m.keys())) m.get(r) else Set()

  pure def finishJoinAfter(s: Fed::FederationInbox, r: str, u: str): Fed::FederationInbox =
    if (usersOf(s.pendingJoins, r).exclude(Set(u)).size() == 0)
    ({ ...s,
      pendingJoins: s.pendingJoins.keys().exclude(Set(r)).mapBy(k => s.pendingJoins.get(k)),
      ready: s.ready.put(r, eventsOf(s.ready, r).union(eventsOf(s.queued, r))),
      queued: s.queued.keys().exclude(Set(r)).mapBy(k => s.queued.get(k))
    })
    else ({ ...s, pendingJoins: s.pendingJoins.put(r, usersOf(s.pendingJoins, r).exclude(Set(u))) })

  pure def federationAfter(s: Fed::FederationInbox, call: Call): Fed::FederationInbox = match call {
    | elementIm_homeserver_federation(op) => match op {
        | beginRemoteJoin(a) => { ...s, pendingJoins: s.pendingJoins.put(a.r, usersOf(s.pendingJoins, a.r).union(Set(a.u))) }
        | receiveEvent(a) => (if (usersOf(s.pendingJoins, a.r).size() > 0)
            ({ ...s, queued: s.queued.put(a.r, eventsOf(s.queued, a.r).union(Set(a.e))) })
            else ({ ...s, ready: s.ready.put(a.r, eventsOf(s.ready, a.r).union(Set(a.e))) }))
        | completeJoin(a) => finishJoinAfter(s, a.r, a.u)
        | ackEvent(a) => { ...s,
            ready: s.ready.put(a.r, eventsOf(s.ready, a.r).exclude(Set(a.e))),
            handled: s.handled.put(a.r, eventsOf(s.handled, a.r).union(Set(a.e))) }
      }
    | _ => s
  }

  pure def submitStateAfter(s: Room::RoomStateStore, r: str, ev: Room::StateEvent, result: Room::SubmitResult): Room::RoomStateStore =
    if (result == Room::SubmitResult_Accepted)
    ({ ...s, rooms: s.rooms.put(r, { ...s.rooms.get(r),
      views: s.rooms.get(r).views.put(ev.id, {
        snapshot: s.rooms.get(r).views.get(ev.pred).snapshot.put(ev.key, ev.id),
        members: s.rooms.get(r).views.get(ev.pred).members
      }),
      heads: s.rooms.get(r).heads.exclude(Set(ev.pred)).union(Set(ev.id)),
      accepted: s.rooms.get(r).accepted.union(Set(ev.id))
    }) })
    else ({ ...s, rooms: s.rooms.put(r, { ...s.rooms.get(r),
      rejected: s.rooms.get(r).rejected.union(Set(ev.id))
    }) })

  pure def roomAfter(s: Room::RoomStateStore, call: Call): Room::RoomStateStore = match call {
    | elementIm_homeserver_roomState(op) => match op {
        | createRoom(a) => { ...s, rooms: s.rooms.put(a.r, {
            views: Map(a.root -> { snapshot: Map(), members: Map(a.founder -> Room::Membership_Join) }),
            heads: Set(a.root),
            accepted: Set(a.root),
            rejected: Set()
          }) }
        | submitStateEvent(a) => submitStateAfter(s, a.r, a.ev, a.result)
        | _ => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    fed' = federationAfter(fed, call),
    room' = roomAfter(room, call),
  }

  action init = all {
    fed' = Fed::initial,
    room' = Room::initial,
    toAck' = Set(),
    lastCall' = NoCall,
  }

  // ---------- homeserver actions ----------

  action startRemoteJoin(r: str, u: str): bool = all {
    not(u.in(usersOf(fed.pendingJoins, r))),
    toAck' = toAck,
    commit(elementIm_homeserver_federation(Fed::beginRemoteJoin({ r: r, u: u }))),
  }

  action persistJoin(r: str, u: str): bool = all {
    u.in(usersOf(fed.pendingJoins, r)),
    not(r.in(room.rooms.keys())),
    u == FOUNDER,
    toAck' = toAck,
    commit(elementIm_homeserver_roomState(Room::createRoom({ r: r, founder: u, root: ROOT }))),
  }

  action finishJoin(r: str, u: str): bool = all {
    u.in(usersOf(fed.pendingJoins, r)),
    r.in(room.rooms.keys()),
    toAck' = toAck,
    commit(elementIm_homeserver_federation(Fed::completeJoin({ r: r, u: u }))),
  }

  action deliverReady(r: str, e: str): bool = all {
    e.in(eventsOf(fed.ready, r)),
    not((r, e).in(toAck)),
    r.in(room.rooms.keys()),
    toAck' = toAck.union(Set((r, e))),
    commit(elementIm_homeserver_roomState(Room::submitStateEvent({
      r: r,
      ev: { id: e, sender: FOUNDER, pred: ROOT, key: KEY_NEW },
      result: Room::SubmitResult_Accepted
    }))),
  }

  action ackReady(r: str, e: str): bool = all {
    (r, e).in(toAck),
    e.in(eventsOf(fed.ready, r)),
    toAck' = toAck.exclude(Set((r, e))),
    commit(elementIm_homeserver_federation(Fed::ackEvent({ r: r, e: e }))),
  }

  // ---------- remote environment ----------

  action remoteSendEvent(r: str, e: str): bool = all {
    not(e.in(eventsOf(fed.queued, r))),
    not(e.in(eventsOf(fed.ready, r))),
    not(e.in(eventsOf(fed.handled, r))),
    toAck' = toAck,
    commit(elementIm_homeserver_federation(Fed::receiveEvent({ r: r, e: e }))),
  }

  // ---------- participants ----------

  // @element: elementIm.homeserver
  pure val participant_homeserver = Set("startRemoteJoin", "persistJoin", "finishJoin", "deliverReady", "ackReady")
  // @environment
  pure val participant_remoteServer = Set("remoteSendEvent")

  action step = {
    nondet r = ROOMS.oneOf()
    nondet u = USERS.oneOf()
    nondet e = EVENTS.oneOf()
    any {
      startRemoteJoin(r, u),
      persistJoin(r, u),
      finishJoin(r, u),
      remoteSendEvent(r, e),
      deliverReady(r, e),
      ackReady(r, e),
    }
  }

  // ---------- safety on observable state ----------

  // REQ-1: federated events for a room are never acknowledged without a room state decision.
  // REQ-8: decentralized room state resolution decides every acknowledged federated event.
  val handledMeansDecided = fed.handled.keys().forall(r => (if (r.in(room.rooms.keys())) fed.handled.get(r).forall(e => (e.in(room.rooms.get(r).accepted) or e.in(room.rooms.get(r).rejected))) else false))
  val queuedOnlyWhileJoinPending = fed.queued.keys().forall(r => (fed.queued.get(r).size() == 0 or usersOf(fed.pendingJoins, r).size() > 0))
  val safety = handledMeansDecided and queuedOnlyWhileJoinPending

  // ---------- reachability witnesses ----------

  val witnessQueuedWhileJoinPending = fed.queued.keys().exists(r => (fed.queued.get(r).size() > 0 and usersOf(fed.pendingJoins, r).size() > 0))
  pure val maxSteps_witnessQueuedWhileJoinPending = 40
  val witnessHandledAfterDecision = fed.handled.keys().exists(r => (r.in(room.rooms.keys()) and fed.handled.get(r).exists(e => (e.in(room.rooms.get(r).accepted) or e.in(room.rooms.get(r).rejected)))))
  pure val maxSteps_witnessHandledAfterDecision = 40
}
