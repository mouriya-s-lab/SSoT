// @title: Checkpoint & Crash Recovery
// @hazard: After a crash at any point of a commit, a checkpoint, or an earlier recovery, reopening loses an acknowledged commit, applies one twice, refuses to open, or gives one block two owners; or a block is reused while the file, the log, or an older reader still depends on it.
// @contracts: duckdb_databaseFile, duckdb_writeAheadLog
module checkpoint_recovery {
  import contract.* from "../.gen/contract"
  import duckdb_databaseFile as File from "../.gen/contract"
  import duckdb_writeAheadLog as Wal from "../.gen/contract"

  pure val COMMITS = Set("c1", "c2", "c3", "c4")
  pure val BLOCKS = Set("b1", "b2", "b3", "b4", "b5", "b6", "b7")

  var file: File::DatabaseFile
  var log: Wal::Log
  // Commits that clients were told are done; clients outlive the engine.
  var acknowledged: Set[File::CommitId]
  var epoch: int
  // Engine-local handoff sets (lost when the process dies). An engine run is identified by its epoch.
  var serving: Set[int]
  var toRecord: Set[Wal::Entry]
  var toAcknowledge: Set[File::CommitId]
  var toImage: Set[int]
  var toPublish: Set[File::BlockId]
  var toRotate: Set[int]
  // Open readers: the checkpoint each one started from, and the blocks it may still read.
  var readers: Set[{ from: File::Generation, blocks: Set[File::BlockId] }]
  var toOpen: Set[int]
  var toSettle: Set[int]
  var lastCall: Call

  pure def spaceOf(es: List[Wal::Entry]): Set[File::BlockId] = es.indices().map(i => es[i].space).flatten()
  pure def without(m: str -> a, ks: Set[str]): str -> a = m.keys().exclude(ks).mapBy(k => m.get(k))

  def currentBlocks: Set[File::BlockId] = file.space.keys().filter(b => file.space.get(b) == File::SpaceUse_Current)
  def retiredBlocks: Set[File::BlockId] =
    file.space.keys().exclude(currentBlocks).filter(b => file.space.get(b) != File::SpaceUse_Reserved)
  def recovered: List[Wal::Entry] = Wal::replay(log, file.generation)
  def knownCommits: Set[File::CommitId] =
    file.content.union(Wal::commitsIn(log.main)).union(Wal::commitsIn(log.followUp)).union(toRecord.map(e => e.commit))
  def checkpointRunning: bool = toImage.union(toRotate) != Set() or toPublish != Set()

  // ---------- contract state transition ----------

  pure def fileAfter(s: File::DatabaseFile, call: Call): File::DatabaseFile = match call {
    | duckdb_databaseFile(op) => match op {
        | claim(a) => { ...s, space: s.space.put(a.result, File::SpaceUse_Reserved) }
        | abandon(a) => { ...s, space: without(s.space, Set(a.b)) }
        | publish(a) => { generation: s.generation + 1, content: a.commits,
            space: s.space.keys().mapBy(b =>
              if (b.in(a.kept)) File::SpaceUse_Current
              else if (b.in(a.covered) or s.space.get(b) == File::SpaceUse_Current)
                File::SpaceUse_Retired({ freedBy: s.generation + 1 })
              else s.space.get(b)) }
        | reclaim(a) => { ...s, space: without(s.space, s.space.keys().filter(b => match s.space.get(b) {
              | SpaceUse_Retired(r) => r.freedBy <= a.oldest
              | _ => false
            })) }
        | reopen(a) => { ...s, space: s.space.keys().filter(b => s.space.get(b) == File::SpaceUse_Current).union(a.logged)
            .mapBy(b => if (b.in(a.logged)) File::SpaceUse_Reserved else File::SpaceUse_Current) }
      }
    | _ => s
  }

  // cut: how many recorded commits a crash took from the end of the log.
  pure def logAfter(s: Wal::Log, call: Call, cut: int): Wal::Log = match call {
    | duckdb_writeAheadLog(op) => match op {
        | record(a) => { ...s, unsynced: s.unsynced.union(Set(a.e.commit)),
            main: if (s.announced) s.main else s.main.append(a.e),
            followUp: if (s.announced) s.followUp.append(a.e) else s.followUp }
        | sync(a) => match a.result {
            | SyncResult_Durable => { ...s, unsynced: Set() }
            | SyncResult_Failed => { ...s, syncFailed: true }
          }
        | announce => { ...s, announced: true }
        | rotate => { ...s, base: s.base + 1, main: s.followUp, followUp: List(), announced: false }
        | mergeFollowUp => { ...s, main: s.main.concat(s.followUp), announced: false }
        | dropFollowUp => { ...s, followUp: List() }
        | reopen => { ...s, unsynced: Set(), syncFailed: false,
            main: if (s.announced) s.main else s.main.slice(0, s.main.length() - cut),
            followUp: if (s.announced) s.followUp.slice(0, s.followUp.length() - cut) else s.followUp }
      }
    | _ => s
  }

