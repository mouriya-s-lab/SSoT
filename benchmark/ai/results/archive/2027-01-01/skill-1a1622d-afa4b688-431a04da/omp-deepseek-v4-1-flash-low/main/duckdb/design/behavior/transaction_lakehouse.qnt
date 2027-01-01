// @title: Transaction Lakehouse Snapshot Publication
// @hazard: A lakehouse snapshot is published for a transaction that did not commit, or an aborted transaction's staged files are published; a committed transaction's lakehouse commit left unhandled, or expiry cleanup removes a file still referenced by a live snapshot (REQ-1, REQ-3).
// @contracts: duckdb_engine_transaction, duckdb_engine_lakehouse
module transaction_lakehouse {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import commit_visibility as Vis from "../.gen/contract"
  import duckdb_engine_transaction as Txn from "../.gen/contract"
  import duckdb_engine_lakehouse as Lk from "../.gen/contract"

  pure val TXNS = Set("t1", "t2", "t3")
  pure val ROWS = Set("r1", "r2")
  pure val COMMITS = Set("c1", "c2")
  pure val SNAPS = Set("s1", "s2", "s3")
  pure val FILES = Set("f1", "f2", "f3")

  var txn: Txn::Manager
  var lake: Lk::Lakehouse
  var bindings: Set[(Txn::TxnId, Lk::CommitId, Lk::SnapshotId)]
  var toPublish: Set[(Lk::CommitId, Lk::SnapshotId)]
  var toAbandon: Set[Lk::CommitId]
  var lastCall: Call

  pure def withoutCommit(m: Lk::CommitId -> Set[Lk::FileId], k: Lk::CommitId): Lk::CommitId -> Set[Lk::FileId] =
    m.keys().exclude(Set(k)).mapBy(j => m.get(j))
  pure def withoutSnapshot(m: Lk::SnapshotId -> Lk::SnapshotRecord, k: Lk::SnapshotId): Lk::SnapshotId -> Lk::SnapshotRecord =
    m.keys().exclude(Set(k)).mapBy(j => m.get(j))

  def isActive(t: str): bool =
    t.in(txn.txns.keys()) and txn.txns.get(t).status == Txn::TxnStatus_ActiveStatus
  def isCommitted(t: str): bool =
    t.in(txn.txns.keys()) and txn.txns.get(t).status == Txn::TxnStatus_CommittedStatus
  def isAborted(t: str): bool =
    t.in(txn.txns.keys()) and txn.txns.get(t).status == Txn::TxnStatus_AbortedStatus
  def boundFor(t: str): Set[(Txn::TxnId, Lk::CommitId, Lk::SnapshotId)] =
    bindings.filter(b => b._1 == t)
  def unreferenced(f: Lk::FileId): bool =
    lake.snapshots.keys().forall(s => not(lake.snapshots.get(s).files.contains(f))) and
    lake.staged.keys().forall(c => not(lake.staged.get(c).contains(f)))

  // ---------- contract state transitions ----------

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

  pure def lakeAfter(s: Lk::Lakehouse, call: Call): Lk::Lakehouse = match call {
    | duckdb_engine_lakehouse(op) => match op {
        | writeStaged(a) => {
            ...s,
            present: s.present.union(Set(a.f)),
            staged: s.staged.put(a.c,
              if (s.staged.keys().contains(a.c)) s.staged.get(a.c).union(Set(a.f)) else Set(a.f)),
          }
        | publish(a) => match a.result {
            | Publish_Result_PublishAccepted(_) => {
                ...s,
                snapshots: s.snapshots.put(a.s, { commitId: a.c, files: s.staged.get(a.c) }),
                staged: withoutCommit(s.staged, a.c),
              }
            | Publish_Result_PublishRejected(_) => s
          }
        | abandonStaged(a) => { ...s, staged: withoutCommit(s.staged, a.c) }
        | retireSnapshot(a) => { ...s, snapshots: withoutSnapshot(s.snapshots, a.s) }
        | removeFile(a) => { ...s, present: s.present.exclude(Set(a.f)) }
      }
    | _ => s
  }

  action applyCall(call: Call): bool = all {
    lastCall' = call,
    txn' = txnAfter(txn, call),
    lake' = lakeAfter(lake, call),
  }

  action wiresUnchanged = all {
    bindings' = bindings,
    toPublish' = toPublish,
    toAbandon' = toAbandon,
  }

  action init = all {
    txn' = Txn::initial,
    lake' = Lk::initial,
    bindings' = Set(),
    toPublish' = Set(),
    toAbandon' = Set(),
    lastCall' = NoCall,
  }

  // ---------- transaction and client actions ----------

  action beginTxn(t: str): bool = all {
    not(t.in(txn.txns.keys())),
    wiresUnchanged,
    applyCall(duckdb_engine_transaction(Txn::begin({ result: t }))),
  }

  action registerKey(t: str, k: str): bool = all {
    isActive(t),
    wiresUnchanged,
    applyCall(duckdb_engine_transaction(Txn::write({ t: t, k: k }))),
  }

  action writeFile(t: str, c: str, f: str, s: str): bool = all {
    isActive(t),
    not(f.in(lake.present)),
    lake.snapshots.keys().forall(sm => lake.snapshots.get(sm).commitId != c),
    bindings.forall(b => b._1 != t and b._2 != c and b._3 != s),
    bindings' = bindings.union(Set((t, c, s))),
    toPublish' = toPublish,
    toAbandon' = toAbandon,
    applyCall(duckdb_engine_lakehouse(Lk::writeStaged({ c: c, f: f }))),
  }

