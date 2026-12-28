// @title: Commit Visibility and Shared Log Sync
// @hazard: A transaction sees a commit, or the application is told it succeeded, although the log never made that commit durable (REQ-3, REQ-4).
// @contracts: duckdb_engine_transactions, duckdb_log
module commit_visibility {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import version_visibility as Vis from "../.gen/contract"
  import duckdb_engine_transactions as Txn from "../.gen/contract"
  import duckdb_log as Log from "../.gen/contract"

  pure val TXNS = Set("t1", "t2", "t3", "t4")
  pure val ROWS = Set("r1", "r2")
  pure val SEGMENT = 1

  var txn: Txn::Versions
  var wal: Log::LogFiles
  // Commits recorded in the log and waiting for their place in the commit order.
  var toPublish: Set[Log::TxId]
  // Commit positions a finished sync has covered and that may now be settled.
  var toSettle: Set[int]
  var lastCall: Call

  pure def newestChange(s: Txn::Versions, i: Txn::RowId): List[Txn::Author] =
    if (i.in(s.changes.keys())) s.changes.get(i) else List()
  pure def viewOf(s: Txn::Versions, t: Log::TxId): int = match s.active.get(t) {
    | Activity_Running(r) => r.asOf
    | Activity_Refused => -1
  }
  pure def isRunning(s: Txn::Versions, t: Log::TxId): bool =
    t.in(s.active.keys()) and s.active.get(t) != Txn::Activity_Refused
  pure def mayWrite(s: Txn::Versions, t: Log::TxId, i: Txn::RowId): bool = {
    val h = newestChange(s, i)
    h.length() == 0 or Vis::sees(Txn::standing(t, h[h.length() - 1]), viewOf(s, t))
  }
  pure def hasChanges(s: Txn::Versions, t: Log::TxId): bool =
    s.changes.keys().exists(i => s.changes.get(i).indices().exists(k => s.changes.get(i)[k] == Txn::Author_TxId(t)))

  // ---------- contract state transition ----------

  pure def txnAfter(s: Txn::Versions, call: Call): Txn::Versions = match call {
    | duckdb_engine_transactions(op) => match op {
        | openView(a) => { ...s, active: s.active.put(a.result, Txn::Activity_Running({ asOf: s.settled })) }
        | read(_) => s
        | write(a) => {
            val h = newestChange(s, a.i)
            if (a.result == Txn::WriteResult_Conflict) { ...s, active: s.active.set(a.t, Txn::Activity_Refused) }
            else if (h.length() > 0 and h[h.length() - 1] == Txn::Author_TxId(a.t)) s
            else { ...s, changes: s.changes.put(a.i, h.append(Txn::Author_TxId(a.t))) }
          }
        | publish(a) => {
            val n = s.commits.length() + 1
            { ...s, active: s.active.keys().exclude(Set(a.t)).mapBy(t => s.active.get(t)),
              commits: s.commits.append(a.t),
              changes: s.changes.keys().mapBy(i => s.changes.get(i).foldl(List(), (acc, c) =>
                acc.append(if (c == Txn::Author_TxId(a.t)) Txn::Author_Committed({ at: n }) else c))) }
          }
        | settle(a) => { ...s, settled: a.n }
        | rollback(a) => {
            { ...s, active: s.active.keys().exclude(Set(a.t)).mapBy(t => s.active.get(t)),
              changes: s.changes.keys().filter(i => s.changes.get(i) != List(Txn::Author_TxId(a.t)))
                .mapBy(i => s.changes.get(i).select(c => c != Txn::Author_TxId(a.t))) }
          }
      }
    | _ => s
  }