  action commitCut(call: Call, cut: int): bool = all {
    lastCall' = call,
    file' = fileAfter(file, call),
    log' = logAfter(log, call, cut),
  }

  action commit(call: Call): bool = commitCut(call, 0)

  action handoffsUnchanged = all {
    toRecord' = toRecord, toAcknowledge' = toAcknowledge,
    toImage' = toImage, toPublish' = toPublish, toRotate' = toRotate,
  }

  action handoffsLost = all {
    toRecord' = Set(), toAcknowledge' = Set(),
    toImage' = Set(), toPublish' = Set(), toRotate' = Set(),
    readers' = Set(),
  }

  action engineUnchanged = all {
    epoch' = epoch, serving' = serving, toOpen' = toOpen, toSettle' = toSettle,
  }

  action init = all {
    file' = File::initial,
    log' = Wal::initial,
    acknowledged' = Set(),
    epoch' = 0,
    serving' = Set(0), toOpen' = Set(), toSettle' = Set(),
    handoffsLost,
    lastCall' = NoCall,
  }

  // ---------- commits ----------

  // Rows are written to claimed space before the commit is recorded.
  action writeRows(c: File::CommitId, b: File::BlockId): bool = all {
    serving != Set(),
    not(c.in(knownCommits)),
    not(b.in(file.space.keys())),
    toRecord' = toRecord.union(Set({ commit: c, space: Set(b) })),
    toAcknowledge' = toAcknowledge, toImage' = toImage, toPublish' = toPublish, toRotate' = toRotate,
    readers' = readers, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_databaseFile(File::claim({ result: b }))),
  }

  action rollBackRows(e: Wal::Entry, b: File::BlockId): bool = all {
    e.in(toRecord),
    e.space == Set(b),
    toRecord' = toRecord.exclude(Set(e)),
    toAcknowledge' = toAcknowledge, toImage' = toImage, toPublish' = toPublish, toRotate' = toRotate,
    readers' = readers, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_databaseFile(File::abandon({ b: b }))),
  }

  // REQ-2: the commit is recorded before anyone is told about it.
  action recordCommit(e: Wal::Entry): bool = all {
    e.in(toRecord),
    toRecord' = toRecord.exclude(Set(e)),
    toAcknowledge' = toAcknowledge.union(Set(e.commit)),
    toImage' = toImage, toPublish' = toPublish, toRotate' = toRotate,
    readers' = readers, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_writeAheadLog(Wal::record({ e: e }))),
  }

  action syncDurable = all {
    serving != Set(),
    log.unsynced != Set(),
    handoffsUnchanged, readers' = readers, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_writeAheadLog(Wal::sync({ result: Wal::SyncResult_Durable }))),
  }

  // A failed sync takes the database out of use until it is reopened.
  action syncFails = all {
    serving != Set(),
    log.unsynced != Set(),
    handoffsLost, acknowledged' = acknowledged,
    serving' = Set(), epoch' = epoch, toOpen' = toOpen, toSettle' = toSettle,
    commit(duckdb_writeAheadLog(Wal::sync({ result: Wal::SyncResult_Failed }))),
  }

  action acknowledge(c: File::CommitId): bool = all {
    c.in(toAcknowledge),
    not(c.in(log.unsynced)),
    toAcknowledge' = toAcknowledge.exclude(Set(c)),
    readers' = readers, acknowledged' = acknowledged.union(Set(c)),
    toRecord' = toRecord, toImage' = toImage, toPublish' = toPublish, toRotate' = toRotate,
    engineUnchanged,
    commit(NoCall),
  }

  // ---------- checkpoint ----------

  // Recovery may leave behind a copy of commits that rejoined the log; it goes away before the next checkpoint is announced.
  action dropLeftover = all {
    serving != Set(),
    not(log.announced),
    log.followUp != List(),
    handoffsUnchanged, readers' = readers, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_writeAheadLog(Wal::dropFollowUp)),
  }

  action announceCheckpoint(era: int): bool = all {
    era.in(serving),
    not(checkpointRunning),
    log.main != List(),
    log.followUp == List(),
    log.unsynced == Set(),
    toImage' = Set(era),
    toRecord' = toRecord, toAcknowledge' = toAcknowledge, toPublish' = toPublish, toRotate' = toRotate,
    readers' = readers, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_writeAheadLog(Wal::announce)),
  }

