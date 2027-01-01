// @title: Commit Atomicity and Recovery
// @hazard: A conflicting transaction commits twice, or an uncommitted/aborted batch becomes durable across transaction commit, checkpoint, or crash recovery (REQ-1).
// @contracts: duckdb_engine_transaction, duckdb_engine_storage
module commit_atomicity {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import commit_visibility as Vis from "../.gen/contract"
  import duckdb_engine_transaction as Txn from "../.gen/contract"
  import duckdb_engine_storage as St from "../.gen/contract"

  pure val TXNS = Set("t1", "t2", "t3")
  pure val ROWS = Set("r1", "r2")

  var txn: Txn::Manager
  var stor: St::Store
  var epoch: int
  var toPersist: Set[Txn::TxnId]
  var toDiscard: Set[Txn::TxnId]
  var conflicted: Set[Txn::TxnId]
  var recoveries: int
  var lastCall: Call

  pure def withoutBatch(m: Vis::Stamp -> St::Batch, k: Vis::Stamp): Vis::Stamp -> St::Batch =
    m.keys().exclude(Set(k)).mapBy(j => m.get(j))

  def activeStamp(t: Txn::TxnId): int = txn.txns.get(t).stamp
  def isActive(t: Txn::TxnId): bool =
    t.in(txn.txns.keys()) and txn.txns.get(t).status == Txn::TxnStatus_ActiveStatus
  def isCommitted(t: Txn::TxnId): bool =
    t.in(txn.txns.keys()) and txn.txns.get(t).status == Txn::TxnStatus_CommittedStatus
  def hasStaged(t: Txn::TxnId): bool =
    t.in(txn.txns.keys()) and activeStamp(t).in(stor.batches.keys()) and
    stor.batches.get(activeStamp(t)).phase == St::BatchPhase_StagedPhase

  // ---------- contract state transition ----------

  pure def txnAfter(s: Txn::Manager, call: Call): Txn::Manager = match call {
    | duckdb_engine_transaction(op) => match op {
        | begin(a) => {
            ...s,
            txns: s.txns.put(a.result, {
              stamp: s.nextStamp,
              snapshot: Vis::makeSnapshot(s.nextStamp,
                s.txns.keys().filter(x => s.txns.get(x).status == Txn::TxnStatus_ActiveStatus)
                  .map(x => s.txns.get(x).stamp)),
              rows: Set(),
              status: Txn::TxnStatus_ActiveStatus,
            }),
            nextStamp: s.nextStamp + 1,
          }
        | write(a) => {
            ...s,
            txns: s.txns.put(a.t, { ...s.txns.get(a.t), rows: s.txns.get(a.t).rows.union(Set(a.k)) })
          }
        | commit(a) => match a.result {
            | Commit_Result_CommitAccepted(_) => {
                ...s,
                txns: s.txns.put(a.t, { ...s.txns.get(a.t), status: Txn::TxnStatus_CommittedStatus })
              }
            | Commit_Result_CommitConflict(_) => {
                ...s,
                txns: s.txns.put(a.t, {
                  ...s.txns.get(a.t),
                  rows: Set(),
                  status: Txn::TxnStatus_AbortedStatus,
                })
              }
          }
        | abort(a) => {
            ...s,
            txns: s.txns.put(a.t, {
              ...s.txns.get(a.t),
              rows: Set(),
              status: Txn::TxnStatus_AbortedStatus,
            })
          }
      }
    | _ => s
  }

  pure def storeAfter(s: St::Store, call: Call): St::Store = match call {
    | duckdb_engine_storage(op) => match op {
        | stageWrite(a) => {
            ...s,
            batches: s.batches.put(a.stamp, { rows: a.rows, phase: St::BatchPhase_StagedPhase })
          }
        | commitStamp(a) => {
            ...s,
            batches: s.batches.put(a.stamp, { ...s.batches.get(a.stamp), phase: St::BatchPhase_DurablePhase })
          }
        | discardStamp(a) => { ...s, batches: withoutBatch(s.batches, a.stamp) }
        | checkpoint => s
        | recover => {
            ...s,
            batches: s.batches.keys()
              .filter(st => s.batches.get(st).phase != St::BatchPhase_StagedPhase)
              .mapBy(st => s.batches.get(st))
          }
      }
    | _ => s
  }

  action applyCall(call: Call): bool = all {
    lastCall' = call,
    txn' = txnAfter(txn, call),
    stor' = storeAfter(stor, call),
  }

  action wiresUnchanged = all {
    toPersist' = toPersist,
    toDiscard' = toDiscard,
    conflicted' = conflicted,
  }

  action init = all {
    txn' = Txn::initial,
    stor' = St::initial,
    epoch' = 0,
    toPersist' = Set(),
    toDiscard' = Set(),
    conflicted' = Set(),
    recoveries' = 0,
    lastCall' = NoCall,
  }

  // ---------- session actions ----------

  action beginTxn(t: Txn::TxnId): bool = all {
    not(t.in(txn.txns.keys())),
    epoch' = epoch,
    recoveries' = recoveries,
    wiresUnchanged,
    applyCall(duckdb_engine_transaction(Txn::begin({ result: t }))),
  }

  action writeKey(t: Txn::TxnId, k: str): bool = all {
    isActive(t),
    epoch' = epoch,
    recoveries' = recoveries,
    wiresUnchanged,
    applyCall(duckdb_engine_transaction(Txn::write({ t: t, k: k }))),
  }

