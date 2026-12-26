// @title: Single-File Checkpoint, Watermark Reclamation & Dual-WAL Crash Recovery
// @hazard: Snapshot observes non-durable commit, premature block reclamation deletes blocks visible to active snapshots, checkpoint wipes corrupt WAL, or dual-WAL recovery fails to recover after mid-checkpoint crash (REQ-14, REQ-17).
// @contracts: duckdb_engine_mvccCoordinator, duckdb_nativeDbStore
module checkpoint_wal_recovery {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import mvcc_visibility as Vis from "../.gen/contract"
  import duckdb_engine_mvccCoordinator as Tx from "../.gen/contract"
  import duckdb_nativeDbStore as Store from "../.gen/contract"

  pure val BLOCKS = Set("b1", "b2", "b3")
  pure val TXS = Set("t1", "t2", "t3")
  pure val CONNS = Set("c1", "c2")

  var txCoord: Tx::TxCoordinatorState
  var nativeDb: Store::NativeStoreState
  // Causal handoff set for an active checkpoint's target block set (empty when idle, cleared on crash).
  var ckptTarget: Set[Store::BlockId]
  // Watermark handoff communicated from MVCC coordinator to storage engine: (activeSnapshotStarts, durableCeiling).
  var mvccWatermark: (Set[Vis::Timestamp], Vis::Timestamp)
  // Causal handoff token set of post-crash epochs awaiting recovery completion.
  var pendingRecoveryEpochs: Set[int]
  var epoch: int
  var lastCall: Call

  pure def isActiveTx(r: Tx::TxRecord): bool = match r {
    | TxRecord_ActiveTx(_) => true
    | _ => false
  }

  pure def isLiveBlock(bs: Store::BlockState): bool = match bs {
    | BlockState_BlockLive(_) => true
    | _ => false
  }

  pure def isCheckpointedBlock(bs: Store::BlockState): bool = match bs {
    | BlockState_BlockLive(bl) => bl == Store::BlockLive_Checkpointed
    | _ => false
  }

  pure def activeStartsOf(s: Tx::TxCoordinatorState): Set[Vis::Timestamp] =
    s.txs.keys().filter(tx => isActiveTx(s.txs.get(tx))).map(tx => match s.txs.get(tx) {
      | TxRecord_ActiveTx(a) => a.snapshot.startTime
      | _ => 0
    })

  pure def persistedCommits(s: Store::NativeStoreState): Set[Store::CommitId] =
    s.checkpointedCommits
      .union(Store::validCommitsInWal(s.primaryWal))
      .union(Store::validCommitsInWal(s.checkpointWal))

  // ---------- contract state transitions ----------

  pure def txAfter(s: Tx::TxCoordinatorState, call: Call): Tx::TxCoordinatorState = match call {
    | duckdb_engine_mvccCoordinator(op) => match op {
        | beginTx(a) => {
            ...s,
            txs: s.txs.put(a.tx, Tx::TxRecord_ActiveTx({
              snapshot: { startTime: s.durableCeiling, durableCeiling: s.durableCeiling },
              peers: Map(a.c -> Tx::PeerRole_Direct),
              rollbackVoted: false,
              boundHandles: Map(),
            })),
          }
        | leaveTx(a) => match s.txs.get(a.tx) {
            | TxRecord_ActiveTx(_) => match a.result {
                | LeaveOutcome_Committed => {
                    ...s,
                    nextCommitTs: s.nextCommitTs + 1,
                    txs: s.txs.put(a.tx, Tx::TxRecord_CommittedTx({ commitTs: s.nextCommitTs + 1 })),
                  }
                | LeaveOutcome_RolledBack => {
                    ...s,
                    txs: s.txs.put(a.tx, Tx::TxRecord_AbortedTx(Tx::AbortedTx_Aborted)),
                  }
                | LeaveOutcome_StillActive => s
              }
            | _ => s
          }
        | advanceDurableCeiling(a) => { ...s, durableCeiling: a.ts }
        | _ => s
      }
    | _ => s
  }