  pure def logAfter(s: Log::LogFiles, call: Call): Log::LogFiles = match call {
    | duckdb_log(op) => match op {
        | recordCommit(a) => { ...s, segments: s.segments.setBy(a.g, seg => { ...seg, records: seg.records.append(a.t) }) }
        | sync(a) =>
            if (a.result == Log::SyncResult_Failed) { ...s, stopped: true }
            else { ...s, segments: s.segments.setBy(a.g, seg => { ...seg, synced: seg.records.length() }) }
        | _ => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    txn' = txnAfter(txn, call),
    wal' = logAfter(wal, call),
  }

  action init = all {
    txn' = Txn::initial,
    wal' = Log::initial,
    toPublish' = Set(),
    toSettle' = Set(),
    lastCall' = NoCall,
  }

  // ---------- application ----------

  // The view of a transaction is fixed here and excludes commits whose sync is still open.
  action beginTransaction(t: Log::TxId): bool = all {
    not(t.in(txn.active.keys())),
    txn.commits.select(c => c == t).length() == 0,
    toPublish' = toPublish, toSettle' = toSettle,
    commit(duckdb_engine_transactions(Txn::openView({ result: t }))),
  }

  action changeRow(t: Log::TxId, i: Txn::RowId): bool = all {
    isRunning(txn, t),
    not(t.in(toPublish)),
    toPublish' = toPublish, toSettle' = toSettle,
    commit(duckdb_engine_transactions(Txn::write({ t: t, i: i,
      result: if (mayWrite(txn, t, i)) Txn::WriteResult_Written else Txn::WriteResult_Conflict }))),
  }

  action abandonTransaction(t: Log::TxId): bool = all {
    t.in(txn.active.keys()),
    not(t.in(toPublish)),
    toPublish' = toPublish, toSettle' = toSettle,
    commit(duckdb_engine_transactions(Txn::rollback({ t: t }))),
  }

  // ---------- commit path ----------

  // REQ-3: the changes reach the log before the commit takes its place in the commit order.
  action logCommit(t: Log::TxId): bool = all {
    not(wal.stopped),
    isRunning(txn, t),
    hasChanges(txn, t),
    not(t.in(toPublish)),
    toPublish' = toPublish.union(Set(t)),
    toSettle' = toSettle,
    commit(duckdb_log(Log::recordCommit({ g: SEGMENT, t: t }))),
  }

  action publishCommit(t: Log::TxId): bool = all {
    not(wal.stopped),
    t.in(toPublish),
    toPublish' = toPublish.exclude(Set(t)),
    toSettle' = toSettle,
    commit(duckdb_engine_transactions(Txn::publish({ t: t }))),
  }

  // REQ-4: one sync serves every commit published so far; a failed one settles none of them.
  action syncLog(ok: bool): bool = all {
    not(wal.stopped),
    txn.commits.length() > txn.settled,
    toSettle' = if (ok) toSettle.union(Set(txn.commits.length())) else toSettle,
    toPublish' = toPublish,
    commit(duckdb_log(Log::sync({ g: SEGMENT, result: if (ok) Log::SyncResult_Synced else Log::SyncResult_Failed }))),
  }

  // Tells the application that commits up to n succeeded and lets new views include them.
  action settleCommits(n: int): bool = all {
    n.in(toSettle),
    n > txn.settled,
    toSettle' = toSettle.filter(m => m > n),
    toPublish' = toPublish,
    commit(duckdb_engine_transactions(Txn::settle({ n: n }))),
  }

  // ---------- participants ----------

  pure val participant_application = Set("beginTransaction", "changeRow", "abandonTransaction")
  pure val participant_transactionManagement = Set("logCommit", "publishCommit", "syncLog", "settleCommits")

  action step = {
    nondet t = TXNS.oneOf()
    nondet i = ROWS.oneOf()
    nondet n = 1.to(4).oneOf()
    nondet roll = 1.to(6).oneOf()
    any {
      beginTransaction(t), changeRow(t, i),
      logCommit(t), publishCommit(t), settleCommits(n),
      all { roll <= 3, syncLog(true) },
      all { roll == 4, syncLog(false) },
      all { roll == 5, abandonTransaction(t) },
    }
  }

  // ---------- safety on observable state ----------

  val durable = {
    val seg = wal.segments.get(SEGMENT)
    seg.records.slice(0, seg.synced).foldl(Set(), (acc, t) => acc.union(Set(t)))
  }
  def commitsUpTo(n: int): Set[Log::TxId] =
    txn.commits.slice(0, n).foldl(Set(), (acc, t) => acc.union(Set(t)))
  // REQ-3: every commit inside a running transaction's view is durable.
  val viewsAreDurable = txn.active.keys().forall(t => isRunning(txn, t) implies
    commitsUpTo(viewOf(txn, t)).subseteq(durable))
  // REQ-4: every commit reported as successful is durable, whether or not a later sync failed.
  val reportedAreDurable = commitsUpTo(txn.settled).subseteq(durable)
  val safety = viewsAreDurable and reportedAreDurable

  // ---------- reachability witnesses ----------

  // A view opened while a published commit still awaits its sync does not include that commit.
  val witnessPendingCommitHidden = wal.stopped == false and txn.commits.length() > txn.settled and
    txn.active.keys().exists(t => isRunning(txn, t) and not(t.in(toPublish)) and not(hasChanges(txn, t)))
  // REQ-4: a sync shared by two commits fails and neither is reported.
  val witnessSharedSyncFails = wal.stopped and txn.commits.length() >= txn.settled + 2
  pure val maxSteps_witnessSharedSyncFails = 40
  // One sync settles two commits that a later view sees together.
  val witnessLaterViewSeesBoth = txn.settled >= 2 and
    txn.active.keys().exists(t => isRunning(txn, t) and viewOf(txn, t) >= 2)
  pure val maxSteps_witnessLaterViewSeesBoth = 40
  // Two transactions change the same row and the second is refused.
  val witnessWriteConflict = txn.active.keys().exists(t => txn.active.get(t) == Txn::Activity_Refused)
}
