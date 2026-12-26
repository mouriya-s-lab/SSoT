// @title: Commit Visibility and Durability
// @hazard: A commit that other transactions can see, or that was reported successful, is missing after a crash, or a commit refused as conflicting reappears when the database is reopened.
// @contracts: duckdb_engine_txn, duckdb_engine_storage
module commit_durability {
  import contract.* from "../.gen/contract"
  import duckdb_engine_txn as Txn from "../.gen/contract"
  import duckdb_engine_storage as Storage from "../.gen/contract"

  pure val TXNS = Set("t1", "t2", "t3")
  pure val INTENTS = Set("rowA", "rowB", "alter")

  pure def changeOf(intent: str): Txn::Change =
    if (intent == "rowA") Txn::Change_WriteRow({ table: "x", row: "r1" })
    else if (intent == "rowB") Txn::Change_WriteRow({ table: "x", row: "r2" })
    else Txn::Change_AlterTable({ table: "x" })

  // ---------- state ----------
  var txns: Txn::Txns
  var disk: Storage::Disk
  var lastCall: Call
  var running: bool
  var epoch: int
  // Commit path hand-offs, lost in a crash.
  var begun: Set[str]
  var changed: Set[str]
  var admitted: Set[str]
  var logged: Set[str]
  var forced: Set[str]
  var doomed: Set[str]
  // What the outside world has seen or been told.
  var used: Set[str]
  var published: Set[str]
  var acked: Set[str]
  var refused: Set[str]
  var uncertain: Set[str]

  pure val participant_application = Set("beginTxn", "write")
  pure val participant_committer = Set("prepareTxn", "writeLog", "forceLog", "publishTxn", "discardTxn", "acknowledge")
  pure val participant_opener = Set("reopen")
  pure val participant_crashEnv = Set("crash")
  val epoch_committer = epoch

  action init = all {
    txns' = Txn::initial,
    disk' = Storage::initial,
    lastCall' = NoCall,
    running' = true,
    epoch' = 0,
    begun' = Set(), changed' = Set(), admitted' = Set(), logged' = Set(), forced' = Set(), doomed' = Set(),
    used' = Set(), published' = Set(), acked' = Set(), refused' = Set(), uncertain' = Set(),
  }

  // The transaction manager of one process run; after a crash the run is over.
  val serving = running and epoch == 0

  action callTxn(c: Txn::Call): bool = lastCall' = duckdb_engine_txn(c)
  action callStorage(c: Storage::Call): bool = lastCall' = duckdb_engine_storage(c)

  action keepOutside = all {
    used' = used, published' = published, acked' = acked, refused' = refused, uncertain' = uncertain,
  }

  action beginTxn(t: str): bool = all {
    serving,
    not(used.contains(t)),
    callTxn(Txn::begin({ t: t })),
    txns' = { ...txns, open: txns.open.put(t, Txn::Open_Active({ start: txns.history.length(), changes: Set() })) },
    used' = used.union(Set(t)),
    begun' = begun.union(Set(t)),
    changed' = changed, admitted' = admitted, logged' = logged, forced' = forced, doomed' = doomed,
    disk' = disk, running' = running, epoch' = epoch,
    published' = published, acked' = acked, refused' = refused, uncertain' = uncertain,
  }

  action write(t: str, intent: str): bool = all {
    serving,
    t.in(begun),
    val c = changeOf(intent)
    val start = match txns.open.get(t) {
      | Open_Active(a) => a.start
      | Open_Reserved(r) => r.start
    }
    all {
      callTxn(Txn::change({ t: t, c: c, result: Txn::Recording_Recorded })),
      txns' = { ...txns, open: txns.open.put(t, Txn::Open_Active({ start: start, changes: Set(c) })) },
    },
    begun' = begun.exclude(Set(t)),
    changed' = changed.union(Set(t)),
    admitted' = admitted, logged' = logged, forced' = forced, doomed' = doomed,
    disk' = disk, running' = running, epoch' = epoch,
    keepOutside,
  }

