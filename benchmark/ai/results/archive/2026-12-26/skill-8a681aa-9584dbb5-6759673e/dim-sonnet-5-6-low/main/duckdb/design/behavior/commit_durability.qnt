// @title: Acknowledged Commit Durability across Checkpoint and Crash
// @hazard: A commit acknowledged to the caller is lost after a crash, because it is acknowledged before its log entry is complete, a concurrent checkpoint drops its log entry or recovery discards content other than an incomplete tail.
// @contracts: duckdb_engine_durability
module commit_durability {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import duckdb_engine_durability as Dur from "../.gen/contract"

  pure val TXS = Set("t1", "t2", "t3")

  var disk: Dur::Storage
  var running: bool
  var toLog: Set[Dur::TxId]
  var toAck: Set[Dur::TxId]
  var acked: Set[Dur::TxId]
  var droppedTails: Set[Dur::TxId]
  var lastCall: Call

  def loggedTx: Set[Dur::TxId] = disk.log.foldl(Set(), (acc, e) => match e {
    | Entry_Complete(c) => acc.union(Set(c.tx))
    | Entry_Damaged(_) => acc
    | Entry_Torn(_) => acc
  })
  def present: Set[Dur::TxId] = disk.log.foldl(disk.image, (acc, e) => match e {
    | Entry_Complete(c) => acc.union(Set(c.tx))
    | Entry_Damaged(d) => acc.union(Set(d.tx))
    | Entry_Torn(t) => acc.union(Set(t.tx))
  })
  def damaged: bool = disk.log.indices().exists(i => match disk.log[i] {
    | Entry_Damaged(_) => true
    | _ => false
  })

  pure def entryTx(e: Dur::Entry): str = match e {
    | Entry_Complete(c) => c.tx
    | Entry_Damaged(d) => d.tx
    | Entry_Torn(t) => t.tx
  }
  pure def isTorn(e: Dur::Entry): bool = match e {
    | Entry_Torn(_) => true
    | _ => false
  }

  // ---------- contract state transition ----------

