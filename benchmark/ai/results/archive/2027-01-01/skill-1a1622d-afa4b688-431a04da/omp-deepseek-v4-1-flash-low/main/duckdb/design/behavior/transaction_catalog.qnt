// @title: Transaction Catalog Settlement
// @hazard: After a transaction settles (commits or aborts), its staged catalog DDL remains pending, or a conflicting or aborted transaction applies catalog changes (REQ-1).
// @contracts: duckdb_engine_transaction, duckdb_engine_catalog
module transaction_catalog {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import commit_visibility as Vis from "../.gen/contract"
  import duckdb_engine_transaction as Txn from "../.gen/contract"
  import duckdb_engine_catalog as Cat from "../.gen/contract"

  pure val TXNS = Set("t1", "t2", "t3")
  pure val ENTRIES = Set("e1", "e2", "e3")
  pure val DEP_SETS = Set(Set(), Set("e1"), Set("e2"), Set("e1", "e2"))

  var txn: Txn::Manager
  var cat: Cat::Catalog
  var toCommitCatalog: Set[Txn::TxnId]
  var toRollbackCatalog: Set[Txn::TxnId]
  var committedCatalogs: int
  var rolledBackCatalogs: int
  var dropsStaged: int
  var lastCall: Call

  pure def withoutStaged(m: str -> Cat::EntryId -> Cat::StagedAction, k: str): str -> Cat::EntryId -> Cat::StagedAction =
    m.keys().exclude(Set(k)).mapBy(j => m.get(j))
  def isActive(t: str): bool =
    t.in(txn.txns.keys()) and txn.txns.get(t).status == Txn::TxnStatus_ActiveStatus
  def isCommitted(t: str): bool =
    t.in(txn.txns.keys()) and txn.txns.get(t).status == Txn::TxnStatus_CommittedStatus
  def isAborted(t: str): bool =
    t.in(txn.txns.keys()) and txn.txns.get(t).status == Txn::TxnStatus_AbortedStatus
  def hasCatalogChanges(t: str): bool = cat.staged.keys().contains(t)
  def catalogStagesValid(t: str): bool =
    not(hasCatalogChanges(t)) or Cat::canCommit(t, cat.entries, cat.staged)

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

  pure def catAfter(s: Cat::Catalog, call: Call): Cat::Catalog = match call {
    | duckdb_engine_catalog(op) => match op {
        | stageCreate(a) => {
            ...s,
            staged: s.staged.put(a.t, Cat::changesOf(a.t, s.staged).put(a.e, { kind: Cat::StagedKind_CreateKind, deps: a.deps })),
          }
        | stageDrop(a) => {
            ...s,
            staged: s.staged.put(a.t, Cat::changesOf(a.t, s.staged).put(a.e, { kind: Cat::StagedKind_DropKind, deps: Set() })),
          }
        | commitCatalog(a) => match a.result {
            | CommitCatalog_Result_CatalogAccepted(_) => {
                ...s,
                entries: Cat::nextEntries(s.entries, Cat::changesOf(a.t, s.staged)),
                staged: withoutStaged(s.staged, a.t),
              }
            | CommitCatalog_Result_CatalogConflict(_) => {
                ...s,
                entries: s.entries,
                staged: withoutStaged(s.staged, a.t),
              }
          }
        | rollbackCatalog(a) => { ...s, staged: withoutStaged(s.staged, a.t) }
      }
    | _ => s
  }

  action applyCall(call: Call): bool = all {
    lastCall' = call,
    txn' = txnAfter(txn, call),
    cat' = catAfter(cat, call),
  }

  action wiresUnchanged = all {
    toCommitCatalog' = toCommitCatalog,
    toRollbackCatalog' = toRollbackCatalog,
    committedCatalogs' = committedCatalogs,
    rolledBackCatalogs' = rolledBackCatalogs,
    dropsStaged' = dropsStaged,
  }

  action init = all {
    txn' = Txn::initial,
    cat' = Cat::initial,
    toCommitCatalog' = Set(),
    toRollbackCatalog' = Set(),
    committedCatalogs' = 0,
    rolledBackCatalogs' = 0,
    dropsStaged' = 0,
    lastCall' = NoCall,
  }

  // ---------- session actions ----------

  action beginTxn(t: str): bool = all {
    not(t.in(txn.txns.keys())),
    wiresUnchanged,
    applyCall(duckdb_engine_transaction(Txn::begin({ result: t }))),
  }

  action registerKey(t: str, e: str): bool = all {
    isActive(t),
    wiresUnchanged,
    applyCall(duckdb_engine_transaction(Txn::write({ t: t, k: e }))),
  }

  action createEntry(t: str, e: str, deps: Set[str]): bool = all {
    isActive(t),
    not(e.in(cat.entries.keys())),
    not(deps.contains(e)),
    deps.forall(d => d.in(cat.entries.keys()) or
      Cat::createsOf(Cat::changesOf(t, cat.staged)).keys().contains(d)),
    not(Cat::changesOf(t, cat.staged).keys().contains(e)),
    wiresUnchanged,
    applyCall(duckdb_engine_catalog(Cat::stageCreate({ t: t, e: e, deps: deps }))),
  }

  action dropEntry(t: str, e: str): bool = all {
    isActive(t),
    e.in(cat.entries.keys()),
    not(Cat::changesOf(t, cat.staged).keys().contains(e)),
    toCommitCatalog' = toCommitCatalog,
    toRollbackCatalog' = toRollbackCatalog,
    committedCatalogs' = committedCatalogs,
    rolledBackCatalogs' = rolledBackCatalogs,
    dropsStaged' = dropsStaged + 1,
    applyCall(duckdb_engine_catalog(Cat::stageDrop({ t: t, e: e }))),
  }