  action stageBatch(t: Txn::TxnId, k: str): bool = all {
    isActive(t),
    not(activeStamp(t).in(stor.batches.keys())),
    epoch' = epoch,
    recoveries' = recoveries,
    wiresUnchanged,
    applyCall(duckdb_engine_storage(St::stageWrite({ stamp: activeStamp(t), rows: Map(k -> "v") }))),
  }

  action commitTxn(t: Txn::TxnId): bool = all {
    isActive(t),
    val ok = Txn::canCommit(t, txn.txns)
    val staged = hasStaged(t)
    all {
      epoch' = epoch,
      recoveries' = recoveries,
      toPersist' = if (ok and staged) toPersist.union(Set(t)) else toPersist,
      toDiscard' = if (not(ok) and staged) toDiscard.union(Set(t)) else toDiscard,
      conflicted' = if (ok) conflicted else conflicted.union(Set(t)),
      applyCall(duckdb_engine_transaction(Txn::commit({
        t: t,
        result: if (ok) Txn::Commit_Result_CommitAccepted(Txn::CommitAccepted_CommitAccepted)
                else Txn::Commit_Result_CommitConflict(Txn::CommitConflict_CommitConflict),
      }))),
    }
  }

  action abortTxn(t: Txn::TxnId): bool = all {
    isActive(t),
    epoch' = epoch,
    recoveries' = recoveries,
    toPersist' = toPersist,
    toDiscard' = toDiscard,
    conflicted' = conflicted,
    applyCall(duckdb_engine_transaction(Txn::abort({ t: t }))),
  }

  action persistBatch(t: Txn::TxnId): bool = all {
    t.in(toPersist),
    hasStaged(t),
    epoch' = epoch,
    recoveries' = recoveries,
    toPersist' = toPersist.exclude(Set(t)),
    toDiscard' = toDiscard,
    conflicted' = conflicted,
    applyCall(duckdb_engine_storage(St::commitStamp({ stamp: activeStamp(t) }))),
  }

  action discardBatch(t: Txn::TxnId): bool = all {
    t.in(toDiscard),
    hasStaged(t),
    epoch' = epoch,
    recoveries' = recoveries,
    toPersist' = toPersist,
    toDiscard' = toDiscard.exclude(Set(t)),
    conflicted' = conflicted,
    applyCall(duckdb_engine_storage(St::discardStamp({ stamp: activeStamp(t) }))),
  }

  // ---------- storage and crash actions ----------

  action runCheckpoint: bool = all {
    epoch' = epoch,
    recoveries' = recoveries,
    wiresUnchanged,
    applyCall(duckdb_engine_storage(St::checkpoint)),
  }

  action crash: bool = all {
    epoch' = epoch + 1,
    recoveries' = recoveries,
    toPersist' = Set(),
    toDiscard' = Set(),
    conflicted' = Set(),
    lastCall' = NoCall,
    txn' = txn,
    stor' = stor,
  }

  action restart: bool = all {
    epoch > 0,
    epoch' = epoch,
    recoveries' = recoveries + 1,
    wiresUnchanged,
    applyCall(duckdb_engine_storage(St::recover)),
  }

  // ---------- participants ----------

  // @element: duckdb.engine.query
  pure val participant_session = Set("beginTxn", "writeKey", "stageBatch", "commitTxn", "abortTxn", "persistBatch", "discardBatch")
  val epoch_session = epoch
  // @element: duckdb.engine.storage
  pure val participant_storage = Set("runCheckpoint", "restart")
  // @environment
  pure val participant_crashEnv = Set("crash")

  action step = {
    nondet t = TXNS.oneOf()
    nondet k = ROWS.oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      beginTxn(t),
      writeKey(t, k),
      stageBatch(t, k),
      commitTxn(t),
      abortTxn(t),
      persistBatch(t),
      discardBatch(t),
      all { roll == 1, runCheckpoint },
      all { roll == 2, crash },
      all { roll == 3, restart },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-1: every durable batch belongs to a committed transaction.
  val durableOnlyCommitted = St::durableStamps(stor.batches).forall(st =>
    txn.txns.keys().exists(t =>
      txn.txns.get(t).stamp == st and txn.txns.get(t).status == Txn::TxnStatus_CommittedStatus))
  // REQ-1: two committed transactions with overlapping write sets are ordered by snapshot visibility.
  val conflictFreeCommits =
    txn.txns.keys().filter(t1 => isCommitted(t1)).forall(t1 =>
      txn.txns.keys().filter(t2 => isCommitted(t2) and t2 != t1).forall(t2 =>
        txn.txns.get(t1).rows.intersect(txn.txns.get(t2).rows) == Set() or
        Vis::visible(txn.txns.get(t1).stamp, txn.txns.get(t2).snapshot) or
        Vis::visible(txn.txns.get(t2).stamp, txn.txns.get(t1).snapshot)))
  // REQ-1: every captured transaction snapshot boundary stays within the issued stamp range.
  val snapshotBoundariesBounded =
    txn.txns.keys().forall(t => txn.txns.get(t).snapshot.boundary <= txn.nextStamp)
  val safety = durableOnlyCommitted and conflictFreeCommits and snapshotBoundariesBounded

  // ---------- reachability witnesses ----------

  val witnessCommittedDurable =
    txn.txns.keys().exists(t => isCommitted(t) and St::durableStamps(stor.batches).contains(txn.txns.get(t).stamp))
  val witnessConflictRejected = conflicted.size() > 0
  pure val maxSteps_witnessConflictRejected = 30
  val witnessRecoveredDurable =
    recoveries > 0 and stor.batches.keys().exists(st => stor.batches.get(st).phase != St::BatchPhase_StagedPhase)
  pure val maxSteps_witnessRecoveredDurable = 40
}