  pure def diskAfter(s: Dur::Storage, call: Call): Dur::Storage = match call {
    | duckdb_engine_durability(op) => match op {
        | logCommit(a) => { ...s, log: s.log.append(Dur::Entry_Complete({ tx: a.t })) }
        | tearAppend(a) => { ...s, log: s.log.append(Dur::Entry_Torn({ tx: a.t })) }
        | damageEntry(a) => { ...s, log: s.log.indices().fold(s.log, (l, i) =>
            if (l[i] == Dur::Entry_Complete({ tx: a.t })) l.replaceAt(i, Dur::Entry_Damaged({ tx: a.t })) else l) }
        | beginCheckpoint => { ...s, staged: Some(s.log.foldl(s.image, (acc, e) => match e {
            | Entry_Complete(c) => acc.union(Set(c.tx))
            | _ => acc
          })) }
        | publishCheckpoint(_) => match s.staged {
            | Some(st) => { ...s, image: st, staged: Nil, log: s.log.select(e => not(entryTx(e).in(st))) }
            | Nil => s
          }
        | recover(a) => match a.result {
            | OpenResult_Corrupt => { ...s, staged: Nil }
            | OpenResult_Opened => { ...s, staged: Nil, log: s.log.select(e => not(isTorn(e))) }
          }
        | canOpen(_) => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    disk' = diskAfter(disk, call),
  }

  action init = all {
    disk' = Dur::initial,
    running' = true,
    toLog' = Set(), toAck' = Set(), acked' = Set(), droppedTails' = Set(),
    lastCall' = NoCall,
  }

  // ---------- committer ----------

  action requestCommit(t: Dur::TxId): bool = all {
    running,
    not(t.in(present)),
    not(t.in(toLog)),
    // A transaction identity is never reused, even after its torn append was discarded.
    not(t.in(droppedTails)),
    toLog' = toLog.union(Set(t)),
    running' = running, toAck' = toAck, acked' = acked, droppedTails' = droppedTails,
    commit(NoCall),
  }

  action appendLog(t: Dur::TxId): bool = all {
    running,
    t.in(toLog),
    toLog' = toLog.exclude(Set(t)),
    toAck' = toAck.union(Set(t)),
    running' = running, acked' = acked, droppedTails' = droppedTails,
    commit(duckdb_engine_durability(Dur::logCommit({ t: t }))),
  }

  // REQ-3: success is reported only after the log entry is complete.
  action acknowledge(t: Dur::TxId): bool = all {
    running,
    t.in(toAck),
    toAck' = toAck.exclude(Set(t)),
    acked' = acked.union(Set(t)), droppedTails' = droppedTails,
    running' = running, toLog' = toLog,
    commit(NoCall),
  }

  // ---------- checkpointer ----------

  action startCheckpoint = all {
    running,
    disk.staged == Nil,
    not(damaged),
    running' = running, toLog' = toLog, toAck' = toAck, acked' = acked, droppedTails' = droppedTails,
    commit(duckdb_engine_durability(Dur::beginCheckpoint)),
  }

  action finishCheckpoint = all {
    running,
    disk.staged != Nil,
    running' = running, toLog' = toLog, toAck' = toAck, acked' = acked, droppedTails' = droppedTails,
    commit(duckdb_engine_durability(Dur::publishCheckpoint({ writer: disk.format }))),
  }

  // ---------- crash, damage and restart ----------

  action crash = all {
    running,
    running' = false,
    toLog' = Set(), toAck' = Set(), acked' = acked, droppedTails' = droppedTails,
    commit(NoCall),
  }

  action crashMidAppend(t: Dur::TxId): bool = all {
    running,
    t.in(toLog),
    running' = false,
    toLog' = Set(), toAck' = Set(), acked' = acked, droppedTails' = droppedTails,
    commit(duckdb_engine_durability(Dur::tearAppend({ t: t }))),
  }

  action damageStorage(t: Dur::TxId): bool = all {
    not(running),
    t.in(loggedTx),
    running' = running, toLog' = toLog, toAck' = toAck, acked' = acked, droppedTails' = droppedTails,
    commit(duckdb_engine_durability(Dur::damageEntry({ t: t }))),
  }

  action restart = all {
    not(running),
    val res = if (damaged) Dur::OpenResult_Corrupt else Dur::OpenResult_Opened
    all {
      running' = not(damaged),
      toLog' = toLog, toAck' = toAck, acked' = acked,
      droppedTails' = if (damaged) droppedTails
        else droppedTails.union(disk.log.foldl(Set(), (acc, e) => if (isTorn(e)) acc.union(Set(entryTx(e))) else acc)),
      commit(duckdb_engine_durability(Dur::recover({ result: res }))),
    }
  }

  action step = {
    nondet t = TXS.oneOf()
    any {
      requestCommit(t), appendLog(t), acknowledge(t),
      startCheckpoint, finishCheckpoint,
      crash, crashMidAppend(t), damageStorage(t), restart,
    }
  }

  pure val participant_committer = Set("requestCommit", "appendLog", "acknowledge")
  pure val participant_checkpointer = Set("startCheckpoint", "finishCheckpoint")
  pure val participant_crashEnv = Set("crash", "crashMidAppend", "damageStorage", "restart")

  // ---------- properties ----------

  // REQ-3: an acknowledged commit is never discarded; while the database is open it is readable.
  val ackedNeverDiscarded = acked.subseteq(present)
  // REQ-3: a successful open exposes every acknowledged commit.
  val ackedReadableWhenOpen = running implies acked.subseteq(disk.image.union(loggedTx))
  // REQ-3: recovery discards only appends that were never acknowledged.
  val onlyUnackedTailsDropped = droppedTails.intersect(acked) == Set()
  val safety = ackedNeverDiscarded and ackedReadableWhenOpen and onlyUnackedTailsDropped

  // A commit logged while the checkpoint ran is still only in the log right after publication.
  val witnessCommitSurvivedPublish = match lastCall {
    | duckdb_engine_durability(op) => match op {
        | publishCheckpoint(_) => acked.exists(t => not(t.in(disk.image)))
        | _ => false
      }
    | _ => false
  }
  // The database reopened after dropping a torn tail while holding acknowledged commits.
  val witnessReopenedAfterTornTail = running and droppedTails != Set() and acked != Set()
  val witnessDamagedAcked = not(running) and damaged and acked != Set()
  pure val maxSteps_witnessCommitSurvivedPublish = 40
  pure val maxSteps_witnessReopenedAfterTornTail = 40
  pure val maxSteps_witnessDamagedAcked = 40
}