  action writeImage(era: int, b: File::BlockId): bool = all {
    era.in(toImage),
    not(b.in(file.space.keys())),
    toImage' = Set(),
    toPublish' = Set(b),
    toRecord' = toRecord, toAcknowledge' = toAcknowledge, toRotate' = toRotate,
    readers' = readers, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_databaseFile(File::claim({ result: b }))),
  }

  // REQ-9: everything the new checkpoint refers to is in place before it is published. It need not refer to every
  // block of the previous one or of the commits it covers.
  action publishCheckpoint(b: File::BlockId, dropped: Set[File::BlockId]): bool = all {
    b.in(toPublish),
    toPublish' = Set(),
    toRotate' = serving,
    toRecord' = toRecord, toAcknowledge' = toAcknowledge, toImage' = toImage,
    readers' = readers, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_databaseFile(File::publish({
      commits: file.content.union(Wal::commitsIn(log.main)),
      covered: spaceOf(log.main).union(Set(b)),
      kept: currentBlocks.union(spaceOf(log.main)).exclude(dropped).union(Set(b)) }))),
  }

  // REQ-10: the log lets go of consolidated commits only after the checkpoint is published.
  action rotateLog(era: int): bool = all {
    era.in(toRotate),
    toRotate' = Set(),
    toRecord' = toRecord, toAcknowledge' = toAcknowledge, toImage' = toImage, toPublish' = toPublish,
    readers' = readers, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_writeAheadLog(Wal::rotate)),
  }

  // REQ-13: space becomes reusable only up to the checkpoint from which the longest-running reader started.
  action reclaimSpace(oldest: File::Generation): bool = all {
    serving != Set(),
    retiredBlocks != Set(),
    oldest <= file.generation,
    readers.forall(r => oldest <= r.from),
    readers' = readers,
    handoffsUnchanged, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_databaseFile(File::reclaim({ oldest: oldest }))),
  }

  // ---------- readers ----------

  action beginRead = all {
    serving != Set(),
    readers.size() < 2,
    readers' = readers.union(Set({ from: file.generation, blocks: currentBlocks.union(spaceOf(recovered)) })),
    handoffsUnchanged, acknowledged' = acknowledged, engineUnchanged,
    commit(NoCall),
  }

  action endRead(r: { from: File::Generation, blocks: Set[File::BlockId] }): bool = all {
    r.in(readers),
    readers' = readers.exclude(Set(r)),
    handoffsUnchanged, acknowledged' = acknowledged, engineUnchanged,
    commit(NoCall),
  }

  // ---------- crash and recovery ----------

  action crash = all {
    epoch' = epoch + 1,
    serving' = Set(), toSettle' = Set(),
    toOpen' = Set(epoch + 1),
    handoffsLost, acknowledged' = acknowledged,
    commit(NoCall),
  }

  action openLog(era: int, cut: int): bool = {
    val segment = if (log.announced) log.followUp else log.main
    all {
      era.in(toOpen),
      cut <= segment.length(),
      Wal::commitsIn(segment.slice(segment.length() - cut, segment.length())).subseteq(log.unsynced),
      toOpen' = Set(), toSettle' = Set(era), epoch' = epoch, serving' = serving,
      handoffsUnchanged, readers' = readers, acknowledged' = acknowledged,
      commitCut(duckdb_writeAheadLog(Wal::reopen), cut),
    }
  }

  // REQ-11: the announced checkpoint never completed, so commits recorded meanwhile rejoin the log.
  action settleUnfinishedCheckpoint(era: int): bool = all {
    era.in(toSettle),
    log.announced,
    file.generation == log.base,
    handoffsUnchanged, readers' = readers, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_writeAheadLog(Wal::mergeFollowUp)),
  }

  // REQ-10: the announced checkpoint completed, so only commits recorded meanwhile remain in the log.
  action settleFinishedCheckpoint(era: int): bool = all {
    era.in(toSettle),
    log.announced,
    file.generation == log.base + 1,
    handoffsUnchanged, readers' = readers, acknowledged' = acknowledged, engineUnchanged,
    commit(duckdb_writeAheadLog(Wal::rotate)),
  }

  action resumeService(era: int): bool = all {
    era.in(toSettle),
    not(log.announced),
    toSettle' = Set(), serving' = Set(era), epoch' = epoch, toOpen' = toOpen,
    handoffsUnchanged, readers' = readers, acknowledged' = acknowledged,
    commit(duckdb_databaseFile(File::reopen({ logged: spaceOf(recovered) }))),
  }

  // ---------- participants ----------

  pure val participant_engine = Set("writeRows", "rollBackRows", "recordCommit", "syncDurable", "syncFails", "acknowledge",
    "dropLeftover", "announceCheckpoint", "writeImage", "publishCheckpoint", "rotateLog", "reclaimSpace", "beginRead", "endRead",
    "openLog", "settleUnfinishedCheckpoint", "settleFinishedCheckpoint", "resumeService")
  val epoch_engine = epoch
  pure val participant_crashEnv = Set("crash")

  action step = {
    nondet c = COMMITS.oneOf()
    nondet b = BLOCKS.oneOf()
    nondet e = toRecord.union(Set({ commit: "", space: Set() })).oneOf()
    nondet dropped = BLOCKS.powerset().oneOf()
    nondet image = toPublish.union(Set("")).oneOf()
    nondet cut = 0.to(2).oneOf()
    nondet oldest = 0.to(3).oneOf()
    nondet reader = readers.union(Set({ from: -1, blocks: Set() })).oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      writeRows(c, b), recordCommit(e), acknowledge(c),
      all { roll == 1, rollBackRows(e, b) },
      syncDurable,
      all { roll == 2, syncFails },
      dropLeftover, announceCheckpoint(epoch), writeImage(epoch, b), publishCheckpoint(image, dropped), rotateLog(epoch),
      reclaimSpace(oldest),
      all { roll == 3, beginRead }, endRead(reader),
      openLog(epoch, cut), settleUnfinishedCheckpoint(epoch), settleFinishedCheckpoint(epoch), resumeService(epoch),
      all { roll <= 2, epoch < 4, crash },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-9: whatever moment the engine stops at, the file and the log still belong together.
  val alwaysOpens = Wal::belongsTo(log, file.generation)
  // REQ-2, REQ-11: every acknowledged commit is in the file or durably in the part of the log that reopening applies.
  val acknowledgedSurvive = acknowledged.forall(c =>
    c.in(file.content) or (c.in(Wal::commitsIn(recovered)) and not(c.in(log.unsynced))))
  // REQ-10: no commit is applied twice, neither from the log alone nor on top of the file.
  val appliedOnce = Wal::commitsIn(recovered).size() == recovered.length() and
    Wal::commitsIn(recovered).intersect(file.content) == Set()
  // REQ-9: a block holding rows of a recorded commit belongs to that commit alone.
  val oneOwnerPerBlock = spaceOf(recovered).intersect(currentBlocks) == Set() and
    recovered.indices().forall(i => recovered.indices().forall(j =>
      i == j or recovered[i].space.intersect(recovered[j].space) == Set()))
  // REQ-9: while the engine runs, that block is never handed out again.
  val recordedSpaceHeld = serving != Set() implies spaceOf(recovered).subseteq(file.space.keys())
  // REQ-13: nothing an open reader may still read has been freed.
  val readersKeepTheirSpace = readers.forall(r => r.blocks.subseteq(file.space.keys()))
  val safety = alwaysOpens and acknowledgedSurvive and appliedOnce and oneOwnerPerBlock and recordedSpaceHeld and
    readersKeepTheirSpace

  // ---------- reachability witnesses ----------

  // REQ-11: crash before publication, with a commit acknowledged while the checkpoint was running.
  val witnessCrashDuringCheckpoint = toOpen != Set() and log.announced and file.generation == log.base and
    Wal::commitsIn(log.followUp).intersect(acknowledged) != Set()
  pure val maxSteps_witnessCrashDuringCheckpoint = 60
  // REQ-10: crash after publication but before the log let go of the consolidated commits.
  val witnessCrashAfterPublication = toOpen != Set() and log.announced and file.generation == log.base + 1 and
    Wal::commitsIn(log.followUp).intersect(acknowledged) != Set()
  pure val maxSteps_witnessCrashAfterPublication = 60
  // REQ-11: recovery has put the commits back into the log but not removed their other copy; a crash here restarts it.
  val witnessRecoveryHalfDone = toSettle != Set() and not(log.announced) and log.followUp != List()
  pure val maxSteps_witnessRecoveryHalfDone = 60
  // REQ-9: a restored engine writes new rows while the space of a recovered commit is not yet part of the checkpoint.
  val witnessNewRowsBesideRecovered = serving != Set() and not(log.announced) and log.followUp != List() and toRecord != Set()
  pure val maxSteps_witnessNewRowsBesideRecovered = 60
  // REQ-10: an engine that was restarted announces a checkpoint on top of an earlier published one.
  val witnessCheckpointAfterRecovery = epoch >= 1 and serving != Set() and log.announced and log.base >= 1
  pure val maxSteps_witnessCheckpointAfterRecovery = 60
  // REQ-13: a reader is still open while space that it may read has been retired, and a reclaim has just spared it.
  val witnessReaderDelaysReuse = readers.exists(r => r.blocks.intersect(retiredBlocks) != Set() and r.from >= 1) and
    lastCall == duckdb_databaseFile(File::reclaim({ oldest: 1 }))
  pure val maxSteps_witnessReaderDelaysReuse = 60
  val witnessCrashWithUnsynced = toOpen != Set() and log.unsynced != Set()
}
