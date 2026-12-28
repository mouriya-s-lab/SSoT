// @title: Reuse of Freed Blocks
// @hazard: A checkpoint frees a block, a later write reuses it, and a transaction that started before the checkpoint reads foreign content (REQ-5).
// @contracts: duckdb_engine_transactions, duckdb_mainFile
module block_reuse {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import duckdb_engine_transactions as Txn from "../.gen/contract"
  import duckdb_mainFile as File from "../.gen/contract"

  pure val READERS = Set("t1", "t2", "t3")
  pure val BLOCKS = Set("b1", "b2", "b3")

  var txn: Txn::Versions
  var file: File::Blocks
  // Blocks each running transaction may still read, fixed when it starts.
  var readable: str -> Set[File::BlockId]
  // Transactions that were running when a block was freed.
  var waitingFor: File::BlockId -> Set[str]
  // Blocks the tables currently consist of, handed over when a checkpoint is published.
  var tableBlocks: Set[File::BlockId]
  var lastCall: Call

  pure def stagedBlocks(s: File::Blocks): Set[File::BlockId] =
    s.spare.keys().filter(b => s.spare.get(b) == File::Reserved_Staged)

  // ---------- contract state transition ----------

  pure def txnAfter(s: Txn::Versions, call: Call): Txn::Versions = match call {
    | duckdb_engine_transactions(op) => match op {
        | openView(a) => { ...s, active: s.active.put(a.result, Txn::Activity_Running({ asOf: s.settled })) }
        | rollback(a) => { ...s, active: s.active.keys().exclude(Set(a.t)).mapBy(t => s.active.get(t)) }
        | _ => s
      }
    | _ => s
  }

  pure def fileAfter(s: File::Blocks, call: Call): File::Blocks = match call {
    | duckdb_mainFile(op) => match op {
        | writeBlock(a) => { ...s, spare: s.spare.put(a.b, File::Reserved_Staged) }
        | publish(a) => {
            val gone = s.image.blocks.exclude(a.im.blocks)
            { image: a.im, spare: s.spare.keys().exclude(a.im.blocks).union(gone)
                .mapBy(b => if (b.in(gone)) File::Reserved_Freed else s.spare.get(b)) }
          }
        | release(a) => { ...s, spare: s.spare.keys().exclude(Set(a.b)).mapBy(b => s.spare.get(b)) }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    txn' = txnAfter(txn, call),
    file' = fileAfter(file, call),
  }

  action init = all {
    txn' = Txn::initial,
    file' = File::initial,
    readable' = Map(),
    waitingFor' = Map(),
    tableBlocks' = Set(),
    lastCall' = NoCall,
  }

  // ---------- readers ----------

  action startReader(t: str): bool = all {
    not(t.in(txn.active.keys())),
    readable' = readable.put(t, tableBlocks),
    waitingFor' = waitingFor, tableBlocks' = tableBlocks,
    commit(duckdb_engine_transactions(Txn::openView({ result: t }))),
  }

  action endReader(t: str): bool = all {
    t.in(txn.active.keys()),
    readable' = readable.keys().exclude(Set(t)).mapBy(r => readable.get(r)),
    waitingFor' = waitingFor, tableBlocks' = tableBlocks,
    commit(duckdb_engine_transactions(Txn::rollback({ t: t }))),
  }

  // ---------- checkpoint ----------

  action stageBlock(b: File::BlockId): bool = all {
    not(b.in(file.image.blocks)),
    not(b.in(file.spare.keys())),
    readable' = readable, waitingFor' = waitingFor, tableBlocks' = tableBlocks,
    commit(duckdb_mainFile(File::writeBlock({ b: b }))),
  }

  // The new checkpoint consists of the freshly written blocks; the blocks it replaces wait for current readers.
  action publishCheckpoint = all {
    stagedBlocks(file) != Set(),
    file.image.generation < 5,
    waitingFor' = file.image.blocks.fold(waitingFor, (acc, b) => acc.put(b, txn.active.keys())),
    readable' = readable, tableBlocks' = stagedBlocks(file),
    commit(duckdb_mainFile(File::publish({ im: {
      generation: file.image.generation + 1, covers: file.image.covers, blocks: stagedBlocks(file) } }))),
  }

  // REQ-5: a freed block becomes writable only when every transaction that preceded the checkpoint has ended.
  action releaseBlock(b: File::BlockId): bool = all {
    b.in(waitingFor.keys()),
    waitingFor.get(b).intersect(txn.active.keys()) == Set(),
    waitingFor' = waitingFor.keys().exclude(Set(b)).mapBy(x => waitingFor.get(x)),
    readable' = readable, tableBlocks' = tableBlocks,
    commit(duckdb_mainFile(File::release({ b: b }))),
  }

  // ---------- participants ----------

  pure val participant_reader = Set("startReader", "endReader")
  pure val participant_checkpointAndRecovery = Set("stageBlock", "publishCheckpoint", "releaseBlock")

  action step = {
    nondet t = READERS.oneOf()
    nondet b = BLOCKS.oneOf()
    any { startReader(t), endReader(t), stageBlock(b), publishCheckpoint, releaseBlock(b) }
  }

  // ---------- safety on observable state ----------

  // REQ-5: no block that a running transaction may still read has been overwritten.
  val readersKeepTheirBlocks = txn.active.keys().forall(t =>
    readable.get(t).intersect(stagedBlocks(file)) == Set())
  val safety = readersKeepTheirBlocks

  // ---------- reachability witnesses ----------

  // A running transaction still reads a block that the published checkpoint no longer contains.
  val witnessOldReaderAfterCheckpoint = txn.active.keys().exists(t =>
    readable.get(t).exists(b => not(b.in(file.image.blocks))))
  // A freed block is overwritten while a transaction that started after the checkpoint is running.
  val witnessReuseBesideNewReader = file.image.generation >= 3 and
    stagedBlocks(file) != Set() and txn.active.keys().exists(t => readable.get(t) != Set())
  pure val maxSteps_witnessReuseBesideNewReader = 40
}
