// @title: Sync Completeness over Concurrent Writers
// @hazard: A client is handed a position that covers an event it never received, because another writer finished that event late or stopped half-way (REQ-16).
// @contracts: elementIm_homeserver_eventLog, elementIm_homeserver_clientSync
module sync_completeness {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import stream_position as Pos from "../.gen/contract"
  import elementIm_homeserver_eventLog as Log from "../.gen/contract"
  import elementIm_homeserver_clientSync as Sync from "../.gen/contract"

  pure val WRITERS = Set("w1", "w2")
  pure val MAX_NUMBERS = 4

  // The shared record of numbered events and the position one answering process has heard of.
  var log: Log::Log
  var follower: Sync::Follower
  // Unfinished writes known to a running writer; lost when that writer stops.
  var writing: Set[(Pos::WriterId, Log::StreamNo)]
  // Writers that stopped and have not yet given up their old writes.
  var stopped: Set[Pos::WriterId]
  var crashes: int
  // Position notices and client traffic; both may be delayed, repeated, or lost.
  var notices: Set[Pos::Position]
  var asks: Set[Pos::Position]
  var chosen: Set[(Pos::Position, Pos::Position)]
  var replies: Set[(Pos::Position, Pos::Position, Set[Log::StreamNo])]
  // What the client holds.
  var token: Pos::Position
  var received: Set[Log::StreamNo]
  var lastCall: Call

  pure def highest(es: Log::StreamNo -> Log::Entry): int = es.keys().fold(0, (acc, n) => if (n > acc) n else acc)
  pure def isOpen(es: Log::StreamNo -> Log::Entry, n: int): bool = es.get(n).fate == Log::Entry_fate_Open
  // The highest number below the first unfinished write that satisfies who.
  pure def settledUpTo(es: Log::StreamNo -> Log::Entry, who: Set[Pos::WriterId]): int = {
    val blocking = es.keys().filter(n => isOpen(es, n) and es.get(n).writer.in(who))
    es.keys().filter(n => blocking.forall(m => n < m)).fold(0, (acc, n) => if (n > acc) n else acc)
  }

  // ---------- contract state transition ----------

  pure def logAfter(s: Log::Log, call: Call): Log::Log = match call {
    | elementIm_homeserver_eventLog(op) => match op {
        | reserve(a) => { entries: s.entries.put(a.result, { writer: a.w, fate: Log::Entry_fate_Open }) }
        | record(a) => { entries: s.entries.put(a.n, { ...s.entries.get(a.n), fate: Log::Entry_fate_Recorded }) }
        | abandon(a) => { entries: s.entries.put(a.n, { ...s.entries.get(a.n), fate: Log::Entry_fate_Abandoned }) }
        | recoverWriter(a) => { entries: s.entries.keys().mapBy(n =>
            if (s.entries.get(n) == { writer: a.w, fate: Log::Entry_fate_Open }) { writer: a.w, fate: Log::Entry_fate_Abandoned }
            else s.entries.get(n)) }
        | publish(_) => s
        | readBetween(_) => s
      }
    | _ => s
  }

