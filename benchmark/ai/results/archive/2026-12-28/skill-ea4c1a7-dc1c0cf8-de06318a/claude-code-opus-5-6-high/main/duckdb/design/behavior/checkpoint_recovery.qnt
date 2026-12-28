// @title: Checkpoint and Crash Recovery
// @hazard: A crash around a checkpoint loses a commit the application was told about, or applies one twice, because the main file and the log disagree on which of them holds it (REQ-3).
// @contracts: duckdb_mainFile, duckdb_log
module checkpoint_recovery {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import duckdb_mainFile as File from "../.gen/contract"
  import duckdb_log as Log from "../.gen/contract"

  pure val TXNS = Set("t1", "t2", "t3", "t4")
  pure val MAX_GENERATION = 4

  var file: File::Blocks
  var wal: Log::LogFiles
  // Commits the application was told about; it remembers them across engine crashes.
  var acknowledged: Set[Log::TxId]
  // Transactions that ever asked to commit; an identity is never used again.
  var requested: Set[Log::TxId]
  var epoch: int
  // Engine-local handoffs, lost in a crash.
  var toAcknowledge: Set[Log::TxId]
  var toCheckpoint: Set[{ generation: int, covers: Set[Log::TxId] }]
  var lastCall: Call

  pure def asSet(l: List[Log::TxId]): Set[Log::TxId] = l.foldl(Set(), (acc, t) => acc.union(Set(t)))
  pure def newest(s: Log::LogFiles): int = s.segments.keys().fold(0, (acc, g) => if (g > acc) g else acc)
  pure def recorded(s: Log::LogFiles, from: int): Set[Log::TxId] =
    s.segments.keys().filter(g => g >= from).map(g => asSet(s.segments.get(g).records)).flatten()
  pure def durable(s: Log::LogFiles, from: int): Set[Log::TxId] =
    s.segments.keys().filter(g => g >= from).map(g => {
      val seg = s.segments.get(g)
      asSet(seg.records.slice(0, seg.synced))
    }).flatten()
  pure def allSynced(s: Log::LogFiles): bool =
    s.segments.keys().forall(g => s.segments.get(g).synced == s.segments.get(g).records.length())

  // ---------- contract state transition ----------

  pure def fileAfter(s: File::Blocks, call: Call): File::Blocks = match call {
    | duckdb_mainFile(op) => match op {
        | publish(a) => { ...s, image: a.im }
        | _ => s
      }
    | _ => s
  }

  pure def logAfter(s: Log::LogFiles, call: Call): Log::LogFiles = match call {
    | duckdb_log(op) => match op {
        | recordCommit(a) => { ...s, segments: s.segments.setBy(a.g, seg => { ...seg, records: seg.records.append(a.t) }) }
        | sync(a) =>
            if (a.result == Log::SyncResult_Failed) { ...s, stopped: true }
            else { ...s, segments: s.segments.setBy(a.g, seg => { ...seg, synced: seg.records.length() }) }
        | openSegment(a) => { ...s, segments: s.segments.put(a.g, { records: List(), synced: 0 }) }
        | retire(a) => { ...s, segments: s.segments.keys().exclude(Set(a.g)).mapBy(g => s.segments.get(g)) }
        | recover => s
      }
    | _ => s
  }

  // Up to extra records beyond the durable ones happen to survive the crash.
  pure def logRecovered(s: Log::LogFiles, extra: int): Log::LogFiles =
    { stopped: false, segments: s.segments.keys().mapBy(g => {
        val seg = s.segments.get(g)
        val kept = if (seg.synced + extra < seg.records.length()) seg.synced + extra else seg.records.length()
        { records: seg.records.slice(0, kept), synced: kept }
      }) }

  action commit(call: Call): bool = all {
    lastCall' = call,
    file' = fileAfter(file, call),
    wal' = logAfter(wal, call),
  }

  action init = all {
    file' = File::initial,
    wal' = Log::initial,
    acknowledged' = Set(),
    requested' = Set(),
    epoch' = 0,
    toAcknowledge' = Set(),
    toCheckpoint' = Set(),
    lastCall' = NoCall,
  }

  // ---------- commit path ----------

  action logCommit(t: Log::TxId): bool = all {
    not(wal.stopped),
    not(t.in(requested)),
    requested' = requested.union(Set(t)),
    acknowledged' = acknowledged, epoch' = epoch, toAcknowledge' = toAcknowledge, toCheckpoint' = toCheckpoint,
    commit(duckdb_log(Log::recordCommit({ g: newest(wal), t: t }))),
  }

  action syncLog(ok: bool): bool = all {
    not(wal.stopped),
    not(allSynced(wal)),
    toAcknowledge' = if (ok) toAcknowledge.union(asSet(wal.segments.get(newest(wal)).records).exclude(acknowledged))
                     else toAcknowledge,
    acknowledged' = acknowledged, requested' = requested, epoch' = epoch, toCheckpoint' = toCheckpoint,
    commit(duckdb_log(Log::sync({ g: newest(wal), result: if (ok) Log::SyncResult_Synced else Log::SyncResult_Failed }))),
  }