  action decideTransaction(t: str): bool = all {
    isActive(t),
    toCommitCatalog.size() == 0,
    toRollbackCatalog.size() == 0,
    catalogStagesValid(t),
    val ok = Txn::canCommit(t, txn.txns)
    val hasChanges = hasCatalogChanges(t)
    all {
      toCommitCatalog' = if (hasChanges and ok) toCommitCatalog.union(Set(t)) else toCommitCatalog,
      toRollbackCatalog' = if (hasChanges and not(ok)) toRollbackCatalog.union(Set(t)) else toRollbackCatalog,
        committedCatalogs' = committedCatalogs,
      rolledBackCatalogs' = rolledBackCatalogs,
      dropsStaged' = dropsStaged,
      applyCall(duckdb_engine_transaction(Txn::commit({
        t: t,
        result: if (ok) Txn::Commit_Result_CommitAccepted(Txn::CommitAccepted_CommitAccepted)
                else Txn::Commit_Result_CommitConflict(Txn::CommitConflict_CommitConflict),
      }))),
    }
  }

  action abortTransaction(t: str): bool = all {
    isActive(t),
    val hasChanges = hasCatalogChanges(t)
    all {
      toCommitCatalog' = toCommitCatalog,
      toRollbackCatalog' = if (hasChanges) toRollbackCatalog.union(Set(t)) else toRollbackCatalog,
        committedCatalogs' = committedCatalogs,
      rolledBackCatalogs' = rolledBackCatalogs,
      dropsStaged' = dropsStaged,
      applyCall(duckdb_engine_transaction(Txn::abort({ t: t }))),
    }
  }

  // ---------- catalog settlement actions ----------

  action commitCatalogTxn(t: str): bool = all {
    t.in(toCommitCatalog),
    hasCatalogChanges(t),
    val ok = Cat::canCommit(t, cat.entries, cat.staged)
    all {
      toCommitCatalog' = toCommitCatalog.exclude(Set(t)),
      toRollbackCatalog' = toRollbackCatalog,
        committedCatalogs' = if (ok) committedCatalogs + 1 else committedCatalogs,
      rolledBackCatalogs' = rolledBackCatalogs,
      dropsStaged' = dropsStaged,
      applyCall(duckdb_engine_catalog(Cat::commitCatalog({
        t: t,
        result: if (ok) Cat::CommitCatalog_Result_CatalogAccepted(Cat::CatalogAccepted_CatalogAccepted)
                else Cat::CommitCatalog_Result_CatalogConflict(Cat::CatalogConflict_CatalogConflict),
      }))),
    }
  }

  action rollbackCatalogTxn(t: str): bool = all {
    t.in(toRollbackCatalog),
    hasCatalogChanges(t),
    all {
      toCommitCatalog' = toCommitCatalog,
      toRollbackCatalog' = toRollbackCatalog.exclude(Set(t)),
        committedCatalogs' = committedCatalogs,
      rolledBackCatalogs' = rolledBackCatalogs + 1,
      dropsStaged' = dropsStaged,
      applyCall(duckdb_engine_catalog(Cat::rollbackCatalog({ t: t }))),
    }
  }

  // ---------- participants ----------

  // @element: duckdb.engine.query
  pure val participant_session = Set("beginTxn", "registerKey", "createEntry", "dropEntry", "decideTransaction", "abortTransaction")
  // @element: duckdb.engine.transaction
  pure val participant_transaction = Set("commitCatalogTxn", "rollbackCatalogTxn")

  action step = {
    nondet t = TXNS.oneOf()
    nondet e = ENTRIES.oneOf()
    nondet deps = DEP_SETS.oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      beginTxn(t),
      registerKey(t, e),
      all { roll == 1, createEntry(t, e, deps) },
      all { roll == 2, dropEntry(t, e) },
      all { roll == 3, decideTransaction(t) },
      all { roll == 4, abortTransaction(t) },
      all { roll == 5, commitCatalogTxn(t) },
      all { roll == 6, rollbackCatalogTxn(t) },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-1: every staged catalog change belongs to an active transaction or a settled transaction awaiting settlement.
  val stagedCatalogTracked =
    cat.staged.keys().forall(t =>
      isActive(t) or toCommitCatalog.contains(t) or toRollbackCatalog.contains(t))
  // REQ-1: only committed transactions apply catalog changes and only aborted transactions roll them back.
  val settlementHandoffConsistent =
    toCommitCatalog.forall(t =>
      t.in(txn.txns.keys()) and isCommitted(t) and hasCatalogChanges(t)) and
    toRollbackCatalog.forall(t =>
      t.in(txn.txns.keys()) and isAborted(t) and hasCatalogChanges(t)) and
    toCommitCatalog.intersect(toRollbackCatalog) == Set()
  val safety = stagedCatalogTracked and settlementHandoffConsistent

  // ---------- reachability witnesses ----------

  val witnessCatalogCommitted = committedCatalogs > 0
  val witnessCatalogRolledBack = rolledBackCatalogs > 0
  pure val maxSteps_witnessCatalogRolledBack = 40
  val witnessPendingSettlement = toCommitCatalog.size() > 0 or toRollbackCatalog.size() > 0
  pure val maxSteps_witnessPendingSettlement = 40
  val witnessDropStaged = dropsStaged > 0
  pure val maxSteps_witnessDropStaged = 40
  // REQ-1: a staged create action is recorded as a creation entry with its dependency set.
  val witnessStagedCreate =
    cat.staged.keys().exists(t =>
      cat.staged.get(t).keys().exists(e =>
        cat.staged.get(t).get(e).kind == Cat::StagedKind_CreateKind))
  pure val maxSteps_witnessStagedCreate = 20
}
