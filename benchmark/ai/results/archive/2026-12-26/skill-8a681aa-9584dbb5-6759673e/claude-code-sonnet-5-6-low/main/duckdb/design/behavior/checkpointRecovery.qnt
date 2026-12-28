// @title: Checkpoint, Commit and Crash Recovery
// @hazard: An acknowledged commit is lost because the log is trimmed out of step with the image, when a checkpoint interleaves with new commits and a crash (REQ-2).
// @contracts: duckdb_dbFile
module checkpointRecovery {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import duckdb_dbFile as Db from "../.gen/contract"

  pure val COMMITS = Set("c1", "c2", "c3")

  var file: Db::DbFile
  var epoch: int
  // Process-local knowledge, discarded by a crash.
  var openedAt: int
  var cut: Set[Db::CommitId]
  // What applications have been told is durable.
  var acked: Set[Db::CommitId]
  // The split the last restart reported.
  var restart: { restored: Set[Db::CommitId], applied: Set[Db::CommitId] }
  var lastCall: Call

  pure def commitsOf(log: List[Db::LogRecord]): Set[Db::CommitId] =
    1.to(log.length()).map(i => Db::commitsIn(log[i - 1])).flatten()
  pure def without(log: List[Db::LogRecord], done: Set[Db::CommitId]): List[Db::LogRecord] =
    log.select(e => Db::commitsIn(e).intersect(done) == Set())
  pure def intact(log: List[Db::LogRecord]): bool =
    1.to(log.length()).forall(i => log[i - 1] != Db::LogRecord_Torn)

  def isOpen: bool = openedAt == epoch

  action init = all {
    file' = Db::initial,
    epoch' = 0,
    openedAt' = 0,
    cut' = Set(),
    acked' = Set(),
    restart' = { restored: Set(), applied: Set() },
    lastCall' = NoCall,
  }

  // ---------- engine ----------

  // REQ-2: restart replays the log before any new commit is accepted.
  action reopen: bool = all {
    not(isOpen),
    val outcome = Db::recoverLog(file.log)
    match outcome {
      | Recovery_Refused => all {
          file' = file, openedAt' = openedAt, restart' = restart,
          lastCall' = duckdb_dbFile(Db::recover({ result: Db::Restored_Refused })),
        }
      | Recovery_Replayed(found) => {
          val split = { restored: file.image, applied: found.commits.exclude(file.image) }
          all {
            file' = { ...file, log: file.log.select(e => e != Db::LogRecord_Torn) },
            openedAt' = epoch,
            restart' = split,
            lastCall' = duckdb_dbFile(Db::recover({ result: Db::Restored_Restarted(split) })),
          }
        }
    },
    epoch' = epoch, cut' = cut, acked' = acked,
  }

  action writeAcknowledged(c: Db::CommitId): bool = all {
    isOpen,
    not(c.in(file.image)), not(c.in(commitsOf(file.log))), intact(file.log),
    file' = { ...file, log: file.log.append(Db::LogRecord_Committed({ commit: c })) },
    acked' = acked.union(Set(c)),
    restart' = restart,
    lastCall' = duckdb_dbFile(Db::writeCommit({ c: c, result: Db::Written_Durable })),
    epoch' = epoch, openedAt' = openedAt, cut' = cut,
  }

