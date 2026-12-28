// @title: Durable Commit, Checkpoint and Crash Recovery
// @hazard: A commit reported successful or already visible is missing after a crash during commit or checkpoint.
// Applying a commit twice is excluded by the database contract keeping each record in one place.
// @contracts: duckdb_engine_txn, duckdb_database
module durableCommit {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import duckdb_engine_txn as Txn from "../.gen/contract"
  import duckdb_database as Db from "../.gen/contract"

  pure val TXN_IDS = Set("t1", "t2", "t3")

  var txns: Txn::Txns
  var db: Db::File
  // Identities never handed out yet; they survive restarts.
  var freshIds: Set[Txn::TxnId]
  var epoch: int
  // Causal tokens of the running process, lost in a crash.
  var toPrepare: Set[Txn::TxnId]
  var toRollback: Set[Txn::TxnId]
  var toAppend: Set[Txn::TxnId]
  var toSync: Set[Txn::TxnId]
  var toPublish: Set[Txn::TxnId]
  var toAck: Set[Txn::TxnId]
    // Commit results already told to callers.
  var acked: Set[Txn::TxnId]
  var toRestart: Set[Set[Txn::TxnId]]
  // What callers and readers had observed, to compare against after a restart.
  var shown: Set[Txn::TxnId]
  var appended: Set[Txn::TxnId]
  var ackedAtCrash: Set[Txn::TxnId]
  var imagedAtCrash: Set[Txn::TxnId]
  var lastCall: Call

  def inPlace(p: Db::Place): Set[Txn::TxnId] = db.records.keys().filter(t => db.records.get(t) == p)
  def durable: Set[Txn::TxnId] = inPlace(Db::Place_Imaged).union(inPlace(Db::Place_Logged))
  def running: bool = toRestart == Set()
  pure def txnOf(e: Txn::Entry): Txn::Txn = match e {
    | Entry_Active(a) => a.txn
    | Entry_Admitted(a) => a.txn
    | Entry_Visible => { snapshot: 0, reads: Set(), writes: Set() }
  }
  def visibleIds: Set[Txn::TxnId] = txns.txns.keys().filter(t => txns.txns.get(t) == Txn::Entry_Visible)

  // ---------- contract state transition ----------

  pure def txnsAfter(s: Txn::Txns, call: Call): Txn::Txns = match call {
    | duckdb_engine_txn(op) => match op {
        | begin(a) => { ...s, txns: s.txns.put(a.t, Txn::Entry_Active({ txn: { snapshot: s.history.length(), reads: Set(), writes: Set() } })) }
        | touch(_) => s
        | prepare(a) => match a.result {
            | Verdict_Ready => { ...s, txns: s.txns.put(a.t, Txn::Entry_Admitted({ txn: txnOf(s.txns.get(a.t)) })) }
            | Verdict_Conflict => s
          }
        | publish(a) => { txns: s.txns.put(a.t, Txn::Entry_Visible), history: s.history.append(txnOf(s.txns.get(a.t)).writes) }
        | rollback(a) => { ...s, txns: s.txns.keys().exclude(Set(a.t)).mapBy(k => s.txns.get(k)) }
        | restart(a) => { txns: a.recovered.mapBy(_ => Txn::Entry_Visible), history: List() }
      }
    | _ => s
  }

