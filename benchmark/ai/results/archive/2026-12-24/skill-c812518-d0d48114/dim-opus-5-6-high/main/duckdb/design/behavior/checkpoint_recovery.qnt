// @title: Checkpoint & Crash Recovery
// @hazard: A commit confirmed while a checkpoint runs is lost or replayed twice after a crash at any point of publishing, retiring or merging the log (REQ-14).
// @contracts: duckdb_databaseFile, duckdb_wal
module checkpoint_recovery {
  import contract.* from "../.gen/contract"
  import log_lineage as Lineage from "../.gen/contract"
  import duckdb_databaseFile as File from "../.gen/contract"
  import duckdb_wal as Wal from "../.gen/contract"

  pure val COMMITS = Set(1, 2, 3, 4)
  pure val MAX_CRASHES = 3

  var file: File::File
  var log: Wal::Log
  // Places given out so far; commits of one database are totally ordered, so a place is never reused.
  var issued: Set[int]
  // Commits whose success was reported to a client.
  var confirmed: Set[int]
  // Causal tokens of the running engine process, cleared by a crash.
  var serving: Set[int]
  var toPublish: Set[Set[int]]
  var toRetire: Set[int]
  // The root a recovering process found.
  var rootFound: Set[File::Root]
  var epoch: int
  var lastCall: Call

  pure def elems(xs: List[int]): Set[int] = xs.indices().map(i => xs[i])

  // ---------- contract state transition ----------

  pure def withCommits(img: Lineage::LogImage, xs: List[int]): Lineage::LogImage =
    if (img.announced) { ...img, second: img.second.concat(xs) }
    else { ...img, current: img.current.concat(xs) }

  pure def fileAfter(s: File::File, call: Call): File::File = match call {
    | duckdb_databaseFile(op) => match op {
        | publishRoot(a) => { generation: s.generation + 1, contents: a.commits }
        | readRoot(_) => s
      }
    | _ => s
  }

  pure def logAfter(s: Wal::Log, call: Call, survivors: int): Wal::Log = match call {
    | duckdb_wal(op) => match op {
        | appendCommit(a) => { ...s, unforced: s.unforced.append(a.p) }
        | forceLog(_) => { kept: withCommits(s.kept, s.unforced), unforced: List() }
        | crashLog => { kept: withCommits(s.kept, s.unforced.slice(0, survivors)), unforced: List() }
        | announceCheckpoint => { ...s, kept: { ...s.kept, announced: true } }
        | retireLog => { ...s, kept: Lineage::retired(s.kept) }
        | mergeSegments => { ...s, kept: Lineage::merged(s.kept) }
        | clearSecond => { ...s, kept: { ...s.kept, second: List() } }
        | _ => s
      }
    | _ => s
  }

  action commit(call: Call, survivors: int): bool = all {
    lastCall' = call,
    file' = fileAfter(file, call),
    log' = logAfter(log, call, survivors),
  }

