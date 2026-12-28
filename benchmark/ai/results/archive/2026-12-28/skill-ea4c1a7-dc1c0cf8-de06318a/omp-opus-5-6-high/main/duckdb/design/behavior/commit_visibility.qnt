// @title: Commit Visibility & Durability
// @hazard: What clients saw or were told about a commit contradicts what a restart recovers: a commit that was read or acknowledged is gone (REQ-3, REQ-4), or one reported as not committed comes back (REQ-7).
// @contracts: duckdb_engine_transactions, duckdb_writeAheadLog
module commit_visibility {
  import contract.* from "../.gen/contract"
  import duckdb_databaseFile as File from "../.gen/contract"
  import duckdb_engine_transactions as Txn from "../.gen/contract"
  import duckdb_writeAheadLog as Wal from "../.gen/contract"

  pure val TXNS = Set("t1", "t2", "t3")
  pure val COMMITS = Set("c1", "c2", "c3", "c4")

  var txns: Txn::Transactions
  var log: Wal::Log
  // What clients know; it outlives the engine.
  var observed: Set[File::CommitId]
  var acknowledged: Set[File::CommitId]
  var refused: Set[File::CommitId]
  var doubtful: Set[File::CommitId]
  var epoch: int
  // Engine-local handoff sets (lost when the process dies). An engine run is identified by its epoch.
  var serving: Set[int]
  var toEnter: Set[(Txn::TxnId, File::CommitId)]
  var toAnswer: Set[File::CommitId]
  var toOpen: Set[int]
  var toRestore: Set[int]
  var lastCall: Call

  pure def firstOf(cs: List[File::CommitId], n: int): Set[File::CommitId] =
    cs.indices().filter(i => i < n).map(i => cs[i])

  def durable: Set[File::CommitId] = Wal::commitsIn(log.main).exclude(log.unsynced)
  def openTxns: Set[Txn::TxnId] = txns.snapshots.keys()
  // Only keeps commit identities fresh; no engine decision depends on what clients know.
  def usedCommits: Set[File::CommitId] =
    Wal::commitsIn(log.main).union(refused).union(doubtful).union(acknowledged).union(toAnswer)

  // ---------- contract state transition ----------

  pure def txnsAfter(s: Txn::Transactions, call: Call): Txn::Transactions = match call {
    | duckdb_engine_transactions(op) => match op {
        | begin(a) => { ...s, snapshots: s.snapshots.put(a.t, a.result) }
        | enter(a) => { ...s, order: s.order.append(a.c),
            snapshots: s.snapshots.keys().exclude(Set(a.t)).mapBy(t => s.snapshots.get(t)) }
        | confirm(a) => { ...s, confirmed: a.n }
        | finish(a) => { ...s, snapshots: s.snapshots.keys().exclude(Set(a.t)).mapBy(t => s.snapshots.get(t)) }
        | reopen(a) => { order: a.recovered, confirmed: a.recovered.length(), snapshots: Map() }
      }
    | _ => s
  }

  // cut: how many recorded commits a crash took from the end of the log.
  pure def logAfter(s: Wal::Log, call: Call, cut: int): Wal::Log = match call {
    | duckdb_writeAheadLog(op) => match op {
        | record(a) => { ...s, main: s.main.append(a.e), unsynced: s.unsynced.union(Set(a.e.commit)) }
        | sync(a) => match a.result {
            | SyncResult_Durable => { ...s, unsynced: Set() }
            | SyncResult_Failed => { ...s, syncFailed: true }
          }
        | reopen => { ...s, main: s.main.slice(0, s.main.length() - cut), unsynced: Set(), syncFailed: false }
        | _ => s
      }
    | _ => s
  }

  action commitCut(call: Call, cut: int): bool = all {
    lastCall' = call,
    txns' = txnsAfter(txns, call),
    log' = logAfter(log, call, cut),
  }

  action commit(call: Call): bool = commitCut(call, 0)

  action clientsUnchanged = all {
    observed' = observed, acknowledged' = acknowledged, refused' = refused, doubtful' = doubtful,
  }

  action engineUnchanged = all {
    epoch' = epoch, serving' = serving, toOpen' = toOpen, toRestore' = toRestore,
  }

  action init = all {
    txns' = Txn::initial,
    log' = Wal::initial,
    observed' = Set(), acknowledged' = Set(), refused' = Set(), doubtful' = Set(),
    epoch' = 0,
    serving' = Set(0), toEnter' = Set(), toAnswer' = Set(), toOpen' = Set(), toRestore' = Set(),
    lastCall' = NoCall,
  }

  // ---------- transactions ----------