  // The process dies while writing: the record is left whole, torn or absent.
  action writeInterrupted(c: Db::CommitId, left: int): bool = all {
    isOpen,
    not(c.in(file.image)), not(c.in(commitsOf(file.log))), intact(file.log),
    file' = { ...file, log:
      if (left == 0) file.log
      else if (left == 1) file.log.append(Db::LogRecord_Torn)
      else file.log.append(Db::LogRecord_Committed({ commit: c })) },
    restart' = restart,
    lastCall' = duckdb_dbFile(Db::writeCommit({ c: c, result: Db::Written_Unacknowledged })),
    epoch' = epoch + 1, cut' = Set(), openedAt' = openedAt, acked' = acked,
  }

  // ---------- checkpointer ----------

  action chooseCut: bool = all {
    isOpen,
    cut == Set(),
    commitsOf(file.log) != Set(),
    cut' = commitsOf(file.log),
    file' = file, epoch' = epoch, openedAt' = openedAt, acked' = acked, restart' = restart,
    lastCall' = NoCall,
  }

  // First half of a checkpoint: switch to the new image while the log still holds everything.
  action publishCut: bool = all {
    isOpen,
    cut != Set(),
    not(cut.subseteq(file.image)),
    cut.subseteq(commitsOf(file.log)), intact(file.log),
    file' = { ...file, image: file.image.union(cut) },
    lastCall' = duckdb_dbFile(Db::publishImage({ cut: cut, result: Db::Checkpointed_Published })),
    cut' = cut, epoch' = epoch, openedAt' = openedAt, acked' = acked, restart' = restart,
  }

  // REQ-2: second half, the engine drops only what the image already holds; later commits stay logged.
  action trimPublished: bool = all {
    isOpen,
    intact(file.log),
    val done = commitsOf(file.log).intersect(file.image)
    all {
      done != Set(),
      file' = { ...file, log: without(file.log, done) },
      lastCall' = duckdb_dbFile(Db::trimLog({ done: done })),
    },
    cut' = Set(), epoch' = epoch, openedAt' = openedAt, acked' = acked, restart' = restart,
  }

  // ---------- crash environment ----------

  action crash = all {
    epoch' = epoch + 1,
    cut' = Set(),
    file' = file, openedAt' = openedAt, acked' = acked, restart' = restart,
    lastCall' = NoCall,
  }

  action crashDuringCheckpoint = all {
    isOpen,
    cut != Set(),
    cut.subseteq(commitsOf(file.log)), intact(file.log),
    restart' = restart,
    lastCall' = duckdb_dbFile(Db::publishImage({ cut: cut, result: Db::Checkpointed_Interrupted })),
    epoch' = epoch + 1, cut' = Set(), file' = file, openedAt' = openedAt, acked' = acked,
  }

  // ---------- participants ----------

  pure val participant_engine = Set("reopen", "writeAcknowledged")
  val epoch_engine = epoch
  pure val participant_checkpointer = Set("chooseCut", "publishCut", "trimPublished")
  val epoch_checkpointer = epoch
  pure val participant_crashEnv = Set("crash", "writeInterrupted", "crashDuringCheckpoint")

  action step = {
    nondet c = COMMITS.oneOf()
    nondet left = 0.to(2).oneOf()
    nondet roll = 1.to(4).oneOf()
    any {
      reopen,
      writeAcknowledged(c),
      chooseCut,
      publishCut,
      trimPublished,
      all { roll == 1, writeInterrupted(c, left) },
      all { roll == 1, crash },
      all { roll <= 2, crashDuringCheckpoint },
    }
  }

  // ---------- safety ----------

  // REQ-2: every acknowledged commit is in the image or still in the log.
  val safety = acked.subseteq(file.image.union(commitsOf(file.log)))

  // ---------- reachability witnesses ----------

  // A commit arrives after the cut was chosen and before the log is trimmed.
  val witnessCommitDuringCheckpoint = cut != Set() and not(commitsOf(file.log).subseteq(cut))
  val witnessTornTail = not(intact(file.log))
  // Crash between publish and trim with a later commit, then reopen.
  val witnessReopenedBeforeTrim = epoch > 0 and openedAt == epoch and
    restart.applied != Set() and commitsOf(file.log).intersect(restart.restored) != Set()
  pure val maxSteps_witnessReopenedBeforeTrim = 40
  // A later commit survives publish and trim, then a crash and reopen.
  val witnessReopenedAfterTrim = epoch > 0 and openedAt == epoch and restart.restored != Set() and
    restart.applied != Set() and commitsOf(file.log).intersect(file.image) == Set()
  pure val maxSteps_witnessReopenedAfterTrim = 40
}
