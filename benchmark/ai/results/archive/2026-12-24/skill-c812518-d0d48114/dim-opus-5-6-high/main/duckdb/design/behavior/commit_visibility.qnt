// @title: Commit Visibility & Durability
// @hazard: A snapshot includes a commit that a crash then loses (REQ-4), or a commit reported as failed takes effect after reopening (REQ-10).
// @contracts: duckdb_engine_transactions, duckdb_wal
module commit_visibility {
  import contract.* from "../.gen/contract"
  import version_visibility as Visibility from "../.gen/contract"
  import duckdb_engine_transactions as Txn from "../.gen/contract"
  import duckdb_wal as Wal from "../.gen/contract"

  pure val WRITERS = Set("w1", "w2", "w3", "w4")
  pure val POSITIONS = Set(1, 2, 3, 4)
  pure val MAX_CRASHES = 2

  // What a client was told about its commit.
  type Answer = Succeeded | Failed | Unknown

  var ledger: Txn::Ledger
  var log: Wal::Log
  var answers: int -> Answer
  var used: Set[str]
  // Causal tokens of the running engine process, cleared by a crash.
  var toWrite: Set[int]
  var toForce: Set[int]
  var toConfirm: Set[int]
  var toUndo: Set[int]
  var toWithdraw: Set[int]
  var toStop: Set[int]
  var reopening: Set[int]
  var epoch: int
  var lastCall: Call

  pure def elems(xs: List[int]): Set[int] = xs.indices().map(i => xs[i])
  pure def dropKey(m: str -> int, k: str): str -> int = m.keys().exclude(Set(k)).mapBy(j => m.get(j))
  pure def maxOf(a: int, b: int): int = if (a > b) a else b

  // ---------- contract state transition ----------

  pure def ledgerAfter(s: Txn::Ledger, call: Call): Txn::Ledger = match call {
    | duckdb_engine_transactions(op) => match op {
        | begin(a) => { ...s, running: s.running.put(a.w, s.durableBefore) }
        | admit(a) => match a.result {
            | Admit_Result_CommitPos(p) => { ...s, running: dropKey(s.running, a.w),
                history: s.history.put(p, { start: s.running.get(a.w), reads: a.readItems, writes: a.writtenItems }) }
            | Admit_Result_Refused(_) => { ...s, running: dropKey(s.running, a.w) }
          }
        | acknowledge(a) => { ...s, durableBefore: maxOf(s.durableBefore, a.p + 1) }
        | withdraw(a) => { ...s, history: s.history.keys().exclude(Set(a.p)).mapBy(p => s.history.get(p)) }
        | stop => { ...s, availability: Txn::Availability_Stopped }
        | reopen(a) => { availability: Txn::Availability_Running, running: Map(),
            history: a.recovered.mapBy(p => s.history.get(p)),
            durableBefore: a.recovered.fold(s.durableBefore, (b, p) => maxOf(b, p + 1)) }
        | _ => s
      }
    | _ => s
  }

  // survivors: how many unforced commits the log keeps when a force fails or the process crashes;
  // residue: whether a failed write still left its commit in the log.
  pure def logAfter(s: Wal::Log, call: Call, survivors: int, residue: bool): Wal::Log = match call {
    | duckdb_wal(op) => match op {
        | appendCommit(a) => if (a.result == Wal::AppendOutcome_Appended or residue) { ...s, unforced: s.unforced.append(a.p) } else s
        | retractCommit(a) => if (a.result == Wal::RetractOutcome_Retracted) { ...s, unforced: s.unforced.select(q => q != a.p) } else s
        | forceLog(a) => if (a.result == Wal::ForceOutcome_Forced) keepLeading(s, s.unforced.length()) else keepLeading(s, survivors)
        | crashLog => { ...keepLeading(s, survivors), unforced: List() }
        | _ => s
      }
    | _ => s
  }

  pure def keepLeading(s: Wal::Log, n: int): Wal::Log =
    { kept: { ...s.kept, current: s.kept.current.concat(s.unforced.slice(0, n)) },
      unforced: s.unforced.slice(n, s.unforced.length()) }

  action commitWith(call: Call, survivors: int, residue: bool): bool = all {
    lastCall' = call,
    ledger' = ledgerAfter(ledger, call),
    log' = logAfter(log, call, survivors, residue),
  }
  action commit(call: Call): bool = commitWith(call, 0, false)