  action beginTxn(t: Txn::TxnId): bool = all {
    serving != Set(),
    not(t.in(openTxns)),
    toEnter' = toEnter, toAnswer' = toAnswer,
    clientsUnchanged, engineUnchanged,
    commit(duckdb_engine_transactions(Txn::begin({ t: t, result: txns.confirmed }))),
  }

  // REQ-4: a client acts on whatever its snapshot shows.
  action readRows(t: Txn::TxnId): bool = all {
    serving != Set(),
    t.in(openTxns),
    observed' = observed.union(firstOf(txns.order, txns.snapshots.get(t))),
    acknowledged' = acknowledged, refused' = refused, doubtful' = doubtful,
    toEnter' = toEnter, toAnswer' = toAnswer,
    engineUnchanged,
    commit(NoCall),
  }

  // Commits are recorded one at a time, so the log keeps the order in which they take effect.
  action recordCommit(t: Txn::TxnId, c: File::CommitId): bool = all {
    serving != Set(),
    t.in(openTxns),
    toEnter == Set(),
    not(c.in(usedCommits)),
    toEnter' = Set((t, c)),
    toAnswer' = toAnswer,
    clientsUnchanged, engineUnchanged,
    commit(duckdb_writeAheadLog(Wal::record({ e: { commit: c, space: Set() } }))),
  }

  action enterOrder(t: Txn::TxnId, c: File::CommitId): bool = all {
    (t, c).in(toEnter),
    toEnter' = Set(),
    toAnswer' = toAnswer.union(Set(c)),
    clientsUnchanged, engineUnchanged,
    commit(duckdb_engine_transactions(Txn::enter({ t: t, c: c }))),
  }

  // The transaction fails before anything is recorded, for example on a conflict.
  action refuseCommit(t: Txn::TxnId, c: File::CommitId): bool = all {
    serving != Set(),
    t.in(openTxns),
    not(toEnter.exists(p => p._1 == t)),
    not(c.in(usedCommits)),
    refused' = refused.union(Set(c)),
    observed' = observed, acknowledged' = acknowledged, doubtful' = doubtful,
    toEnter' = toEnter, toAnswer' = toAnswer,
    engineUnchanged,
    commit(duckdb_engine_transactions(Txn::finish({ t: t }))),
  }

  // ---------- durability ----------

  // One sync covers every commit recorded so far.
  action syncDurable = all {
    serving != Set(),
    log.unsynced != Set(),
    toEnter' = toEnter, toAnswer' = toAnswer,
    clientsUnchanged, engineUnchanged,
    commit(duckdb_writeAheadLog(Wal::sync({ result: Wal::SyncResult_Durable }))),
  }

  // REQ-6: after a failed sync the engine serves nobody until it is restarted.
  action syncFails = all {
    serving != Set(),
    log.unsynced != Set(),
    serving' = Set(), epoch' = epoch, toOpen' = toOpen, toRestore' = toRestore,
    toEnter' = Set(), toAnswer' = toAnswer.union(toEnter.map(p => p._2)),
    clientsUnchanged,
    commit(duckdb_writeAheadLog(Wal::sync({ result: Wal::SyncResult_Failed }))),
  }

  // REQ-4: a commit becomes visible to new transactions only when it and all commits before it are durable.
  action confirmDurable(n: int): bool = all {
    serving != Set(),
    n > txns.confirmed,
    n <= txns.order.length(),
    firstOf(txns.order, n).subseteq(durable),
    toEnter' = toEnter, toAnswer' = toAnswer,
    clientsUnchanged, engineUnchanged,
    commit(duckdb_engine_transactions(Txn::confirm({ n: n }))),
  }

  // REQ-3: success is reported only for a confirmed commit.
  action acknowledge(c: File::CommitId): bool = all {
    c.in(toAnswer),
    c.in(firstOf(txns.order, txns.confirmed)),
    toAnswer' = toAnswer.exclude(Set(c)),
    acknowledged' = acknowledged.union(Set(c)),
    observed' = observed, refused' = refused, doubtful' = doubtful,
    toEnter' = toEnter,
    engineUnchanged,
    commit(NoCall),
  }

  // REQ-7: commits caught by a failed sync are reported as in doubt, never as refused.
  action reportDoubt(c: File::CommitId): bool = all {
    c.in(toAnswer),
    log.syncFailed,
    not(c.in(firstOf(txns.order, txns.confirmed))),
    toAnswer' = toAnswer.exclude(Set(c)),
    doubtful' = doubtful.union(Set(c)),
    observed' = observed, acknowledged' = acknowledged, refused' = refused,
    toEnter' = toEnter,
    engineUnchanged,
    commit(NoCall),
  }

  // ---------- crash and restart ----------

  action crash = all {
    epoch' = epoch + 1,
    serving' = Set(), toRestore' = Set(),
    toOpen' = Set(epoch + 1),
    toEnter' = Set(), toAnswer' = Set(),
    clientsUnchanged,
    commit(NoCall),
  }