  action acknowledgeCommit(t: Log::TxId): bool = all {
    t.in(toAcknowledge),
    toAcknowledge' = toAcknowledge.exclude(Set(t)),
    acknowledged' = acknowledged.union(Set(t)),
    requested' = requested, epoch' = epoch, toCheckpoint' = toCheckpoint,
    commit(NoCall),
  }

  // ---------- checkpoint ----------

  // Fixes what the checkpoint contains; commits from now on go to a new log segment.
  action beginCheckpoint = all {
    not(wal.stopped),
    allSynced(wal),
    toCheckpoint == Set(),
    newest(wal) < MAX_GENERATION,
    toCheckpoint' = Set({ generation: newest(wal) + 1, covers: file.image.covers.union(recorded(wal, file.image.generation)) }),
    acknowledged' = acknowledged, requested' = requested, epoch' = epoch, toAcknowledge' = toAcknowledge,
    commit(duckdb_log(Log::openSegment({ g: newest(wal) + 1 }))),
  }

  action publishCheckpoint(c: { generation: int, covers: Set[Log::TxId] }): bool = all {
    not(wal.stopped),
    c.in(toCheckpoint),
    toCheckpoint' = Set(),
    acknowledged' = acknowledged, requested' = requested, epoch' = epoch, toAcknowledge' = toAcknowledge,
    commit(duckdb_mainFile(File::publish({ im: { generation: c.generation, covers: c.covers, blocks: Set() } }))),
  }

  // Segments older than the published checkpoint are redundant, before and after a restart.
  action retireSegment(g: int): bool = all {
    not(wal.stopped),
    g.in(wal.segments.keys()),
    g < file.image.generation,
    acknowledged' = acknowledged, requested' = requested, epoch' = epoch, toAcknowledge' = toAcknowledge, toCheckpoint' = toCheckpoint,
    commit(duckdb_log(Log::retire({ g: g }))),
  }

  // ---------- crash environment ----------

  // REQ-3: the engine stops anywhere and restarts from the two files alone.
  action crashAndRestart(extra: int): bool = all {
    epoch' = epoch + 1,
    toAcknowledge' = Set(), toCheckpoint' = Set(),
    acknowledged' = acknowledged, requested' = requested,
    file' = file,
    wal' = logRecovered(wal, extra),
    lastCall' = duckdb_log(Log::recover),
  }

  // ---------- participants ----------

  pure val participant_transactionManagement = Set("logCommit", "syncLog", "acknowledgeCommit")
  val epoch_transactionManagement = epoch
  pure val participant_checkpointAndRecovery = Set("beginCheckpoint", "publishCheckpoint", "retireSegment")
  val epoch_checkpointAndRecovery = epoch
  pure val participant_crashEnvironment = Set("crashAndRestart")

  action step = {
    nondet t = TXNS.oneOf()
    nondet g = 1.to(MAX_GENERATION).oneOf()
    nondet c = toCheckpoint.union(Set({ generation: 0, covers: Set() })).oneOf()
    nondet extra = 0.to(2).oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      logCommit(t), acknowledgeCommit(t),
      all { roll <= 4, syncLog(true) },
      all { roll == 5, syncLog(false) },
      all { roll <= 4, beginCheckpoint },
      publishCheckpoint(c), retireSegment(g),
      all { roll == 6, epoch < 3, crashAndRestart(extra) },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-3: a restart at any moment still finds every acknowledged commit.
  val acknowledgedSurvive =
    acknowledged.subseteq(file.image.covers.union(durable(wal, file.image.generation)))
  // No commit is both in the checkpoint and in a segment that a restart would replay on top of it.
  val appliedOnce = file.image.covers.intersect(recorded(wal, file.image.generation)) == Set()
  val safety = acknowledgedSurvive and appliedOnce

  // ---------- reachability witnesses ----------

  // A crash before publication leaves two segments to replay, the later holding an acknowledged commit.
  val witnessCrashBeforePublication = epoch >= 1 and toCheckpoint == Set() and
    durable(wal, file.image.generation + 1).intersect(acknowledged) != Set()
  pure val maxSteps_witnessCrashBeforePublication = 40
  // A crash after publication leaves a segment whose commits the checkpoint already contains.
  val witnessCrashBeforeRetirement = epoch >= 1 and
    wal.segments.keys().exists(g => g < file.image.generation and wal.segments.get(g).records.length() > 0)
  pure val maxSteps_witnessCrashBeforeRetirement = 40
  // REQ-4: after a failed sync and a restart, earlier acknowledged commits are still there.
  val witnessRestartAfterFailedSync = wal.stopped and acknowledged != Set()
  pure val maxSteps_witnessRestartAfterFailedSync = 40
  // A commit made while a checkpoint was running is acknowledged and stays out of that checkpoint.
  val witnessCommitDuringCheckpoint = toCheckpoint.exists(c => acknowledged.exists(t => not(t.in(c.covers))))
  pure val maxSteps_witnessCommitDuringCheckpoint = 40
}