  action processUnchanged = all { reopening' = reopening, epoch' = epoch }
  action failurePathUnchanged = all { toUndo' = toUndo, toWithdraw' = toWithdraw, toStop' = toStop }
  action commitPathUnchanged = all { toWrite' = toWrite, toForce' = toForce, toConfirm' = toConfirm }

  val running = reopening == Set() and ledger.availability == Txn::Availability_Running

  action init = all {
    ledger' = Txn::initial,
    log' = Wal::initial,
    answers' = Map(), used' = Set(),
    toWrite' = Set(), toForce' = Set(), toConfirm' = Set(),
    toUndo' = Set(), toWithdraw' = Set(), toStop' = Set(),
    reopening' = Set(), epoch' = 0,
    lastCall' = NoCall,
  }

  // ---------- transactions ----------

  // REQ-3, REQ-4: the snapshot ends at the durable bound, not at the newest commit.
  action openSnapshot(w: str): bool = all {
    running,
    not(w.in(used)),
    used' = used.union(Set(w)),
    answers' = answers, commitPathUnchanged, failurePathUnchanged, processUnchanged,
    commit(duckdb_engine_transactions(Txn::begin({ w: w, result: { own: w, bound: ledger.durableBefore } }))),
  }

  // Each writer changes an item of its own, so admission is not what this module exercises.
  action acceptCommit(w: str, p: int): bool = all {
    running,
    w.in(ledger.running.keys()),
    val placed = ledger.history.keys().union(answers.keys())
    all {
      placed.forall(q => q < p),
      POSITIONS.forall(q => q < p implies placed.exists(r => q <= r)),
    },
    toWrite' = toWrite.union(Set(p)),
    toForce' = toForce, toConfirm' = toConfirm,
    used' = used, answers' = answers, failurePathUnchanged, processUnchanged,
    commit(duckdb_engine_transactions(Txn::admit({ w: w, readItems: Set(), writtenItems: Set(w),
      result: Txn::Admit_Result_CommitPos(p) }))),
  }

  action refuseCommit(w: str): bool = all {
    running,
    w.in(ledger.running.keys()),
    used' = used, answers' = answers, commitPathUnchanged, failurePathUnchanged, processUnchanged,
    commit(duckdb_engine_transactions(Txn::admit({ w: w, readItems: Set(), writtenItems: Set(w),
      result: Txn::Admit_Result_Refused(Txn::Refused_Refused) }))),
  }

  // REQ-6, REQ-10: commits reach the log in commit order, and none before a failed one has left the log and commit order.
  action writeCommit(p: int, succeeds: bool, residue: bool): bool = all {
    running,
    p.in(toWrite),
    toWrite.forall(q => p <= q),
    toUndo == Set(), toWithdraw == Set(), toStop == Set(),
    toWrite' = toWrite.exclude(Set(p)),
    toForce' = if (succeeds) toForce.union(Set(p)) else toForce,
    toUndo' = if (succeeds) toUndo else toUndo.union(Set(p)),
    toConfirm' = toConfirm, toWithdraw' = toWithdraw, toStop' = toStop,
    used' = used, answers' = answers, processUnchanged,
    commitWith(duckdb_wal(Wal::appendCommit({ p: p,
      result: if (succeeds) Wal::AppendOutcome_Appended else Wal::AppendOutcome_AppendFailed })), 0, residue),
  }

  // REQ-5: one force makes every commit written so far durable.
  action forceCommits(succeeds: bool, survivors: int): bool = all {
    running,
    toForce != Set(),
    toUndo == Set(), toStop == Set(),
    survivors <= log.unforced.length(),
    toForce' = Set(),
    toConfirm' = if (succeeds) toConfirm.union(toForce) else toConfirm,
    toStop' = if (succeeds) toStop else toForce,
    toWrite' = toWrite, toUndo' = toUndo, toWithdraw' = toWithdraw,
    used' = used, answers' = answers, processUnchanged,
    commitWith(duckdb_wal(Wal::forceLog({ result: if (succeeds) Wal::ForceOutcome_Forced else Wal::ForceOutcome_InDoubt })), survivors, false),
  }

  // REQ-5: success is reported only after the commit is durable.
  action confirmCommit(p: int): bool = all {
    running,
    p.in(toConfirm),
    toConfirm.forall(q => p <= q),
    toConfirm' = toConfirm.exclude(Set(p)),
    answers' = answers.put(p, Succeeded),
    toWrite' = toWrite, toForce' = toForce,
    used' = used, failurePathUnchanged, processUnchanged,
    commit(duckdb_engine_transactions(Txn::acknowledge({ p: p }))),
  }

  // ---------- failed commits ----------

  // REQ-10: only a commit that was taken out of the log again counts as failed.
  action undoCommit(p: int, succeeds: bool): bool = all {
    running,
    p.in(toUndo),
    toUndo' = toUndo.exclude(Set(p)),
    toWithdraw' = if (succeeds) toWithdraw.union(Set(p)) else toWithdraw,
    toStop' = if (succeeds) toStop else toStop.union(Set(p)),
    used' = used, answers' = answers, commitPathUnchanged, processUnchanged,
    commit(duckdb_wal(Wal::retractCommit({ p: p,
      result: if (succeeds) Wal::RetractOutcome_Retracted else Wal::RetractOutcome_RetractFailed }))),
  }

  action reportFailure(p: int): bool = all {
    running,
    p.in(toWithdraw),
    toWithdraw' = toWithdraw.exclude(Set(p)),
    answers' = answers.put(p, Failed),
    toUndo' = toUndo, toStop' = toStop,
    used' = used, commitPathUnchanged, processUnchanged,
    commit(duckdb_engine_transactions(Txn::withdraw({ p: p }))),
  }

  // REQ-5: when the outcome cannot be decided, the client is told so and the database takes no further commit.
  action stopDatabase = all {
    running,
    toStop != Set(),
    answers' = toStop.fold(answers, (m, p) => m.put(p, Unknown)),
    toStop' = Set(),
    toUndo' = toUndo, toWithdraw' = toWithdraw,
    used' = used, commitPathUnchanged, processUnchanged,
    commit(duckdb_engine_transactions(Txn::stop)),
  }

  // ---------- crash and reopening ----------

  action crash(survivors: int): bool = all {
    survivors <= log.unforced.length(),
    epoch' = epoch + 1,
    reopening' = Set(epoch + 1),
    toWrite' = Set(), toForce' = Set(), toConfirm' = Set(), toUndo' = Set(), toWithdraw' = Set(), toStop' = Set(),
    answers' = answers, used' = used,
    commitWith(duckdb_wal(Wal::crashLog), survivors, false),
  }

  // REQ-6: the recovered commits are exactly those the log still holds.
  action reopenDatabase = all {
    reopening != Set(),
    reopening' = Set(), epoch' = epoch,
    used' = used, answers' = answers, commitPathUnchanged, failurePathUnchanged,
    commit(duckdb_engine_transactions(Txn::reopen({ recovered: elems(log.kept.current) }))),
  }

  // ---------- participants ----------

  pure val participant_client = Set("openSnapshot")
  val epoch_client = epoch
  pure val participant_committer = Set("acceptCommit", "refuseCommit", "writeCommit", "forceCommits", "confirmCommit",
    "undoCommit", "reportFailure", "stopDatabase", "reopenDatabase")
  val epoch_committer = epoch
  pure val participant_crashEnv = Set("crash")

  action step = {
    nondet w = WRITERS.oneOf()
    nondet p = POSITIONS.oneOf()
    // Failures and crashes are sampled less often than progress.
    nondet luck = 1.to(4).oneOf()
    val succeeds = luck > 1
    nondet residue = Set(true, false).oneOf()
    nondet survivors = 0.to(2).oneOf()
    nondet roll = 1.to(10).oneOf()
    any {
      openSnapshot(w), acceptCommit(w, p),
      all { roll == 1, refuseCommit(w) },
      writeCommit(p, succeeds, residue), forceCommits(succeeds, survivors), confirmCommit(p),
      undoCommit(p, succeeds), reportFailure(p), stopDatabase,
      reopenDatabase,
      all { roll == 2, epoch < MAX_CRASHES, crash(survivors) },
    }
  }

  // ---------- safety on observable state ----------

  val durable = elems(log.kept.current)
  // REQ-4: no commit an open snapshot includes can still be lost.
  val snapshotsAreDurable = ledger.running.keys().forall(w => ledger.history.keys().forall(p =>
    Visibility::sees({ own: w, bound: ledger.running.get(w) }, Visibility::Stamp_Committed({ pos: p })) implies p.in(durable)))
  // REQ-5: every commit reported as successful survives any crash.
  val successSurvives = answers.keys().forall(p => answers.get(p) == Succeeded implies p.in(durable))
  // REQ-10: a commit reported as failed is in no part of the log, so nothing can bring it back.
  val failureIsFinal = answers.keys().forall(p =>
    answers.get(p) == Failed implies not(p.in(durable.union(elems(log.unforced)))))
  val safety = snapshotsAreDurable and successSurvives and failureIsFinal

  // ---------- reachability witnesses ----------

  // REQ-4: a snapshot is opened at the moment an earlier commit is written but not yet durable.
  val witnessSnapshotDuringForce = toForce != Set() and ledger.running.keys().exists(w =>
    lastCall == duckdb_engine_transactions(Txn::begin({ w: w, result: { own: w, bound: ledger.durableBefore } })))
  pure val maxSteps_witnessSnapshotDuringForce = 40
  // REQ-5: two commits become durable by one force.
  val witnessGroupCommit = toConfirm.size() > 1
  pure val maxSteps_witnessGroupCommit = 40
  // The step that has just been taken reopened the database, so every answer was given before the crash.
  val justReopened = lastCall == duckdb_engine_transactions(Txn::reopen({ recovered: elems(log.kept.current) }))
  // REQ-10: a commit waits for its place in the log while an earlier failed one is still in commit order.
  val witnessCommitWaitsForWithdrawal = toWithdraw != Set() and toWrite != Set()
  pure val maxSteps_witnessCommitWaitsForWithdrawal = 40
  // REQ-10: after reopening, a commit reported as failed is still gone while a later successful one is there.
  val witnessFailureStaysGone = justReopened and answers.keys().exists(p => answers.get(p) == Failed and
    answers.keys().exists(q => q > p and answers.get(q) == Succeeded))
  pure val maxSteps_witnessFailureStaysGone = 60
  // REQ-5: a commit whose outcome was reported as unknown turns out to be there after reopening.
  val witnessUnknownSurvives = justReopened and
    ledger.history.keys().exists(p => p.in(answers.keys()) and answers.get(p) == Unknown)
  pure val maxSteps_witnessUnknownSurvives = 40
}