  action decideTransaction(t: str): bool = all {
    isActive(t),
    val ok = Txn::canCommit(t, txn.txns)
    val bs = boundFor(t)
    all {
      toPublish' = if (ok) toPublish.union(bs.map(b => (b._2, b._3))) else toPublish,
      toAbandon' = if (not(ok)) toAbandon.union(bs.map(b => b._2)) else toAbandon,
      bindings' = bindings,
      applyCall(duckdb_engine_transaction(Txn::commit({
        t: t,
        result: if (ok) Txn::Commit_Result_CommitAccepted(Txn::CommitAccepted_CommitAccepted)
                else Txn::Commit_Result_CommitConflict(Txn::CommitConflict_CommitConflict),
      }))),
    }
  }

  action abortTransaction(t: str): bool = all {
    isActive(t),
    val bs = boundFor(t)
    all {
      toPublish' = toPublish,
      toAbandon' = toAbandon.union(bs.map(b => b._2)),
      bindings' = bindings,
      applyCall(duckdb_engine_transaction(Txn::abort({ t: t }))),
    }
  }

  // ---------- lakehouse extension actions ----------

  action publishSnapshot(c: str, s: str): bool = all {
    (c, s).in(toPublish),
    not(s.in(lake.snapshots.keys())),
    val ok = Lk::canPublish(c, lake.staged, lake.snapshots)
    all {
      toPublish' = toPublish.exclude(Set((c, s))),
      toAbandon' = toAbandon,
      bindings' = bindings,
      applyCall(duckdb_engine_lakehouse(Lk::publish({
        c: c,
        s: s,
        result: if (ok) Lk::Publish_Result_PublishAccepted(Lk::PublishAccepted_PublishAccepted)
                else Lk::Publish_Result_PublishRejected(Lk::PublishRejected_PublishRejected),
      }))),
    }
  }

  action abandonStagedCommit(c: str): bool = all {
    c.in(toAbandon),
    c.in(lake.staged.keys()),
    all {
      toPublish' = toPublish,
      toAbandon' = toAbandon.exclude(Set(c)),
      bindings' = bindings,
      applyCall(duckdb_engine_lakehouse(Lk::abandonStaged({ c: c }))),
    }
  }

  action performRetirement(s: str): bool = all {
    s.in(lake.snapshots.keys()),
    all {
      toPublish' = toPublish,
      toAbandon' = toAbandon,
      bindings' = bindings,
      applyCall(duckdb_engine_lakehouse(Lk::retireSnapshot({ s: s }))),
    }
  }

  action cleanupFile(f: str): bool = all {
    f.in(lake.present),
    unreferenced(f),
    all {
      toPublish' = toPublish,
      toAbandon' = toAbandon,
      bindings' = bindings,
      applyCall(duckdb_engine_lakehouse(Lk::removeFile({ f: f }))),
    }
  }

  // ---------- participants ----------

  // @element: duckdb.engine.query
  pure val participant_session = Set("beginTxn", "registerKey", "writeFile", "decideTransaction", "abortTransaction")
  // @element: duckdb.engine.lakehouse
  pure val participant_lakehouse = Set("publishSnapshot", "abandonStagedCommit", "performRetirement", "cleanupFile")

  action step = {
    nondet t = TXNS.oneOf()
    nondet k = ROWS.oneOf()
    nondet c = COMMITS.oneOf()
    nondet s = SNAPS.oneOf()
    nondet f = FILES.oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      beginTxn(t),
      registerKey(t, k),
      all { roll == 1, writeFile(t, c, f, s) },
      all { roll == 2, decideTransaction(t) },
      all { roll == 3, abortTransaction(t) },
      all { roll == 4, publishSnapshot(c, s) },
      all { roll == 5, abandonStagedCommit(c) },
      all { roll == 6, performRetirement(s) },
      cleanupFile(f),
    }
  }

  // ---------- safety on observable state ----------

  // REQ-3: every published lakehouse snapshot belongs to a committed transaction.
  val publishedOnlyCommitted =
    lake.snapshots.keys().forall(s =>
      bindings.exists(b => b._3 == s and isCommitted(b._1)))
  // REQ-1: every file referenced by a live snapshot or staged commit remains physically present.
  val referencedFilesPresent =
    lake.snapshots.keys().forall(s => lake.snapshots.get(s).files.forall(f => f.in(lake.present))) and
    lake.staged.keys().forall(c => lake.staged.get(c).forall(f => f.in(lake.present)))
  // REQ-1, REQ-3: every staged lakehouse commit is bound to an active transaction or a settlement handoff.
  val stagedTracked =
    lake.staged.keys().forall(c =>
      bindings.exists(b => b._2 == c and
        (isActive(b._1) or toPublish.contains((c, b._3)) or toAbandon.contains(c))))
  // REQ-3: every pending lakehouse handoff is backed by a settled transaction with the matching binding.
  val handoffBacked =
    toPublish.forall(p =>
      bindings.exists(b => b._2 == p._1 and b._3 == p._2 and isCommitted(b._1))) and
    toAbandon.forall(c =>
      bindings.exists(b => b._2 == c and isAborted(b._1)))
  val safety = publishedOnlyCommitted and referencedFilesPresent and stagedTracked and handoffBacked

  // ---------- reachability witnesses ----------

  val witnessPublishedSnapshot = lake.snapshots.keys().size() > 0
  pure val maxSteps_witnessPublishedSnapshot = 30
  val witnessAbandonedStaged =
    lake.present.size() > 0 and lake.staged.keys().size() == 0 and lake.snapshots.keys().size() == 0
  pure val maxSteps_witnessAbandonedStaged = 40
}