  pure def dbAfter(s: Db::File, call: Call, lost: Set[Txn::TxnId]): Db::File = match call {
    | duckdb_database(op) => match op {
        | appendRecord(a) => { records: s.records.put(a.t, Db::Place_Unsynced) }
        | sync => { records: s.records.keys().mapBy(t =>
            if (s.records.get(t) == Db::Place_Unsynced) Db::Place_Logged else s.records.get(t)) }
        | crashRecover(_) => { records: s.records.keys().exclude(lost).mapBy(t =>
            if (s.records.get(t) == Db::Place_Unsynced) Db::Place_Logged else s.records.get(t)) }
        | publishCheckpoint(a) => { records: s.records.keys().mapBy(t =>
            if (t.in(a.covered)) Db::Place_Imaged else s.records.get(t)) }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    txns' = txnsAfter(txns, call),
    db' = dbAfter(db, call, Set()),
  }

  action init = all {
    txns' = Txn::initial,
    db' = Db::initial,
    freshIds' = TXN_IDS,
    epoch' = 0,
    toPrepare' = Set(), toRollback' = Set(), toAppend' = Set(),
    toSync' = Set(), toPublish' = Set(), toAck' = Set(),
    acked' = Set(), toRestart' = Set(),
    shown' = Set(), appended' = Set(), ackedAtCrash' = Set(), imagedAtCrash' = Set(),
    lastCall' = NoCall,
  }

  // ---------- sessions ----------

  action beginTxn(t: Txn::TxnId): bool = all {
    running, t.in(freshIds),
    freshIds' = freshIds.exclude(Set(t)),
    toPrepare' = toPrepare.union(Set(t)), toRollback' = toRollback, toAppend' = toAppend, toSync' = toSync,
    toPublish' = toPublish, toAck' = toAck, acked' = acked,
    toRestart' = toRestart, epoch' = epoch,
    shown' = shown, appended' = appended, ackedAtCrash' = ackedAtCrash, imagedAtCrash' = imagedAtCrash,
    commit(duckdb_engine_txn(Txn::begin({ t: t }))),
  }

  action requestCommit(t: Txn::TxnId, accept: bool): bool = all {
    running, t.in(toPrepare),
    val res = if (accept) Txn::Verdict_Ready else Txn::Verdict_Conflict
    all {
      toPrepare' = toPrepare.exclude(Set(t)),
      toAppend' = if (accept) toAppend.union(Set(t)) else toAppend,
      toRollback' = if (accept) toRollback else toRollback.union(Set(t)),
      freshIds' = freshIds, toSync' = toSync, toPublish' = toPublish, toAck' = toAck,
      acked' = acked, toRestart' = toRestart, epoch' = epoch,
      shown' = shown, appended' = appended, ackedAtCrash' = ackedAtCrash, imagedAtCrash' = imagedAtCrash,
      commit(duckdb_engine_txn(Txn::prepare({ t: t, result: res }))),
    }
  }

  action abortTxn(t: Txn::TxnId): bool = all {
    running, t.in(toRollback),
    toRollback' = toRollback.exclude(Set(t)),
    freshIds' = freshIds, toPrepare' = toPrepare, toAppend' = toAppend, toSync' = toSync,
    toPublish' = toPublish, toAck' = toAck, acked' = acked,
    toRestart' = toRestart, epoch' = epoch,
    shown' = shown, appended' = appended, ackedAtCrash' = ackedAtCrash, imagedAtCrash' = imagedAtCrash,
    commit(duckdb_engine_txn(Txn::rollback({ t: t }))),
  }

  // ---------- commit durability ----------

  action writeLog(t: Txn::TxnId): bool = all {
    running, t.in(toAppend),
    toAppend' = toAppend.exclude(Set(t)),
    toSync' = toSync.union(Set(t)),
    freshIds' = freshIds, toPrepare' = toPrepare, toRollback' = toRollback,
    toPublish' = toPublish, toAck' = toAck, acked' = acked,
    toRestart' = toRestart, epoch' = epoch,
    appended' = appended.union(Set(t)), shown' = shown, ackedAtCrash' = ackedAtCrash, imagedAtCrash' = imagedAtCrash,
    commit(duckdb_database(Db::appendRecord({ t: t }))),
  }

  // REQ-2: one sync makes every appended commit durable; only then may any of them become visible.
  action syncLog: bool = all {
    running, toSync != Set(),
    toPublish' = toPublish.union(toSync),
    toSync' = Set(),
    freshIds' = freshIds, toPrepare' = toPrepare, toRollback' = toRollback,
    toAppend' = toAppend, toAck' = toAck, acked' = acked,
    toRestart' = toRestart, epoch' = epoch,
    shown' = shown, appended' = appended, ackedAtCrash' = ackedAtCrash, imagedAtCrash' = imagedAtCrash,
    commit(duckdb_database(Db::sync)),
  }

  action makeVisible(t: Txn::TxnId): bool = all {
    running, t.in(toPublish),
    toPublish' = toPublish.exclude(Set(t)),
    toAck' = toAck.union(Set(t)),
    freshIds' = freshIds, toPrepare' = toPrepare, toRollback' = toRollback,
    toAppend' = toAppend, toSync' = toSync, acked' = acked,
    toRestart' = toRestart, epoch' = epoch,
    shown' = shown.union(Set(t)), appended' = appended, ackedAtCrash' = ackedAtCrash, imagedAtCrash' = imagedAtCrash,
    commit(duckdb_engine_txn(Txn::publish({ t: t }))),
  }

  action reportSuccess(t: Txn::TxnId): bool = all {
    running, t.in(toAck),
    toAck' = toAck.exclude(Set(t)),
    acked' = acked.union(Set(t)),
    freshIds' = freshIds, toPrepare' = toPrepare, toRollback' = toRollback,
    toAppend' = toAppend, toSync' = toSync, toPublish' = toPublish, toRestart' = toRestart, epoch' = epoch,
    shown' = shown, appended' = appended, ackedAtCrash' = ackedAtCrash, imagedAtCrash' = imagedAtCrash,
    commit(NoCall),
  }

  // ---------- checkpoint ----------

  // REQ-2: the checkpoint drops from the log only what its image already holds.
  action switchHeader(covered: Set[Txn::TxnId]): bool = all {
    running, covered != Set(), covered.subseteq(inPlace(Db::Place_Logged)),
    freshIds' = freshIds, toPrepare' = toPrepare, toRollback' = toRollback,
    toAppend' = toAppend, toSync' = toSync, toPublish' = toPublish, toAck' = toAck,
    acked' = acked, toRestart' = toRestart, epoch' = epoch,
    shown' = shown, appended' = appended, ackedAtCrash' = ackedAtCrash, imagedAtCrash' = imagedAtCrash,
    commit(duckdb_database(Db::publishCheckpoint({ covered: covered }))),
  }

  // ---------- crash environment ----------

  action crash(lost: Set[Txn::TxnId]): bool = all {
    lost.subseteq(inPlace(Db::Place_Unsynced)),
    val recovered = db.records.keys().exclude(lost)
    val call = duckdb_database(Db::crashRecover({ result: recovered }))
    all {
      lastCall' = call,
      db' = dbAfter(db, call, lost),
      txns' = txns,
      toRestart' = Set(recovered),
    },
    epoch' = epoch + 1,
    freshIds' = freshIds, acked' = acked, shown' = shown, appended' = appended,
    ackedAtCrash' = acked, imagedAtCrash' = inPlace(Db::Place_Imaged),
    toPrepare' = Set(), toRollback' = Set(), toAppend' = Set(),
    toSync' = Set(), toPublish' = Set(), toAck' = Set(),
  }

  action restartFrom(recovered: Set[Txn::TxnId]): bool = all {
    recovered.in(toRestart),
    toRestart' = Set(),
    freshIds' = freshIds, toPrepare' = toPrepare, toRollback' = toRollback,
    toAppend' = toAppend, toSync' = toSync, toPublish' = toPublish, toAck' = toAck,
    acked' = acked, epoch' = epoch,
    shown' = shown, appended' = appended, ackedAtCrash' = ackedAtCrash, imagedAtCrash' = imagedAtCrash,
    commit(duckdb_engine_txn(Txn::restart({ recovered: recovered }))),
  }

  // ---------- participants ----------

  pure val participant_session = Set("beginTxn", "requestCommit", "abortTxn", "reportSuccess")
  pure val participant_committer = Set("writeLog", "syncLog", "makeVisible", "restartFrom")
  pure val participant_checkpointer = Set("switchHeader")
  val epoch_session = epoch
  val epoch_committer = epoch
  val epoch_checkpointer = epoch
  pure val participant_crashEnv = Set("crash")

  action step = {
    nondet t = TXN_IDS.oneOf()
    nondet accept = Set(true, true, false).oneOf()
    nondet lost = inPlace(Db::Place_Unsynced).powerset().oneOf()
    nondet cov = inPlace(Db::Place_Logged).powerset().oneOf()
    nondet rec = toRestart.union(Set(Set())).oneOf()
    nondet roll = 1.to(6).oneOf()
    any {
      beginTxn(t), requestCommit(t, accept), abortTxn(t),
      writeLog(t), syncLog, makeVisible(t), reportSuccess(t),
      switchHeader(cov),
      all { roll == 1, epoch < 2, crash(lost) },
      restartFrom(rec),
    }
  }

  // ---------- safety on observable state ----------

  // REQ-1, REQ-2: every commit reported successful stays recoverable.
  val ackedDurable = acked.subseteq(durable)
  // REQ-2: no transaction sees a commit that a crash could still take away.
  val visibleDurable = visibleIds.subseteq(durable)
  // REQ-1, REQ-2: once running again, everything ever visible or reported is visible.
  val observedStaysVisible = running implies shown.union(acked).subseteq(visibleIds)
  val safety = ackedDurable and visibleDurable and observedStaysVisible

  // ---------- reachability witnesses ----------

  val witnessAckedSurvivesCrash = running and ackedAtCrash != Set()
  pure val maxSteps_witnessAckedSurvivesCrash = 40
  // REQ-2: a commit appended but never shown before the crash comes back after it.
  val witnessUnshownRecovered = running and epoch > 0 and visibleIds.exists(t => not(t.in(shown)))
  pure val maxSteps_witnessUnshownRecovered = 40
  val witnessUnsyncedLost = running and epoch > 0 and appended.exists(t => not(t.in(db.records.keys())))
  pure val maxSteps_witnessUnsyncedLost = 40
  val witnessCrashAfterCheckpoint = running and imagedAtCrash != Set()
  pure val maxSteps_witnessCrashAfterCheckpoint = 40
}