  action checkpointUnchanged = all { toPublish' = toPublish, toRetire' = toRetire }
  action processUnchanged = all { serving' = serving, rootFound' = rootFound, epoch' = epoch }

  action init = all {
    file' = File::initial,
    log' = Wal::initial,
    issued' = Set(), confirmed' = Set(),
    serving' = Set(0), rootFound' = Set(), epoch' = 0,
    toPublish' = Set(), toRetire' = Set(),
    lastCall' = NoCall,
  }

  // ---------- commits ----------

  action writeCommit(p: int): bool = all {
    serving != Set(),
    COMMITS.forall(q => q < p iff q.in(issued)),
    issued' = issued.union(Set(p)),
    confirmed' = confirmed, processUnchanged, checkpointUnchanged,
    commit(duckdb_wal(Wal::appendCommit({ p: p, result: Wal::AppendOutcome_Appended })), 0),
  }

  // One force confirms every commit written so far.
  action confirmCommits = all {
    serving != Set(),
    log.unforced != List(),
    confirmed' = confirmed.union(elems(log.unforced)), issued' = issued,
    processUnchanged, checkpointUnchanged,
    commit(duckdb_wal(Wal::forceLog({ result: Wal::ForceOutcome_Forced })), 0),
  }

  // ---------- checkpoint ----------

  // REQ-14: the boundary of the checkpoint is fixed here; later commits stay in the log only.
  action startCheckpoint = all {
    serving != Set(),
    log.unforced == List(),
    not(log.kept.announced),
    log.kept.second == List(),
    toPublish' = Set(file.contents.union(elems(log.kept.current))),
    toRetire' = toRetire, confirmed' = confirmed, issued' = issued, processUnchanged,
    commit(duckdb_wal(Wal::announceCheckpoint), 0),
  }

  action publishCheckpoint(boundary: Set[int]): bool = all {
    boundary.in(toPublish),
    toPublish' = Set(),
    toRetire' = Set(file.generation + 1),
    confirmed' = confirmed, issued' = issued, processUnchanged,
    commit(duckdb_databaseFile(File::publishRoot({ commits: boundary })), 0),
  }

  action finishCheckpoint(generation: int): bool = all {
    generation.in(toRetire),
    toRetire' = Set(),
    toPublish' = toPublish, confirmed' = confirmed, issued' = issued, processUnchanged,
    commit(duckdb_wal(Wal::retireLog), 0),
  }

  // ---------- reopening after a crash ----------

  action inspectRoot = all {
    serving == Set(),
    rootFound == Set(),
    rootFound' = Set({ generation: file.generation, contents: file.contents }),
    serving' = serving, epoch' = epoch,
    confirmed' = confirmed, issued' = issued, checkpointUnchanged,
    commit(duckdb_databaseFile(File::readRoot({ result: { generation: file.generation, contents: file.contents } })), 0),
  }

  action recoverPublished = all {
    rootFound != Set(),
    rootFound.forall(r => Lineage::replayPlan(r.generation, log.kept) == Lineage::ReplayPlan_SecondOnly),
    confirmed' = confirmed, issued' = issued, processUnchanged, checkpointUnchanged,
    commit(duckdb_wal(Wal::retireLog), 0),
  }

  action recoverUnpublished = all {
    rootFound != Set(),
    rootFound.forall(r => Lineage::replayPlan(r.generation, log.kept) == Lineage::ReplayPlan_CurrentThenSecond),
    confirmed' = confirmed, issued' = issued, processUnchanged, checkpointUnchanged,
    commit(duckdb_wal(Wal::mergeSegments), 0),
  }

  action removeLeftover = all {
    rootFound != Set(),
    not(log.kept.announced),
    log.kept.second != List(),
    confirmed' = confirmed, issued' = issued, processUnchanged, checkpointUnchanged,
    commit(duckdb_wal(Wal::clearSecond), 0),
  }

  // REQ-14: the database serves again only when no trace of the interrupted checkpoint is left.
  action serveAgain = all {
    rootFound != Set(),
    rootFound.forall(r => Lineage::replayPlan(r.generation, log.kept) == Lineage::ReplayPlan_CurrentOnly),
    log.kept.second == List(),
    serving' = Set(epoch), rootFound' = Set(), epoch' = epoch,
    confirmed' = confirmed, issued' = issued, checkpointUnchanged,
    commit(NoCall, 0),
  }

  // ---------- crash environment ----------

  // REQ-14: may strike while serving, during a checkpoint, or during an earlier recovery.
  action crash(survivors: int): bool = all {
    survivors <= log.unforced.length(),
    epoch' = epoch + 1,
    rootFound' = Set(), serving' = Set(), toPublish' = Set(), toRetire' = Set(),
    confirmed' = confirmed, issued' = issued,
    commit(duckdb_wal(Wal::crashLog), survivors),
  }

  // ---------- participants ----------

  pure val participant_committer = Set("writeCommit", "confirmCommits")
  pure val participant_checkpointer = Set("startCheckpoint", "publishCheckpoint", "finishCheckpoint")
  pure val participant_recovery = Set("inspectRoot", "recoverPublished", "recoverUnpublished", "removeLeftover", "serveAgain")
  val epoch_committer = epoch
  val epoch_checkpointer = epoch
  val epoch_recovery = epoch
  pure val participant_crashEnv = Set("crash")

  action step = {
    nondet p = COMMITS.oneOf()
    nondet boundary = toPublish.union(Set(Set(-1))).oneOf()
    nondet generation = toRetire.union(Set(-1)).oneOf()
    nondet survivors = 0.to(2).oneOf()
    nondet roll = 1.to(4).oneOf()
    any {
      writeCommit(p), confirmCommits,
      all { roll > 2, startCheckpoint }, publishCheckpoint(boundary), finishCheckpoint(generation),
      inspectRoot, recoverPublished, recoverUnpublished, removeLeftover, serveAgain,
      all { roll == 1, epoch < MAX_CRASHES, crash(survivors) },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-14: whatever the last crash interrupted, the files on disk can be reopened.
  val alwaysReopenable = Lineage::replayPlan(file.generation, log.kept) != Lineage::ReplayPlan_Refuse
  val replayed = if (alwaysReopenable) elems(Lineage::replayRun(file.generation, log.kept)) else Set()
  // REQ-14: root and replayed log together hold every confirmed commit.
  val confirmedSurvive = confirmed.subseteq(file.contents.union(replayed))
  // REQ-14: no commit is both in the root and replayed. That the log holds none twice is part of its own type.
  val appliedOnce = file.contents.intersect(replayed) == Set()
  val safety = alwaysReopenable and confirmedSurvive and appliedOnce

  // ---------- reachability witnesses ----------

  // REQ-14: crash before publication, with a commit confirmed while the checkpoint ran.
  val witnessCrashBeforePublication = serving == Set() and file.generation > 0 and
    Lineage::replayPlan(file.generation, log.kept) == Lineage::ReplayPlan_CurrentThenSecond and
    elems(log.kept.current).intersect(confirmed) != Set() and elems(log.kept.second).intersect(confirmed) != Set()
  pure val maxSteps_witnessCrashBeforePublication = 40
  // REQ-14: crash between publication and retiring the superseded log, with a commit confirmed meanwhile.
  val witnessCrashAfterPublication = serving == Set() and
    Lineage::replayPlan(file.generation, log.kept) == Lineage::ReplayPlan_SecondOnly and
    log.kept.current != List() and elems(log.kept.second).intersect(confirmed) != Set()
  pure val maxSteps_witnessCrashAfterPublication = 40
  // REQ-14: recovery itself crashed after merging, leaving an already merged second segment behind.
  val witnessLeftoverAfterSecondCrash = epoch > 1 and serving == Set() and
    not(log.kept.announced) and log.kept.second != List() and lastCall == duckdb_wal(Wal::crashLog)
  pure val maxSteps_witnessLeftoverAfterSecondCrash = 40
  // REQ-14: a process that had to recover twice completes a checkpoint of its own.
  val witnessCheckpointAfterRecovery = epoch > 1 and serving != Set() and lastCall == duckdb_wal(Wal::retireLog) and
    file.contents != Set()
  pure val maxSteps_witnessCheckpointAfterRecovery = 40
}
