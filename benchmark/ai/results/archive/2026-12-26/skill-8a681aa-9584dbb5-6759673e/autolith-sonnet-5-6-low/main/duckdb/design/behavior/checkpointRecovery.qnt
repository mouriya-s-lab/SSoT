// @title: Checkpoint and Crash Recovery
// @hazard: A crash around a checkpoint or a restart loses or doubles an acknowledged commit.
// @contracts: duckdb.engine.durability, duckdb.engine.checkpoint
module checkpointRecovery {
  import contract.* from "../.gen/contract"
  import commit_log as CL from "../.gen/contract"
  import duckdb_engine_durability as Wal from "../.gen/contract"
  import duckdb_engine_checkpoint as Ck from "../.gen/contract"

  pure val COMMITS = Set("c1", "c2", "c3")
  pure val BLOCKS = Set("b1", "b2", "b3")
  pure val READER = "reader"

  var wal: Wal::Log
  var space: Ck::Space
  var acked: Set[str]
  var used: Set[str]
  var epoch: int
  var servingEpoch: int
  // Causal tokens held in process memory.
  var unsynced: Set[str]
  var staging: Set[List[str]]
  var written: Set[(List[str], str)]
  var toRetire: Set[List[str]]
  var toResync: Set[int]
  var lastCall: Call

  def serving: bool = servingEpoch == epoch
  def elemsOf(l: List[str]): Set[str] = l.foldl(Set(), (s, x) => s.union(Set(x)))
  def durableLogged: Set[str] = wal.records.indices()
    .filter(i => i < wal.synced and wal.records[i].health == CL::Health_Whole)
    .map(i => wal.records[i].id)
  def logOrder: List[str] = wal.records.foldl(List(), (acc, r) =>
    if (r.health == CL::Health_Whole and not(r.id.in(elemsOf(space.root.folded)))) acc.append(r.id) else acc)
  def pinned: Set[str] = space.pins.keys().fold(Set(), (s, k) => s.union(space.pins.get(k)))

  action keepProcess = all {
    unsynced' = unsynced, staging' = staging, written' = written, toRetire' = toRetire, toResync' = toResync,
  }

  action init = all {
    wal' = Wal::initial, space' = Ck::initial, acked' = Set(), used' = Set(),
    epoch' = 0, servingEpoch' = 0,
    unsynced' = Set(), staging' = Set(), written' = Set(), toRetire' = Set(), toResync' = Set(),
    lastCall' = NoCall,
  }

  action logAppend(c: str): bool = all {
    toResync' = toResync,
    serving, not(c.in(used)),
    used' = used.union(Set(c)),
    wal' = { ...wal, records: wal.records.append({ id: c, health: CL::Health_Whole }) },
    unsynced' = unsynced.union(Set(c)),
    lastCall' = duckdb_engine_durability(Wal::logCommit({ c: c })),
    space' = space, acked' = acked, epoch' = epoch, servingEpoch' = servingEpoch,
    staging' = staging, written' = written, toRetire' = toRetire,
  }

  // REQ-1: a commit is acknowledged only after a successful sync.
  action syncOk = all {
    toResync' = toResync,
    serving, unsynced != Set(),
    wal' = { ...wal, synced: wal.records.length() },
    acked' = acked.union(unsynced),
    unsynced' = Set(),
    lastCall' = duckdb_engine_durability(Wal::sync({ result: Wal::Sync_Result_Synced })),
    space' = space, used' = used, epoch' = epoch, servingEpoch' = servingEpoch,
    staging' = staging, written' = written, toRetire' = toRetire,
  }

  // A failed sync acknowledges nothing and the database stops serving.
  action syncFail = all {
    toResync' = Set(),
    serving, unsynced != Set(),
    lastCall' = duckdb_engine_durability(Wal::sync({ result: Wal::Sync_Result_Failed })),
    servingEpoch' = -1,
    unsynced' = Set(), staging' = Set(), written' = Set(), toRetire' = Set(),
    wal' = wal, space' = space, acked' = acked, used' = used, epoch' = epoch,
  }