  // REQ-2: the conflict decision comes before anything reaches the log.
  action prepareTxn(t: str, accept: bool): bool = all {
    serving,
    t.in(changed),
    val must = Txn::mustAdmit(txns.history, txns.open, t)
    val never = Txn::mustRefuse(txns.history, txns.open, t)
    val ok = must or (accept and not(never))
    val entry = match txns.open.get(t) {
      | Open_Active(a) => { start: a.start, changes: a.changes }
      | Open_Reserved(r) => { start: r.start, changes: r.changes }
    }
    all {
      callTxn(Txn::prepare({ t: t, result: if (ok) Txn::Prepared_Prepared else Txn::Prepared_Aborted })),
      txns' = { ...txns, open: if (ok) txns.open.put(t, Txn::Open_Reserved(entry))
                               else txns.open.keys().exclude(Set(t)).mapBy(u => txns.open.get(u)) },
      admitted' = if (ok) admitted.union(Set(t)) else admitted,
      refused' = if (ok) refused else refused.union(Set(t)),
    },
    changed' = changed.exclude(Set(t)),
    begun' = begun, logged' = logged, forced' = forced, doomed' = doomed,
    disk' = disk, running' = running, epoch' = epoch,
    used' = used, published' = published, acked' = acked, uncertain' = uncertain,
  }

  action writeLog(t: str): bool = all {
    serving,
    t.in(admitted),
    val res = if (disk.halted) Storage::Appended_Refused else Storage::Appended_Appended
    all {
      callStorage(Storage::appendCommit({ c: t, result: res })),
      disk' = if (disk.halted) disk
              else { ...disk, records: disk.records.put(t, Storage::Place_Unsynced) },
      logged' = if (disk.halted) logged else logged.union(Set(t)),
      doomed' = if (disk.halted) doomed.union(Set(t)) else doomed,
      uncertain' = if (disk.halted) uncertain.union(Set(t)) else uncertain,
    },
    admitted' = admitted.exclude(Set(t)),
    txns' = txns, begun' = begun, changed' = changed, forced' = forced,
    running' = running, epoch' = epoch,
    used' = used, published' = published, acked' = acked, refused' = refused,
  }

  // One force covers every record written so far.
  action forceLog(broken: bool): bool = all {
    serving,
    logged != Set(),
    val res = if (disk.halted) Storage::Synced_Refused
              else if (broken) Storage::Synced_Failed
              else Storage::Synced_Durable
    all {
      callStorage(Storage::sync({ result: res })),
      disk' = if (res == Storage::Synced_Durable)
                { ...disk, records: disk.records.keys().mapBy(c => Storage::Place_Durable) }
              else if (res == Storage::Synced_Failed) { ...disk, halted: true }
              else disk,
      forced' = if (res == Storage::Synced_Durable) forced.union(logged) else forced,
      doomed' = if (res == Storage::Synced_Durable) doomed else doomed.union(logged),
      // Without a successful force the outcome is unknown, not refused.
      uncertain' = if (res == Storage::Synced_Durable) uncertain else uncertain.union(logged),
    },
    logged' = Set(),
    txns' = txns, begun' = begun, changed' = changed, admitted' = admitted,
    running' = running, epoch' = epoch,
    used' = used, published' = published, acked' = acked, refused' = refused,
  }

  // REQ-2: only a forced commit becomes visible to other transactions.
  action publishTxn(t: str): bool = all {
    serving,
    t.in(forced),
    val entry = match txns.open.get(t) {
      | Open_Active(a) => { start: a.start, changes: a.changes }
      | Open_Reserved(r) => { start: r.start, changes: r.changes }
    }
    all {
      callTxn(Txn::publish({ t: t })),
      txns' = { history: txns.history.append(entry),
                open: txns.open.keys().exclude(Set(t)).mapBy(u => txns.open.get(u)) },
    },
    forced' = forced.exclude(Set(t)),
    published' = published.union(Set(t)),
    begun' = begun, changed' = changed, admitted' = admitted, logged' = logged, doomed' = doomed,
    disk' = disk, running' = running, epoch' = epoch,
    used' = used, acked' = acked, refused' = refused, uncertain' = uncertain,
  }

  action discardTxn(t: str): bool = all {
    serving,
    t.in(doomed),
    callTxn(Txn::discard({ t: t })),
    txns' = { ...txns, open: txns.open.keys().exclude(Set(t)).mapBy(u => txns.open.get(u)) },
    doomed' = doomed.exclude(Set(t)),
    begun' = begun, changed' = changed, admitted' = admitted, logged' = logged, forced' = forced,
    disk' = disk, running' = running, epoch' = epoch,
    keepOutside,
  }

  action acknowledge(t: str): bool = all {
    serving,
    t.in(published),
    not(acked.contains(t)),
    lastCall' = NoCall,
    acked' = acked.union(Set(t)),
    txns' = txns, disk' = disk, running' = running, epoch' = epoch,
    begun' = begun, changed' = changed, admitted' = admitted, logged' = logged, forced' = forced, doomed' = doomed,
    used' = used, published' = published, refused' = refused, uncertain' = uncertain,
  }

  action crash = all {
    running,
    running' = false,
    epoch' = epoch + 1,
    begun' = Set(), changed' = Set(), admitted' = Set(), logged' = Set(), forced' = Set(), doomed' = Set(),
    lastCall' = NoCall,
    txns' = txns, disk' = disk,
    keepOutside,
  }

  // Which part of the unforced records survives is up to the environment.
  action reopen(kept: Set[str]): bool = all {
    not(running),
    val durable = disk.records.keys().filter(c => disk.records.get(c) == Storage::Place_Durable)
    val survivors = durable.union(kept.intersect(disk.records.keys()))
    all {
      callStorage(Storage::recover({
        unreadable: Set(),
        result: Storage::Recover_Result_Recovered({ commits: survivors }) })),
      disk' = { records: survivors.mapBy(c => Storage::Place_Durable), halted: false },
    },
    running' = true,
    txns' = txns, epoch' = epoch,
    begun' = begun, changed' = changed, admitted' = admitted, logged' = logged, forced' = forced, doomed' = doomed,
    keepOutside,
  }

  action step = {
    nondet t = TXNS.oneOf()
    nondet intent = INTENTS.oneOf()
    nondet accept = Set(true, false).oneOf()
    nondet forceRoll = 1.to(5).oneOf()
    nondet crashRoll = 1.to(5).oneOf()
    nondet kept = TXNS.powerset().oneOf()
    any {
      beginTxn(t),
      write(t, intent),
      prepareTxn(t, accept),
      writeLog(t),
      forceLog(forceRoll == 1),
      publishTxn(t),
      discardTxn(t),
      acknowledge(t),
      all { crashRoll == 1, crash },
      reopen(kept),
    }
  }

  // ---------- safety ----------
  val durableNow = disk.records.keys().filter(c => disk.records.get(c) == Storage::Place_Durable)
  // REQ-2: a commit that others can see or that was reported successful is durable.
  val seenIsDurable = published.union(acked).subseteq(durableNow)
  // A commit refused as conflicting never reaches the log, so it cannot return.
  val refusedNeverReturns = refused.intersect(disk.records.keys()) == Set()
  val safety = seenIsDurable and refusedNeverReturns

  // ---------- reachability ----------
  // A transaction was refused because of another one that is admitted but not yet visible.
  val witnessRefusedByUnpublished = refused != Set() and txns.history.length() == 0
  val witnessTwoForcedTogether = forced.size() >= 2
  val witnessCrashAfterVisible = not(running) and published != Set()
  val witnessReopenedWithCommit = running and epoch > 0 and published != Set()
  // A commit whose force failed may still be there after reopening.
  val witnessUncertainReturns =
    running and epoch > 0 and uncertain.intersect(disk.records.keys()) != Set()
  val witnessUncertainDiscarded = disk.halted and uncertain != Set() and doomed == Set()
  pure val maxSteps_witnessRefusedByUnpublished = 30
  pure val maxSteps_witnessTwoForcedTogether = 40
  pure val maxSteps_witnessCrashAfterVisible = 40
  pure val maxSteps_witnessReopenedWithCommit = 40
  pure val maxSteps_witnessUncertainReturns = 40
  pure val maxSteps_witnessUncertainDiscarded = 40
}