  action openLog(era: int, cut: int): bool = all {
    era.in(toOpen),
    cut <= log.main.length(),
    Wal::commitsIn(log.main.slice(log.main.length() - cut, log.main.length())).subseteq(log.unsynced),
    toOpen' = Set(), toRestore' = Set(era), epoch' = epoch, serving' = serving,
    toEnter' = toEnter, toAnswer' = toAnswer,
    clientsUnchanged,
    commitCut(duckdb_writeAheadLog(Wal::reopen), cut),
  }

  action restoreOrder(era: int): bool = all {
    era.in(toRestore),
    toRestore' = Set(), serving' = Set(era), epoch' = epoch, toOpen' = toOpen,
    toEnter' = toEnter, toAnswer' = toAnswer,
    clientsUnchanged,
    commit(duckdb_engine_transactions(Txn::reopen({
      recovered: log.main.foldl(List(), (cs, e) => cs.append(e.commit)) }))),
  }

  // ---------- participants ----------

  pure val participant_client = Set("beginTxn", "readRows")
  pure val participant_engine = Set("recordCommit", "enterOrder", "refuseCommit", "syncDurable", "syncFails",
    "confirmDurable", "acknowledge", "reportDoubt", "openLog", "restoreOrder")
  val epoch_engine = epoch
  pure val participant_crashEnv = Set("crash")

  action step = {
    nondet t = TXNS.oneOf()
    nondet c = COMMITS.oneOf()
    nondet p = toEnter.union(Set(("", ""))).oneOf()
    nondet n = 1.to(4).oneOf()
    nondet cut = 0.to(2).oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      beginTxn(t), readRows(t),
      recordCommit(t, c), enterOrder(p._1, p._2),
      all { roll == 1, refuseCommit(t, c) },
      all { roll <= 4, syncDurable },
      all { roll == 5, syncFails },
      confirmDurable(n), acknowledge(c), reportDoubt(c),
      openLog(epoch, cut), restoreOrder(epoch),
      all { roll == 6, epoch < 3, crash },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-4: whatever a client has read survives a crash at this moment.
  val observedSurvives = observed.subseteq(durable)
  // REQ-3, REQ-7: so does whatever a client was told is done, even after a later sync failed.
  val acknowledgedSurvives = acknowledged.subseteq(durable)
  // REQ-7: whatever a client was told did not happen cannot come back.
  val refusedNeverReturns = refused.intersect(Wal::commitsIn(log.main)) == Set()
  // REQ-3, REQ-4: while the engine serves, also after a restart, new transactions see everything clients know about.
  val knownStaysVisible = serving != Set() implies
    observed.union(acknowledged).subseteq(firstOf(txns.order, txns.confirmed))
  val safety = observedSurvives and acknowledgedSurvives and refusedNeverReturns and knownStaysVisible

  // ---------- reachability witnesses ----------

  // The engine has just come back, so everything clients know dates from before the restart.
  def justRestarted: bool = lastCall == duckdb_engine_transactions(Txn::reopen({ recovered: txns.order }))

  // REQ-4: a transaction has just started; it sees an earlier commit but not one that still waits for its sync.
  val witnessSnapshotExcludesPending = txns.confirmed >= 1 and
    TXNS.exists(t => lastCall == duckdb_engine_transactions(Txn::begin({ t: t, result: txns.confirmed }))) and
    txns.order.indices().exists(i => i >= txns.confirmed and txns.order[i].in(log.unsynced))
  pure val maxSteps_witnessSnapshotExcludesPending = 50
  // REQ-6: two overlapping commits are caught by one failed sync.
  val witnessSharedSyncFails = log.syncFailed and log.unsynced.size() >= 2
  pure val maxSteps_witnessSharedSyncFails = 50
  // REQ-7: right after a restart, a commit reported as in doubt is back beside another one that a client had read before.
  val witnessDoubtfulReturns = justRestarted and
    doubtful.intersect(Wal::commitsIn(log.main)) != Set() and observed.exclude(doubtful) != Set()
  pure val maxSteps_witnessDoubtfulReturns = 80
  // REQ-3, REQ-7: right after a restart, a commit reported as in doubt is gone while an acknowledged one is still there.
  val witnessDoubtfulLost = justRestarted and
    not(doubtful.subseteq(Wal::commitsIn(log.main))) and acknowledged != Set()
  pure val maxSteps_witnessDoubtfulLost = 80
  // REQ-7: a refused commit stays away after a restart that recovers others.
  val witnessRefusedStaysAway = justRestarted and refused != Set() and log.main != List()
  pure val maxSteps_witnessRefusedStaysAway = 60
}