  action startCheckpoint = all {
    toResync' = toResync,
    serving, unsynced == Set(), staging == Set(), written == Set(), toRetire == Set(),
    logOrder.length() > 0,
    staging' = Set(space.root.folded.concat(logOrder)),
    lastCall' = NoCall,
    wal' = wal, space' = space, acked' = acked, used' = used, epoch' = epoch, servingEpoch' = servingEpoch,
    unsynced' = unsynced, written' = written, toRetire' = toRetire,
  }

  action writeBlock(folded: List[str], b: str): bool = all {
    toResync' = toResync,
    serving, folded.in(staging),
    not(b.in(space.root.blocks.union(pinned).union(space.staged))),
    space' = { ...space, staged: space.staged.union(Set(b)) },
    staging' = staging.exclude(Set(folded)),
    written' = written.union(Set((folded, b))),
    lastCall' = duckdb_engine_checkpoint(Ck::write({ b: b, result: Ck::Write_Result_Written })),
    wal' = wal, acked' = acked, used' = used, epoch' = epoch, servingEpoch' = servingEpoch,
    unsynced' = unsynced, toRetire' = toRetire,
  }

  action switchImage(folded: List[str]): bool = all {
    toResync' = toResync,
    serving,
    written.exists(p => p._1 == folded),
    space' = { ...space, root: { folded: folded, blocks: space.staged }, staged: Set() },
    written' = written.filter(p => p._1 != folded),
    toRetire' = toRetire.union(Set(folded)),
    lastCall' = duckdb_engine_checkpoint(Ck::publish({ folded: folded, keep: Set() })),
    wal' = wal, acked' = acked, used' = used, epoch' = epoch, servingEpoch' = servingEpoch,
    unsynced' = unsynced, staging' = staging,
  }

  action retireLog(folded: List[str]): bool = all {
    toResync' = toResync,
    serving, folded.in(toRetire), unsynced == Set(),
    val gone = elemsOf(folded)
    val kept = wal.records.foldl(List(), (acc, r) =>
      if (r.health == CL::Health_Whole and r.id.in(gone)) acc else acc.append(r))
    wal' = { records: kept, synced: wal.synced - (wal.records.length() - kept.length()) },
    toRetire' = toRetire.exclude(Set(folded)),
    lastCall' = duckdb_engine_durability(Wal::retire({ folded: folded })),
    space' = space, acked' = acked, used' = used, epoch' = epoch, servingEpoch' = servingEpoch,
    unsynced' = unsynced, staging' = staging, written' = written,
  }

  action pinReader = all {
    serving, not(READER.in(space.pins.keys())),
    space' = { ...space, pins: space.pins.put(READER, space.root.blocks) },
    lastCall' = duckdb_engine_checkpoint(Ck::pin({ who: READER })),
    wal' = wal, acked' = acked, used' = used, epoch' = epoch, servingEpoch' = servingEpoch, keepProcess,
  }

  action releaseReader = all {
    serving, READER.in(space.pins.keys()),
    space' = { ...space, pins: space.pins.keys().exclude(Set(READER)).mapBy(k => space.pins.get(k)) },
    lastCall' = duckdb_engine_checkpoint(Ck::release({ who: READER })),
    wal' = wal, acked' = acked, used' = used, epoch' = epoch, servingEpoch' = servingEpoch, keepProcess,
  }

  // Process or power loss at any point, with any part of the unsynced tail surviving.
  action powerLoss(n: int, torn: bool): bool = all {
    toResync' = Set(),
    n >= wal.synced, n <= wal.records.length(), torn implies n < wal.records.length(),
    val prefix = range(0, n).foldl(List(), (acc, i) => acc.append(wal.records[i]))
    val after = if (torn) prefix.append({ id: wal.records[n].id, health: CL::Health_Torn }) else prefix
    wal' = { records: after, synced: n },
    lastCall' = duckdb_engine_durability(Wal::crash),
    epoch' = epoch + 1,
    unsynced' = Set(), staging' = Set(), written' = Set(), toRetire' = Set(),
    space' = space, acked' = acked, used' = used, servingEpoch' = servingEpoch,
  }