  pure def storeAfter(s: Store::NativeStoreState, call: Call): Store::NativeStoreState = match call {
    | duckdb_nativeDbStore(op) => match op {
        | stageBlock(a) => { ...s, blocks: s.blocks.put(a.b, Store::BlockState_BlockLive(Store::BlockLive_Staged)) }
        | publishCheckpoint(a) => {
            val updated = s.blocks.keys().mapBy(b =>
              if (b.in(a.nextBlocks)) Store::BlockState_BlockLive(Store::BlockLive_Checkpointed)
              else if (isCheckpointedBlock(s.blocks.get(b))) Store::BlockState_BlockPendingReclaim({ freedAt: a.freedAt })
              else s.blocks.get(b)
            )
            {
              blocks: updated,
              checkpointedCommits: s.checkpointedCommits.union(Store::validCommitsInWal(s.primaryWal)),
              primaryWal: s.checkpointWal,
              checkpointWal: List(),
            }
          }
        | reclaimBlocks(a) => {
            val kept = s.blocks.keys().filter(b => match s.blocks.get(b) {
              | BlockState_BlockPendingReclaim(p) => not(Vis::canReclaim(p.freedAt, a.wm))
              | _ => true
            })
            { ...s, blocks: kept.mapBy(b => s.blocks.get(b)) }
          }
        | appendPrimaryWal(a) => { ...s, primaryWal: s.primaryWal.append(a.entry) }
        | appendCheckpointWal(a) => { ...s, checkpointWal: s.checkpointWal.append(a.entry) }
        | recoverDatabase(a) => match a.result {
            | RecoveryOutcome_CorruptReject => s
            | RecoveryOutcome_Recovered => match a.mode {
                | RecoveryMode_ReadWrite => {
                    ...s,
                    checkpointedCommits: s.checkpointedCommits
                      .union(Store::validCommitsInWal(s.primaryWal))
                      .union(Store::validCommitsInWal(s.checkpointWal)),
                    primaryWal: List(),
                    checkpointWal: List(),
                  }
                | RecoveryMode_ReadOnly => s
              }
          }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    txCoord' = txAfter(txCoord, call),
    nativeDb' = storeAfter(nativeDb, call),
  }

  action init = all {
    txCoord' = Tx::initial,
    nativeDb' = Store::initial,
    ckptTarget' = Set(),
    mvccWatermark' = (Set(), 0),
    pendingRecoveryEpochs' = Set(),
    epoch' = 0,
    lastCall' = NoCall,
  }

  // ---------- writer & MVCC snapshot actions ----------

  action openSnapshot(tx: Tx::TxId, c: Tx::ConnId): bool = all {
    not(tx.in(txCoord.txs.keys())),
    val call = duckdb_engine_mvccCoordinator(Tx::beginTx({ tx: tx, c: c }))
    val nextTx = txAfter(txCoord, call)
    all {
      ckptTarget' = ckptTarget,
      mvccWatermark' = (activeStartsOf(nextTx), nextTx.durableCeiling),
      pendingRecoveryEpochs' = pendingRecoveryEpochs,
      epoch' = epoch,
      commit(call),
    }
  }

  action commitTx(tx: Tx::TxId, c: Tx::ConnId): bool = all {
    tx.in(txCoord.txs.keys()),
    isActiveTx(txCoord.txs.get(tx)),
    val ps = match txCoord.txs.get(tx) { | TxRecord_ActiveTx(a) => a.peers | _ => Map() }
    val call = duckdb_engine_mvccCoordinator(Tx::leaveTx({ tx: tx, c: c, vote: Tx::LeaveVote_VoteCommit, result: Tx::LeaveOutcome_Committed }))
    val nextTx = txAfter(txCoord, call)
    all {
      c.in(ps.keys()),
      ckptTarget' = ckptTarget,
      mvccWatermark' = (activeStartsOf(nextTx), nextTx.durableCeiling),
      pendingRecoveryEpochs' = pendingRecoveryEpochs,
      epoch' = epoch,
      commit(call),
    }
  }

  // REQ-14, REQ-17: Append committed write to primary WAL (or checkpoint WAL if checkpoint active).
  action appendWalCommit(tx: Tx::TxId): bool = all {
    tx.in(txCoord.txs.keys()),
    match txCoord.txs.get(tx) { | TxRecord_CommittedTx(_) => true | _ => false },
    not(tx.in(persistedCommits(nativeDb))),
    val entry = { commitId: tx, kind: Store::WalKind_CommitRecord }
    val call = if (ckptTarget == Set()) duckdb_nativeDbStore(Store::appendPrimaryWal({ entry: entry }))
               else duckdb_nativeDbStore(Store::appendCheckpointWal({ entry: entry }))
    all {
      nativeDb.primaryWal.length() < 3,
      nativeDb.checkpointWal.length() < 3,
      ckptTarget' = ckptTarget, mvccWatermark' = mvccWatermark,
      pendingRecoveryEpochs' = pendingRecoveryEpochs, epoch' = epoch,
      commit(call),
    }
  }

  // REQ-14: Advance durable ceiling only after every committed transaction up to nextCommitTs is durably persisted in storage or WAL.
  action markDurable: bool = all {
    txCoord.durableCeiling < txCoord.nextCommitTs,
    txCoord.txs.keys().forall(tx => match txCoord.txs.get(tx) {
      | TxRecord_CommittedTx(_) => tx.in(persistedCommits(nativeDb))
      | _ => true
    }),
    val call = duckdb_engine_mvccCoordinator(Tx::advanceDurableCeiling({ ts: txCoord.nextCommitTs }))
    val nextTx = txAfter(txCoord, call)
    all {
      ckptTarget' = ckptTarget,
      mvccWatermark' = (activeStartsOf(nextTx), nextTx.durableCeiling),
      pendingRecoveryEpochs' = pendingRecoveryEpochs,
      epoch' = epoch,
      commit(call),
    }
  }

  // ---------- checkpointer & deferred block reclamation ----------

  action flushNewBlock(b: Store::BlockId): bool = all {
    not(b.in(nativeDb.blocks.keys())),
    ckptTarget' = ckptTarget, mvccWatermark' = mvccWatermark,
    pendingRecoveryEpochs' = pendingRecoveryEpochs, epoch' = epoch,
    commit(duckdb_nativeDbStore(Store::stageBlock({ b: b }))),
  }

  action startCheckpoint(b: Store::BlockId): bool = all {
    ckptTarget == Set(),
    b.in(nativeDb.blocks.keys()),
    isLiveBlock(nativeDb.blocks.get(b)),
    ckptTarget' = Set(b),
    mvccWatermark' = mvccWatermark,
    pendingRecoveryEpochs' = pendingRecoveryEpochs, epoch' = epoch,
    commit(NoCall),
  }

  // REQ-17: Finish checkpoint only when primaryWal is free of corruption; contract folds primaryWal commits automatically.
  action finishCheckpoint: bool = all {
    ckptTarget != Set(),
    not(Store::walHasCorruption(nativeDb.primaryWal)),
    ckptTarget.forall(b => b.in(nativeDb.blocks.keys()) and isLiveBlock(nativeDb.blocks.get(b))),
    ckptTarget' = Set(),
    mvccWatermark' = mvccWatermark,
    pendingRecoveryEpochs' = pendingRecoveryEpochs, epoch' = epoch,
    commit(duckdb_nativeDbStore(Store::publishCheckpoint({ nextBlocks: ckptTarget, freedAt: mvccWatermark._2 }))),
  }

  // Reclaim superseded blocks strictly below a safe MVCC watermark handed off by MVCC coordinator.
  action reclaimDeferredBlocks(wm: Vis::Timestamp): bool = all {
    Vis::isSafeWatermark(mvccWatermark._1, mvccWatermark._2, wm),
    nativeDb.blocks.keys().exists(b => match nativeDb.blocks.get(b) {
      | BlockState_BlockPendingReclaim(p) => Vis::canReclaim(p.freedAt, wm)
      | _ => false
    }),
    ckptTarget' = ckptTarget, mvccWatermark' = mvccWatermark,
    pendingRecoveryEpochs' = pendingRecoveryEpochs, epoch' = epoch,
    commit(duckdb_nativeDbStore(Store::reclaimBlocks({ activeStarts: mvccWatermark._1, durableCeiling: mvccWatermark._2, wm: wm }))),
  }

  // ---------- crash & WAL fault environment ----------

  // Crash drops in-memory checkpoint progress and posts the new epoch for recovery while preserving both on-disk WALs.
  action crash = all {
    epoch < 2,
    epoch' = epoch + 1,
    ckptTarget' = Set(),
    mvccWatermark' = mvccWatermark,
    pendingRecoveryEpochs' = pendingRecoveryEpochs.union(Set(epoch + 1)),
    commit(NoCall),
  }

  // REQ-17: Partial torn write at WAL tail or corrupt record injected into either primary or checkpoint WAL.
  action injectWalFault(kind: Store::WalKind, onCheckpointWal: bool): bool = all {
    kind != Store::WalKind_CommitRecord,
    if (onCheckpointWal) nativeDb.checkpointWal.length() < 3 else nativeDb.primaryWal.length() < 3,
    val entry = { commitId: "fault", kind: kind }
    val call = if (onCheckpointWal) duckdb_nativeDbStore(Store::appendCheckpointWal({ entry: entry }))
               else duckdb_nativeDbStore(Store::appendPrimaryWal({ entry: entry }))
    all {
      ckptTarget' = ckptTarget, mvccWatermark' = mvccWatermark,
      pendingRecoveryEpochs' = pendingRecoveryEpochs, epoch' = epoch,
      commit(call),
    }
  }

  // ---------- dual-WAL recovery (runs only for unrecovered post-crash epochs when no checkpoint is active) ----------

  // REQ-17: Read-only open verifies corruption and observes both primary and checkpoint WAL prefixes for an unrecovered post-crash epoch.
  action recoverReadOnly: bool = all {
    epoch.in(pendingRecoveryEpochs),
    ckptTarget == Set(),
    val bad = Store::walHasCorruption(nativeDb.primaryWal) or Store::walHasCorruption(nativeDb.checkpointWal)
    val res = if (bad) Store::RecoveryOutcome_CorruptReject else Store::RecoveryOutcome_Recovered
    all {
      ckptTarget' = ckptTarget, mvccWatermark' = mvccWatermark,
      pendingRecoveryEpochs' = pendingRecoveryEpochs, epoch' = epoch,
      commit(duckdb_nativeDbStore(Store::recoverDatabase({ mode: Store::RecoveryMode_ReadOnly, result: res }))),
    }
  }

  // REQ-17: Read-write recovery consumes the pending post-crash epoch once clean recovery folds both WALs into checkpointed commits.
  action recoverReadWrite: bool = all {
    epoch.in(pendingRecoveryEpochs),
    ckptTarget == Set(),
    val bad = Store::walHasCorruption(nativeDb.primaryWal) or Store::walHasCorruption(nativeDb.checkpointWal)
    val res = if (bad) Store::RecoveryOutcome_CorruptReject else Store::RecoveryOutcome_Recovered
    all {
      ckptTarget' = ckptTarget, mvccWatermark' = mvccWatermark,
      pendingRecoveryEpochs' = if (res == Store::RecoveryOutcome_Recovered) pendingRecoveryEpochs.exclude(Set(epoch)) else pendingRecoveryEpochs,
      epoch' = epoch,
      commit(duckdb_nativeDbStore(Store::recoverDatabase({ mode: Store::RecoveryMode_ReadWrite, result: res }))),
    }
  }

  // ---------- participants ----------

  pure val participant_txWriter = Set("openSnapshot", "commitTx", "appendWalCommit", "markDurable")
  pure val participant_checkpointer = Set("flushNewBlock", "startCheckpoint", "finishCheckpoint", "reclaimDeferredBlocks")
  val epoch_checkpointer = epoch
  pure val participant_crashEnv = Set("crash", "injectWalFault")
  pure val participant_recovery = Set("recoverReadOnly", "recoverReadWrite")

  action step = {
    nondet b = BLOCKS.oneOf()
    nondet tx = TXS.oneOf()
    nondet c = CONNS.oneOf()
    nondet wm = Set(0, 1, 2, 3).oneOf()
    nondet faultKind = Set(Store::WalKind_TornTail, Store::WalKind_CorruptRecord).oneOf()
    nondet onCkptWal = Set(true, false).oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      openSnapshot(tx, c),
      commitTx(tx, c),
      appendWalCommit(tx),
      markDurable,
      flushNewBlock(b),
      startCheckpoint(b),
      finishCheckpoint,
      reclaimDeferredBlocks(wm),
      recoverReadOnly,
      recoverReadWrite,
      all { roll == 1, crash },
      all { roll == 2, injectWalFault(faultKind, onCkptWal) },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-14: Every committed transaction visible within durableCeiling is durably persisted in storage or WAL.
  val durableCommitsPersisted =
    txCoord.txs.keys().forall(tx => match txCoord.txs.get(tx) {
      | TxRecord_CommittedTx(c) =>
          c.commitTs <= txCoord.durableCeiling implies tx.in(persistedCommits(nativeDb))
      | _ => true
    })

  // Cross-contract: block reclamation watermark passed to nativeDbStore is safe relative to live MVCC snapshots.
  val reclamationRespectsActiveSnapshots =
    match lastCall {
      | duckdb_nativeDbStore(op) => match op {
          | reclaimBlocks(a) =>
              Vis::isSafeWatermark(activeStartsOf(txCoord), txCoord.durableCeiling, a.wm)
          | _ => true
        }
      | _ => true
    }

  val safety = durableCommitsPersisted and reclamationRespectsActiveSnapshots

  // ---------- reachability witnesses ----------

  // Crash occurred mid-checkpoint: ckptTarget was cleared (empty) while both primaryWal and checkpointWal hold committed records.
  val witnessCrashMidCheckpointDualWal =
    epoch.in(pendingRecoveryEpochs) and
    ckptTarget == Set() and
    nativeDb.primaryWal.length() > 0 and
    nativeDb.primaryWal[0].kind == Store::WalKind_CommitRecord and
    nativeDb.checkpointWal.length() > 0 and
    nativeDb.checkpointWal[0].kind == Store::WalKind_CommitRecord
  pure val maxSteps_witnessCrashMidCheckpointDualWal = 50

  // REQ-17: Read-only open recovers cleanly after mid-checkpoint crash with both WALs holding committed records.
  val witnessReadOnlyRecoversDualWal =
    lastCall == duckdb_nativeDbStore(Store::recoverDatabase({ mode: Store::RecoveryMode_ReadOnly, result: Store::RecoveryOutcome_Recovered })) and
    nativeDb.primaryWal.length() > 0 and
    nativeDb.primaryWal[0].kind == Store::WalKind_CommitRecord and
    nativeDb.checkpointWal.length() > 0 and
    nativeDb.checkpointWal[0].kind == Store::WalKind_CommitRecord
  pure val maxSteps_witnessReadOnlyRecoversDualWal = 80

  // REQ-17: Post-crash read-write recovery consumes the pending recovery epoch and folds WAL commits into checkpointedCommits.
  val witnessReadWriteRecovers =
    lastCall == duckdb_nativeDbStore(Store::recoverDatabase({ mode: Store::RecoveryMode_ReadWrite, result: Store::RecoveryOutcome_Recovered })) and
    nativeDb.checkpointedCommits != Set() and
    not(epoch.in(pendingRecoveryEpochs))
  pure val maxSteps_witnessReadWriteRecovers = 55

  // REQ-17: Corrupt record before torn tail in either WAL is explicitly rejected.
  val witnessCorruptWalRejected =
    match lastCall {
      | duckdb_nativeDbStore(op) => match op {
          | recoverDatabase(a) => a.result == Store::RecoveryOutcome_CorruptReject
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessCorruptWalRejected = 55

  // Superseded checkpoint block reclaimed while an active snapshot exists and watermark respects it.
  val witnessDeferredBlockReclaimed =
    activeStartsOf(txCoord) != Set() and
    match lastCall {
      | duckdb_nativeDbStore(op) => match op {
          | reclaimBlocks(_) => true
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessDeferredBlockReclaimed = 55
}