  pure def followerAfter(s: Sync::Follower, call: Call): Sync::Follower = match call {
    | elementIm_homeserver_clientSync(op) => match op {
        | hear(a) => { heard: Pos::combine(s.heard, a.p) }
        | nextPosition(_) => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    log' = logAfter(log, call),
    follower' = followerAfter(follower, call),
  }

  action writersUnchanged = all { writing' = writing, stopped' = stopped, crashes' = crashes }
  action trafficUnchanged = all { notices' = notices, asks' = asks, chosen' = chosen, replies' = replies }
  action clientUnchanged = all { token' = token, received' = received }

  action init = all {
    log' = Log::initial, follower' = Sync::initial,
    writing' = Set(), stopped' = Set(), crashes' = 0,
    notices' = Set(), asks' = Set(), chosen' = Set(), replies' = Set(),
    token' = Sync::initial.heard, received' = Set(),
    lastCall' = NoCall,
  }

  // ---------- writers ----------

  action startWrite(w: Pos::WriterId, skip: int): bool = all {
    not(w.in(stopped)),
    highest(log.entries) + skip < MAX_NUMBERS,
    val n = highest(log.entries) + 1 + skip
    all {
      writing' = writing.union(Set((w, n))),
      commit(elementIm_homeserver_eventLog(Log::reserve({ w: w, result: n }))),
    },
    stopped' = stopped, crashes' = crashes, trafficUnchanged, clientUnchanged,
  }

  action finishWrite(w: Pos::WriterId, n: Log::StreamNo): bool = all {
    (w, n).in(writing),
    writing' = writing.exclude(Set((w, n))),
    commit(elementIm_homeserver_eventLog(Log::record({ n: n }))),
    stopped' = stopped, crashes' = crashes, trafficUnchanged, clientUnchanged,
  }

  action giveUpWrite(w: Pos::WriterId, n: Log::StreamNo): bool = all {
    (w, n).in(writing),
    writing' = writing.exclude(Set((w, n))),
    commit(elementIm_homeserver_eventLog(Log::abandon({ n: n }))),
    stopped' = stopped, crashes' = crashes, trafficUnchanged, clientUnchanged,
  }

  action restartWriter(w: Pos::WriterId): bool = all {
    w.in(stopped),
    stopped' = stopped.exclude(Set(w)),
    commit(elementIm_homeserver_eventLog(Log::recoverWriter({ w: w }))),
    writing' = writing, crashes' = crashes, trafficUnchanged, clientUnchanged,
  }

  // Each writer is announced as far as its own writing is complete.
  action announcePosition = {
    val base = settledUpTo(log.entries, WRITERS)
    val ahead = WRITERS.filter(w => settledUpTo(log.entries, Set(w)) > base)
    val p = { base: base, ahead: ahead.mapBy(w => settledUpTo(log.entries, Set(w))) }
    all {
      notices' = notices.union(Set(p)),
      commit(elementIm_homeserver_eventLog(Log::publish({ result: p }))),
      asks' = asks, chosen' = chosen, replies' = replies, writersUnchanged, clientUnchanged,
    }
  }

  // ---------- answering process ----------

  action hearNotice(p: Pos::Position): bool = all {
    p.in(notices),
    commit(elementIm_homeserver_clientSync(Sync::hear({ p: p }))),
    writersUnchanged, trafficUnchanged, clientUnchanged,
  }

  // The process may leave the client where it is.
  action choosePosition(since: Pos::Position, wait: bool): bool = all {
    since.in(asks),
    val upto = if (wait) since else Pos::combine(since, follower.heard)
    all {
      chosen' = chosen.union(Set((since, upto))),
      commit(elementIm_homeserver_clientSync(Sync::nextPosition({ since: since, result: upto }))),
    },
    asks' = asks.exclude(Set(since)),
    notices' = notices, replies' = replies, writersUnchanged, clientUnchanged,
  }

  action readAnswer(since: Pos::Position, upto: Pos::Position): bool = all {
    (since, upto).in(chosen),
    val events = log.entries.keys().filter(n => log.entries.get(n).fate == Log::Entry_fate_Recorded and
      Pos::reaches(upto, log.entries.get(n).writer, n) and not(Pos::reaches(since, log.entries.get(n).writer, n)))
    all {
      replies' = replies.union(Set((since, upto, events))),
      commit(elementIm_homeserver_eventLog(Log::readBetween({ since: since, upto: upto, result: events }))),
    },
    chosen' = chosen.exclude(Set((since, upto))),
    notices' = notices, asks' = asks, writersUnchanged, clientUnchanged,
  }

  // ---------- client ----------

  // Asking again with the same position is how a client recovers from a lost answer.
  action ask = all {
    not(token.in(asks)),
    asks' = asks.union(Set(token)),
    notices' = notices, chosen' = chosen, replies' = replies, writersUnchanged, clientUnchanged,
    commit(NoCall),
  }

  action takeAnswer(since: Pos::Position, upto: Pos::Position, events: Set[Log::StreamNo]): bool = all {
    (since, upto, events).in(replies),
    replies' = replies.exclude(Set((since, upto, events))),
    token' = if (since == token) upto else token,
    received' = if (since == token) received.union(events) else received,
    notices' = notices, asks' = asks, chosen' = chosen, writersUnchanged,
    commit(NoCall),
  }

  // ---------- faults ----------

  action stopWriter(w: Pos::WriterId): bool = all {
    not(w.in(stopped)),
    crashes < 2,
    crashes' = crashes + 1,
    stopped' = stopped.union(Set(w)),
    writing' = writing.filter(x => x._1 != w),
    trafficUnchanged, clientUnchanged,
    commit(NoCall),
  }

  // ---------- participants ----------

  pure val participant_writers = Set("startWrite", "finishWrite", "giveUpWrite", "restartWriter", "announcePosition")
  val epoch_writers = crashes
  pure val participant_answering = Set("hearNotice", "choosePosition", "readAnswer")
  pure val participant_client = Set("ask", "takeAnswer")
  pure val participant_crashEnv = Set("stopWriter")

  pure val NOWHERE: Pos::Position = { base: -1, ahead: Map() }

  action step = {
    nondet w = WRITERS.oneOf()
    nondet skip = Set(0, 1).oneOf()
    nondet job = writing.union(Set(("", 0))).oneOf()
    nondet flag = Set(true, false).oneOf()
    nondet notice = notices.union(Set(NOWHERE)).oneOf()
    nondet since = asks.union(Set(NOWHERE)).oneOf()
    nondet pick = chosen.union(Set((NOWHERE, NOWHERE))).oneOf()
    nondet reply = replies.union(Set((NOWHERE, NOWHERE, Set()))).oneOf()
    nondet roll = 1.to(6).oneOf()
    any {
      startWrite(w, skip), finishWrite(job._1, job._2), restartWriter(w), announcePosition,
      hearNotice(notice), choosePosition(since, flag), readAnswer(pick._1, pick._2),
      ask, takeAnswer(reply._1, reply._2, reply._3),
      all { roll <= 2, giveUpWrite(job._1, job._2) },
      all { roll == 1, stopWriter(w) },
    }
  }

  // ---------- safety on observable state ----------

  def covers(p: Pos::Position, n: Log::StreamNo): bool = Pos::reaches(p, log.entries.get(n).writer, n)

  // REQ-16: every recorded event at or below the client position has reached the client.
  val nothingMissed = log.entries.keys().forall(n =>
    (log.entries.get(n).fate == Log::Entry_fate_Recorded and covers(token, n)) implies n.in(received))
  // REQ-16: the client position never covers a write that is still unfinished.
  val nothingPromisedEarly = log.entries.keys().forall(n => covers(token, n) implies not(isOpen(log.entries, n)))
  val safety = nothingMissed and nothingPromisedEarly

  // ---------- reachability witnesses ----------

  // A later number is already recorded and delivered while an earlier one of the other writer is still unfinished.
  val witnessReadPastSlowWriter = received.exists(n => log.entries.keys().exists(m => m < n and isOpen(log.entries, m)))
  pure val maxSteps_witnessReadPastSlowWriter = 90
  // The client is past a half-finished write whose writer is down and has not given it up yet.
  val witnessReadPastStoppedWriter = received.exists(n => log.entries.keys().exists(m => m < n and
    isOpen(log.entries, m) and log.entries.get(m).writer.in(stopped)))
  pure val maxSteps_witnessReadPastStoppedWriter = 100
  // An answer about to be accepted carries a number lower than one the client already received.
  val witnessLateEventDelivered = replies.exists(r => r._1 == token and r._3.exists(m => received.exists(n => m < n)))
  pure val maxSteps_witnessLateEventDelivered = 90
  // Readers get past a write its writer never finished.
  val witnessProgressPastAbandoned = received.exists(n => log.entries.keys().exists(m => m < n and
    log.entries.get(m).fate == Log::Entry_fate_Abandoned and log.entries.get(m).writer == log.entries.get(n).writer))
  pure val maxSteps_witnessProgressPastAbandoned = 60
}