  action freeSpace = all {
    not(serving),
    space.staged != Set() or space.pins != Map(),
    space' = { ...space, staged: Set(), pins: Map() },
    lastCall' = duckdb_engine_checkpoint(Ck::restart),
    wal' = wal, acked' = acked, used' = used, epoch' = epoch, servingEpoch' = servingEpoch, keepProcess,
  }

  // REQ-1: restart reads the folded commits and the log.
  action restartEngine = all {
    not(serving), not(epoch.in(toResync)), space.staged == Set(), space.pins == Map(),
    val r = CL::recover(space.root.folded, wal.records)
    val clean = wal.records.select(x => x.health != CL::Health_Torn)
    all {
      wal' = if (r == CL::Recovery_Corrupt) wal else { records: clean, synced: wal.synced },
      lastCall' = duckdb_engine_durability(Wal::replay({ folded: space.root.folded, result: r })),
      toResync' = if (r == CL::Recovery_Corrupt) Set() else Set(epoch),
    },
    space' = space, acked' = acked, used' = used, epoch' = epoch, servingEpoch' = servingEpoch,
    unsynced' = unsynced, staging' = staging, written' = written, toRetire' = toRetire,
  }

  // REQ-1: recovered records are synced before the engine serves them.
  action resync = all {
    not(serving), epoch.in(toResync),
    wal' = { ...wal, synced: wal.records.length() },
    lastCall' = duckdb_engine_durability(Wal::sync({ result: Wal::Sync_Result_Synced })),
    servingEpoch' = epoch, toResync' = Set(),
    space' = space, acked' = acked, used' = used, epoch' = epoch,
    unsynced' = unsynced, staging' = staging, written' = written, toRetire' = toRetire,
  }

  action step = {
    nondet c = COMMITS.oneOf()
    nondet b = BLOCKS.oneOf()
    nondet n = 0.to(3).oneOf()
    nondet torn = Set(true, false).oneOf()
    nondet folded = staging.union(written.map(p => p._1)).union(toRetire).union(Set(List())).oneOf()
    nondet roll = 1.to(6).oneOf()
    any {
      logAppend(c), syncOk, startCheckpoint, writeBlock(folded, b), switchImage(folded), retireLog(folded),
      pinReader, releaseReader, freeSpace, restartEngine, resync,
      all { roll == 1, syncFail },
      all { roll <= 2, epoch < 2, powerLoss(n, torn) },
    }
  }

  pure val participant_client = Set("logAppend")
  pure val participant_engine = Set("syncOk", "syncFail", "startCheckpoint", "writeBlock", "switchImage", "retireLog",
    "pinReader", "releaseReader", "freeSpace", "restartEngine", "resync")
  val epoch_engine = epoch
  pure val participant_crashEnv = Set("powerLoss")

  def recoveredCommits: List[str] = match CL::recover(space.root.folded, wal.records) {
    | Recovery_Corrupt => List()
    | Recovery_Recovered(x) => x.commits
  }

  // REQ-1: every acknowledged commit is folded or durably logged, so any restart finds it.
  val ackedSurvive = acked.subseteq(elemsOf(space.root.folded).union(durableLogged))
  val crashesNeverCorrupt = CL::recover(space.root.folded, wal.records) != CL::Recovery_Corrupt
  val noCommitTwice = elemsOf(recoveredCommits).size() == recoveredCommits.length()
  val safety = ackedSurvive and crashesNeverCorrupt and noCommitTwice

  val witnessFoldedStillLogged = epoch > 0 and serving and acked.exists(c => c.in(elemsOf(space.root.folded)) and c.in(durableLogged))
  pure val maxSteps_witnessFoldedStillLogged = 40
  val witnessTornTail = epoch > 0 and wal.records.indices().exists(i => wal.records[i].health == CL::Health_Torn)
  val witnessTwoCommitsFolded = space.root.folded.length() >= 2 and wal.records.length() == 0 and epoch > 0
  pure val maxSteps_witnessTwoCommitsFolded = 50
  val witnessReaderKeepsOldImage = not(pinned.subseteq(space.root.blocks)) and space.staged != Set()
  pure val maxSteps_witnessReaderKeepsOldImage = 60
}
