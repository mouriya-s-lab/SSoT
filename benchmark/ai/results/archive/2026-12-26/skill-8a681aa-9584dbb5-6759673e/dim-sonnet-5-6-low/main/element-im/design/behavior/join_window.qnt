// @title: Events Arriving While A Room Join Is In Progress
// @hazard: An event this server acknowledged during its own join is discarded because the join was not yet recorded (REQ-7).
// @contracts: im_homeserver_federation
// REQ-7
module join_window {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import im_homeserver_federation as Fed from "../.gen/contract"

  pure val ROOMS = Set("r1", "r2")
  pure val EVENTS = Set("e1", "e2")

  var fed: Fed::Federation
  // Events the resident server has sent and may still deliver.
  var inflight: Set[(Fed::RoomId, Fed::EventId)]
  // Every event this server answered, whatever it decided to do with it.
  var answered: Set[(Fed::RoomId, Fed::EventId)]
  // Events observed as held for a join, to show they survive it.
  var waited: Set[(Fed::RoomId, Fed::EventId)]
  // Causal token: the join is recorded as in progress and may now be requested.
  var toRequest: Set[Fed::RoomId]
  var asked: Set[Fed::RoomId]
  var aborted: Set[Fed::RoomId]
  var lastCall: Call

  def present(rm: Fed::RoomId): bool = rm.in(fed.rooms.keys())
  def joining(rm: Fed::RoomId): bool = present(rm) and match fed.rooms.get(rm) {
    | Presence_Joining(_) => true
    | _ => false
  }
  def eventsOf(rm: Fed::RoomId): Set[Fed::EventId] = match fed.rooms.get(rm) {
    | Presence_Joining(j) => j.held
    | Presence_Joined(j) => j.processed
  }

  // ---------- contract state transition ----------

  pure def fedAfter(s: Fed::Federation, call: Call): Fed::Federation = match call {
    | im_homeserver_federation(op) => match op {
        | startJoin(a) => { rooms: s.rooms.put(a.rm, Fed::Presence_Joining({ held: Set() })) }
        | receive(a) => match a.result {
            | Arrival_Held => match s.rooms.get(a.rm) {
                | Presence_Joining(j) => { rooms: s.rooms.put(a.rm, Fed::Presence_Joining({ held: j.held.union(Set(a.e)) })) }
                | Presence_Joined(_) => s
              }
            | Arrival_Processed => match s.rooms.get(a.rm) {
                | Presence_Joined(j) => { rooms: s.rooms.put(a.rm, Fed::Presence_Joined({ processed: j.processed.union(Set(a.e)) })) }
                | Presence_Joining(_) => s
              }
            | Arrival_Ignored => s
          }
        | finishJoin(a) => match s.rooms.get(a.rm) {
            | Presence_Joining(j) => { rooms: s.rooms.put(a.rm, Fed::Presence_Joined({ processed: j.held })) }
            | Presence_Joined(_) => s
          }
        | abortJoin(a) => { rooms: s.rooms.keys().exclude(Set(a.rm)).mapBy(r => s.rooms.get(r)) }
        | _ => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    fed' = fedAfter(fed, call),
  }

  action init = all {
    fed' = Fed::initial,
    inflight' = Set(),
    answered' = Set(), waited' = Set(), toRequest' = Set(),
    asked' = Set(),
    aborted' = Set(),
    lastCall' = NoCall,
  }

  // ---------- joining server ----------

  action beginJoin(rm: Fed::RoomId): bool = all {
    not(present(rm)),
    not(rm.in(aborted)),
    toRequest' = toRequest.union(Set(rm)),
    asked' = asked, inflight' = inflight, answered' = answered, waited' = waited, aborted' = aborted,
    commit(im_homeserver_federation(Fed::startJoin({ rm: rm }))),
  }

  // The join is requested from the resident server only after it is recorded as in progress.
  action requestJoin(rm: Fed::RoomId): bool = all {
    rm.in(toRequest),
    toRequest' = toRequest.exclude(Set(rm)),
    asked' = asked.union(Set(rm)),
    inflight' = inflight, answered' = answered, waited' = waited, aborted' = aborted,
    commit(NoCall),
  }

  action recordJoin(rm: Fed::RoomId): bool = all {
    rm.in(asked),
    joining(rm),
    asked' = asked, inflight' = inflight, answered' = answered, waited' = waited, aborted' = aborted, toRequest' = toRequest,
    commit(im_homeserver_federation(Fed::finishJoin({ rm: rm }))),
  }

  action failJoin(rm: Fed::RoomId): bool = all {
    rm.in(asked),
    joining(rm),
    aborted' = aborted.union(Set(rm)),
    asked' = asked, inflight' = inflight, answered' = answered, waited' = waited, toRequest' = toRequest,
    commit(im_homeserver_federation(Fed::abortJoin({ rm: rm }))),
  }

  // ---------- resident server and network ----------

  // The resident server sends events as soon as it has accepted the join.
  action residentSends(rm: Fed::RoomId, e: Fed::EventId): bool = all {
    rm.in(asked),
    inflight' = inflight.union(Set((rm, e))),
    asked' = asked, answered' = answered, waited' = waited, aborted' = aborted, toRequest' = toRequest,
    commit(NoCall),
  }

  // ---------- inbound receiver ----------

  action receiveEvent(rm: Fed::RoomId, e: Fed::EventId): bool = all {
    (rm, e).in(inflight),
    val res = if (not(present(rm))) Fed::Arrival_Ignored
              else if (joining(rm)) Fed::Arrival_Held else Fed::Arrival_Processed
    all {
      inflight' = inflight.exclude(Set((rm, e))),
      answered' = answered.union(Set((rm, e))),
      waited' = if (res == Fed::Arrival_Held) waited.union(Set((rm, e))) else waited,
      asked' = asked, aborted' = aborted, toRequest' = toRequest,
      commit(im_homeserver_federation(Fed::receive({ rm: rm, e: e, result: res }))),
    }
  }

  pure val participant_joiningServer = Set("beginJoin", "requestJoin", "recordJoin", "failJoin")
  pure val participant_residentServer = Set("residentSends")
  pure val participant_receiver = Set("receiveEvent")

  action step = {
    nondet rm = ROOMS.oneOf()
    nondet e = EVENTS.oneOf()
    any {
      beginJoin(rm), requestJoin(rm), recordJoin(rm), failJoin(rm), residentSends(rm, e), receiveEvent(rm, e),
    }
  }

  // ---------- safety and witnesses ----------

  // REQ-7: every event answered during or after the join is held or processed unless the join failed.
  val safety = answered.forall(p => p._1.in(aborted) or (present(p._1) and p._2.in(eventsOf(p._1))))

  // REQ-7: an event held during the join is processed after it completes.
  val witnessHeldThenProcessed = waited.exists(p => present(p._1) and not(joining(p._1)) and p._2.in(eventsOf(p._1)))
  val witnessFailedJoin = waited.exists(p => p._1.in(aborted))
}
