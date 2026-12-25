// @title: Attached Database Invalidation, Detach Drain & Shared Transactions
// @hazard: In-flight transaction binds or commits on an invalidated handle, or a detached DB closes while active transaction references remain (REQ-9, REQ-10, REQ-11, REQ-12, REQ-13).
// @contracts: duckdb_engine_sessionAndAttach, duckdb_engine_mvccCoordinator
module attach_lifecycle {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import duckdb_engine_sessionAndAttach as Session from "../.gen/contract"
  import duckdb_engine_mvccCoordinator as Tx from "../.gen/contract"

  pure val ALIASES = Set("main", "aux")
  pure val HANDLES = Set("h1", "h2", "h3")
  pure val FILES = Set("f1", "f2", "f3")
  pure val TXS = Set("t1", "t2")
  pure val CONNS = Set("c1", "c2", "c3")

  var session: Session::AttachRegistry
  var txCoord: Tx::TxCoordinatorState
  // Causal handoff tracking which active transaction holds a pin reference on which handle.
  var heldRefs: Set[(Tx::TxId, Session::DbHandle)]
  var lastCall: Call

  pure def withoutMap(m: str -> a, k: str): str -> a =
    m.keys().exclude(Set(k)).mapBy(j => m.get(j))

  pure def handleFileOf(hs: Session::HandleState): Opt[Session::FilePath] = match hs {
    | HandleState_AttachedLive(x) => Some(x.filePath)
    | HandleState_AttachedInvalidated(x) => Some(x.filePath)
    | HandleState_DetachingDraining(x) => Some(x.filePath)
    | HandleState_DetachingInvalidated(x) => Some(x.filePath)
    | HandleState_HandleClosed(_) => Nil
  }

  pure def handleRefsOf(hs: Session::HandleState): Set[Session::RefId] = match hs {
    | HandleState_AttachedLive(x) => x.refs
    | HandleState_AttachedInvalidated(x) => x.refs
    | HandleState_DetachingDraining(x) => x.refs
    | HandleState_DetachingInvalidated(x) => x.refs
    | HandleState_HandleClosed(_) => Set()
  }

  pure def handleKindOf(hs: Session::HandleState): Opt[Session::DbKind] = match hs {
    | HandleState_AttachedLive(x) => Some(x.kind)
    | HandleState_AttachedInvalidated(x) => Some(x.kind)
    | _ => Nil
  }

  pure def isLiveHandle(hs: Session::HandleState): bool = match hs {
    | HandleState_AttachedLive(_) => true
    | _ => false
  }

  pure def isInvalidatedHandle(hs: Session::HandleState): bool = match hs {
    | HandleState_AttachedInvalidated(_) => true
    | HandleState_DetachingInvalidated(_) => true
    | _ => false
  }

  pure def isAttachedHandle(hs: Session::HandleState): bool = match hs {
    | HandleState_AttachedLive(_) => true
    | HandleState_AttachedInvalidated(_) => true
    | _ => false
  }

  pure def isDrainingHandle(hs: Session::HandleState): bool = match hs {
    | HandleState_DetachingDraining(_) => true
    | HandleState_DetachingInvalidated(_) => true
    | _ => false
  }

  pure def isClosedHandle(hs: Session::HandleState): bool = match hs {
    | HandleState_HandleClosed(_) => true
    | _ => false
  }

  pure def isActiveTx(r: Tx::TxRecord): bool = match r {
    | TxRecord_ActiveTx(_) => true
    | _ => false
  }

  pure def peersOf(r: Tx::TxRecord): Tx::ConnId -> Tx::PeerRole = match r {
    | TxRecord_ActiveTx(a) => a.peers
    | _ => Map()
  }

  pure def boundOf(r: Tx::TxRecord): Session::DbAlias -> Session::DbHandle = match r {
    | TxRecord_ActiveTx(a) => a.boundHandles
    | _ => Map()
  }

  // ---------- contract state transitions ----------

  pure def sessionAfter(s: Session::AttachRegistry, call: Call): Session::AttachRegistry = match call {
    | duckdb_engine_sessionAndAttach(op) => match op {
        | attachDb(a) => match a.result {
            | AttachResult_Attached => {
                ...s,
                defaultAlias: match s.defaultAlias { | Nil => Some(a.alias) | Some(d) => Some(d) },
                attached: s.attached.put(a.alias, a.h),
                handles: s.handles.put(a.h, Session::HandleState_AttachedLive({ kind: a.kind, filePath: a.path, refs: Set() })),
              }
            | _ => s
          }
        | acquireRef(a) => match s.handles.get(a.h) {
            | HandleState_AttachedLive(x) => {
                ...s,
                handles: s.handles.put(a.h, Session::HandleState_AttachedLive({ ...x, refs: x.refs.union(Set(a.r)) })),
              }
            | _ => s
          }
        | releaseRef(a) => match s.handles.get(a.h) {
            | HandleState_AttachedLive(x) => {
                ...s,
                handles: s.handles.put(a.h, Session::HandleState_AttachedLive({ ...x, refs: x.refs.exclude(Set(a.r)) })),
              }
            | HandleState_AttachedInvalidated(x) => {
                ...s,
                handles: s.handles.put(a.h, Session::HandleState_AttachedInvalidated({ ...x, refs: x.refs.exclude(Set(a.r)) })),
              }
            | HandleState_DetachingDraining(x) => {
                ...s,
                handles: s.handles.put(a.h, Session::HandleState_DetachingDraining({ ...x, refs: x.refs.exclude(Set(a.r)) })),
              }
            | HandleState_DetachingInvalidated(x) => {
                ...s,
                handles: s.handles.put(a.h, Session::HandleState_DetachingInvalidated({ ...x, refs: x.refs.exclude(Set(a.r)) })),
              }
            | HandleState_HandleClosed(_) => s
          }
        | reportFatalError(a) => match s.handles.get(a.h) {
            | HandleState_AttachedLive(x) => {
                ...s,
                instanceInvalidated: s.instanceInvalidated or Session::escalatesToInstance(x.kind, a.err),
                handles: s.handles.put(a.h, Session::HandleState_AttachedInvalidated({ kind: x.kind, filePath: x.filePath, origError: a.code, refs: x.refs })),
              }
            | HandleState_AttachedInvalidated(x) => {
                ...s,
                instanceInvalidated: s.instanceInvalidated or Session::escalatesToInstance(x.kind, a.err),
              }
            | _ => s
          }
        | detachDb(a) => match a.result {
            | DetachResult_Detached => {
                val h = s.attached.get(a.alias)
                val hs = s.handles.get(h)
                val fp = match handleFileOf(hs) { | Some(f) => f | Nil => "" }
                val nextHs = if (isInvalidatedHandle(hs))
                               Session::HandleState_DetachingInvalidated({ filePath: fp, refs: handleRefsOf(hs) })
                             else
                               Session::HandleState_DetachingDraining({ filePath: fp, refs: handleRefsOf(hs) })
                {
                  ...s,
                  attached: withoutMap(s.attached, a.alias),
                  handles: s.handles.put(h, nextHs),
                }
              }
            | _ => s
          }
        | closeDrained(a) => {
            ...s,
            handles: s.handles.put(a.h, Session::HandleState_HandleClosed(Session::HandleClosed_Closed)),
          }
      }
    | _ => s
  }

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
        | joinTx(a) => match s.txs.get(a.tx) {
            | TxRecord_ActiveTx(cur) => {
                ...s,
                txs: s.txs.put(a.tx, Tx::TxRecord_ActiveTx({ ...cur, peers: cur.peers.put(a.c, Tx::PeerRole_Direct) })),
              }
            | _ => s
          }
        | inheritTx(a) => match s.txs.get(a.tx) {
            | TxRecord_ActiveTx(cur) => {
                ...s,
                txs: s.txs.put(a.tx, Tx::TxRecord_ActiveTx({ ...cur, peers: cur.peers.put(a.c, Tx::PeerRole_Inherited) })),
              }
            | _ => s
          }
        | bindDbAlias(a) => match a.result {
            | BindOutcome_Bound => match s.txs.get(a.tx) {
                | TxRecord_ActiveTx(cur) => {
                    ...s,
                    txs: s.txs.put(a.tx, Tx::TxRecord_ActiveTx({ ...cur, boundHandles: cur.boundHandles.put(a.alias, a.h) })),
                  }
                | _ => s
              }
            | BindOutcome_AliasHandleConflict => s
          }
        | leaveTx(a) => match s.txs.get(a.tx) {
            | TxRecord_ActiveTx(cur) => {
                val remPs = withoutMap(cur.peers, a.c)
                val nextRv = cur.rollbackVoted or (a.vote == Tx::LeaveVote_VoteRollback)
                match a.result {
                  | LeaveOutcome_StillActive => {
                      val role = cur.peers.get(a.c)
                      val rvOut = if (role == Tx::PeerRole_Inherited) cur.rollbackVoted else nextRv
                      { ...s, txs: s.txs.put(a.tx, Tx::TxRecord_ActiveTx({ ...cur, peers: remPs, rollbackVoted: rvOut })) }
                    }
                  | LeaveOutcome_RolledBack => {
                      ...s,
                      txs: s.txs.put(a.tx, Tx::TxRecord_AbortedTx(Tx::AbortedTx_Aborted)),
                    }
                  | LeaveOutcome_Committed => {
                      ...s,
                      nextCommitTs: s.nextCommitTs + 1,
                      txs: s.txs.put(a.tx, Tx::TxRecord_CommittedTx({ commitTs: s.nextCommitTs + 1 })),
                    }
                }
              }
            | _ => s
          }
        | advanceDurableCeiling(a) => { ...s, durableCeiling: a.ts }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    session' = sessionAfter(session, call),
    txCoord' = txAfter(txCoord, call),
  }

  action init = all {
    session' = Session::initial,
    txCoord' = Tx::initial,
    heldRefs' = Set(),
    lastCall' = NoCall,
  }

  // ---------- session & attach actions ----------

  // REQ-10, REQ-11: Initial default database is non-detachable; subsequent attachments are detachable unless already bound.
  action attachDatabase(alias: Session::DbAlias, h: Session::DbHandle, path: Session::FilePath): bool = all {
    not(h.in(session.handles.keys())),
    val kind = if (session.defaultAlias == Nil) Session::DbKind_NonDetachable else Session::DbKind_Detachable
    val dupFile = session.handles.keys().exists(eh => handleFileOf(session.handles.get(eh)) == Some(path))
    val res = if (session.instanceInvalidated) Session::AttachResult_InstanceInvalid
              else if (alias.in(session.attached.keys())) Session::AttachResult_AliasInUse
              else if (dupFile) Session::AttachResult_DuplicateFile
              else Session::AttachResult_Attached
    all {
      heldRefs' = heldRefs,
      commit(duckdb_engine_sessionAndAttach(Session::attachDb({ alias: alias, h: h, kind: kind, path: path, result: res }))),
    }
  }

  // REQ-10: Detach database by alias; default and non-detachable databases are refused, detachable databases enter draining.
  action detachDatabase(alias: Session::DbAlias): bool = all {
    val isDef = match session.defaultAlias { | Some(d) => d == alias | Nil => false }
    val isNonDet = alias.in(session.attached.keys()) and
      handleKindOf(session.handles.get(session.attached.get(alias))) == Some(Session::DbKind_NonDetachable)
    val res = if (not(alias.in(session.attached.keys()))) Session::DetachResult_UnknownAlias
              else if (isDef or isNonDet) Session::DetachResult_RefusedNonDetachable
              else Session::DetachResult_Detached
    all {
      heldRefs' = heldRefs,
      commit(duckdb_engine_sessionAndAttach(Session::detachDb({ alias: alias, result: res }))),
    }
  }

  // Close a detached database only after all transaction references have drained.
  action closeDetached(h: Session::DbHandle): bool = all {
    h.in(session.handles.keys()),
    isDrainingHandle(session.handles.get(h)),
    handleRefsOf(session.handles.get(h)) == Set(),
    heldRefs' = heldRefs,
    commit(duckdb_engine_sessionAndAttach(Session::closeDrained({ h: h }))),
  }

  // ---------- transaction & reference actions ----------

  action startTx(tx: Tx::TxId, c: Tx::ConnId): bool = all {
    not(tx.in(txCoord.txs.keys())),
    not(session.instanceInvalidated),
    heldRefs' = heldRefs,
    commit(duckdb_engine_mvccCoordinator(Tx::beginTx({ tx: tx, c: c }))),
  }

  action joinSharedTx(tx: Tx::TxId, c: Tx::ConnId): bool = all {
    tx.in(txCoord.txs.keys()),
    isActiveTx(txCoord.txs.get(tx)),
    not(c.in(peersOf(txCoord.txs.get(tx)).keys())),
    heldRefs' = heldRefs,
    commit(duckdb_engine_mvccCoordinator(Tx::joinTx({ tx: tx, c: c }))),
  }

  // REQ-13: Attach an inheriting connection to an active transaction.
  action addInheritedTx(tx: Tx::TxId, c: Tx::ConnId): bool = all {
    tx.in(txCoord.txs.keys()),
    isActiveTx(txCoord.txs.get(tx)),
    not(c.in(peersOf(txCoord.txs.get(tx)).keys())),
    heldRefs' = heldRefs,
    commit(duckdb_engine_mvccCoordinator(Tx::inheritTx({ tx: tx, c: c }))),
  }

  // REQ-9: Acquire handle reference for an active transaction on a live handle.
  action pinHandleForTx(tx: Tx::TxId, h: Session::DbHandle): bool = all {
    tx.in(txCoord.txs.keys()),
    isActiveTx(txCoord.txs.get(tx)),
    not(session.instanceInvalidated),
    h.in(session.handles.keys()),
    isLiveHandle(session.handles.get(h)),
    not((tx, h).in(heldRefs)),
    not(tx.in(handleRefsOf(session.handles.get(h)))),
    heldRefs' = heldRefs.union(Set((tx, h))),
    commit(duckdb_engine_sessionAndAttach(Session::acquireRef({ h: h, r: tx }))),
  }

  // REQ-9, REQ-12: Bind alias inside an active transaction only when handle is pinned and live; conflicts if alias was previously bound to another handle.
  action bindAliasInTx(tx: Tx::TxId, alias: Session::DbAlias): bool = all {
    tx.in(txCoord.txs.keys()),
    isActiveTx(txCoord.txs.get(tx)),
    not(session.instanceInvalidated),
    alias.in(session.attached.keys()),
    val h = session.attached.get(alias)
    val bh = boundOf(txCoord.txs.get(tx))
    val res = if (alias.in(bh.keys()) and bh.get(alias) != h) Tx::BindOutcome_AliasHandleConflict
              else Tx::BindOutcome_Bound
    all {
      res == Tx::BindOutcome_AliasHandleConflict or (tx, h).in(heldRefs),
      isLiveHandle(session.handles.get(h)),
      heldRefs' = heldRefs,
      commit(duckdb_engine_mvccCoordinator(Tx::bindDbAlias({ tx: tx, alias: alias, h: h, result: res }))),
    }
  }

  // Release a transaction's handle reference only once the transaction is no longer active (so boundHandles stay pinned while active).
  action unpinHandleFromTx(tx: Tx::TxId, h: Session::DbHandle): bool = all {
    (tx, h).in(heldRefs),
    not(isActiveTx(txCoord.txs.get(tx))),
    h.in(session.handles.keys()),
    tx.in(handleRefsOf(session.handles.get(h))),
    heldRefs' = heldRefs.exclude(Set((tx, h))),
    commit(duckdb_engine_sessionAndAttach(Session::releaseRef({ h: h, r: tx }))),
  }

  // REQ-9, REQ-13: Participant leaves shared/inherited tx; any invalidated pinned handle (even if detached into DetachingInvalidated) forces rollback, while healthy DetachingDraining handles may commit.
  action participantLeaveTx(tx: Tx::TxId, c: Tx::ConnId, vote: Tx::LeaveVote): bool = all {
    tx.in(txCoord.txs.keys()),
    isActiveTx(txCoord.txs.get(tx)),
    val rec = txCoord.txs.get(tx)
    val ps = peersOf(rec)
    all {
      c.in(ps.keys()),
      val role = ps.get(c)
      val remPs = withoutMap(ps, c)
      val hasDirect = remPs.keys().exists(k => remPs.get(k) == Tx::PeerRole_Direct)
      val hasInherited = remPs.keys().exists(k => remPs.get(k) == Tx::PeerRole_Inherited)
      val curRv = match rec { | TxRecord_ActiveTx(a) => a.rollbackVoted | _ => false }
      val pinnedInvalid = heldRefs.exists(p => p._1 == tx and isInvalidatedHandle(session.handles.get(p._2)))
      val effVote = if (role == Tx::PeerRole_Direct and (session.instanceInvalidated or pinnedInvalid)) Tx::LeaveVote_VoteRollback else vote
      val effNextRv = curRv or (effVote == Tx::LeaveVote_VoteRollback)
      val res = if (role == Tx::PeerRole_Inherited) Tx::LeaveOutcome_StillActive
                else if (hasDirect) Tx::LeaveOutcome_StillActive
                else if (hasInherited or effNextRv) Tx::LeaveOutcome_RolledBack
                else Tx::LeaveOutcome_Committed
      all {
        heldRefs' = heldRefs,
        commit(duckdb_engine_mvccCoordinator(Tx::leaveTx({ tx: tx, c: c, vote: effVote, result: res }))),
      }
    }
  }

  // ---------- fault injection environment ----------

  // REQ-9: Fatal error on an attached handle triggers per-DB or instance invalidation per escalatesToInstance.
  action injectFatalError(h: Session::DbHandle, err: Session::FatalKind): bool = all {
    h.in(session.handles.keys()),
    isAttachedHandle(session.handles.get(h)),
    heldRefs' = heldRefs,
    commit(duckdb_engine_sessionAndAttach(Session::reportFatalError({ h: h, err: err, code: "E_FATAL" }))),
  }

  // ---------- participants ----------

  pure val participant_sessionClient = Set("attachDatabase", "detachDatabase", "closeDetached")
  pure val participant_txCoordinator = Set("startTx", "joinSharedTx", "addInheritedTx", "pinHandleForTx", "bindAliasInTx", "unpinHandleFromTx", "participantLeaveTx")
  pure val participant_faultEnv = Set("injectFatalError")

  action step = {
    nondet alias = ALIASES.oneOf()
    nondet h = HANDLES.oneOf()
    nondet path = FILES.oneOf()
    nondet tx = TXS.oneOf()
    nondet c = CONNS.oneOf()
    nondet vote = Set(Tx::LeaveVote_VoteCommit, Tx::LeaveVote_VoteRollback).oneOf()
    nondet err = Set(Session::FatalKind_CommitFatal, Session::FatalKind_ExecFatal).oneOf()
    nondet roll = 1.to(6).oneOf()
    any {
      attachDatabase(alias, h, path),
      detachDatabase(alias),
      closeDetached(h),
      startTx(tx, c),
      joinSharedTx(tx, c),
      addInheritedTx(tx, c),
      pinHandleForTx(tx, h),
      bindAliasInTx(tx, alias),
      unpinHandleFromTx(tx, h),
      participantLeaveTx(tx, c, vote),
      all { roll == 1, injectFatalError(h, err) },
    }
  }

  // ---------- safety on observable state ----------

  // Cross-contract: neither heldRefs nor any active tx's boundHandles ever references a closed handle.
  val noClosedHandleHeldOrBound =
    heldRefs.forall(p => p._2.in(session.handles.keys()) and not(isClosedHandle(session.handles.get(p._2)))) and
    txCoord.txs.keys().forall(tx => match txCoord.txs.get(tx) {
      | TxRecord_ActiveTx(a) =>
          a.boundHandles.keys().forall(al =>
            val bh = a.boundHandles.get(al)
            (tx, bh).in(heldRefs) and not(isClosedHandle(session.handles.get(bh))))
      | _ => true
    })

  // REQ-9: Binding an alias inside a transaction succeeds only on a live pinned handle in a valid instance.
  val bindOnlyLiveHandle = match lastCall {
    | duckdb_engine_mvccCoordinator(op) => match op {
        | bindDbAlias(a) => a.result == Tx::BindOutcome_Bound implies
            (not(session.instanceInvalidated) and isLiveHandle(session.handles.get(a.h)))
        | _ => true
      }
    | _ => true
  }

  // REQ-9: A transaction commits only when the instance is valid and none of its pinned handles is invalidated (even after detach).
  val commitRequiresValidHandles = match lastCall {
    | duckdb_engine_mvccCoordinator(op) => match op {
        | leaveTx(a) => a.result == Tx::LeaveOutcome_Committed implies (
            not(session.instanceInvalidated) and
            not(heldRefs.exists(p => p._1 == a.tx and isInvalidatedHandle(session.handles.get(p._2)))))
        | _ => true
      }
    | _ => true
  }

  val safety = noClosedHandleHeldOrBound and bindOnlyLiveHandle and commitRequiresValidHandles

  // ---------- reachability witnesses ----------

  val witnessDetachDrainClose =
    session.handles.keys().exists(h => isClosedHandle(session.handles.get(h)))
  pure val maxSteps_witnessDetachDrainClose = 35

  // REQ-9: Detachable commit-time fatal error invalidates only that DB while instance stays valid.
  val witnessCommitFatalIsolated =
    not(session.instanceInvalidated) and
    match lastCall {
      | duckdb_engine_sessionAndAttach(op) => match op {
          | reportFatalError(a) =>
              a.err == Session::FatalKind_CommitFatal and
              handleKindOf(session.handles.get(a.h)) == Some(Session::DbKind_Detachable)
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessCommitFatalIsolated = 40

  // REQ-9: Execution-time fatal error on a detachable DB (stays isolated under per_db_scope, escalates under commit_only_scope).
  val witnessExecFatalOnDetachable =
    match lastCall {
      | duckdb_engine_sessionAndAttach(op) => match op {
          | reportFatalError(a) =>
              a.err == Session::FatalKind_ExecFatal and
              handleKindOf(session.handles.get(a.h)) == Some(Session::DbKind_Detachable) and
              session.instanceInvalidated == Session::escalatesToInstance(Session::DbKind_Detachable, Session::FatalKind_ExecFatal)
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessExecFatalOnDetachable = 40

  // REQ-13: Active transaction holds an inheriting connection alongside a direct peer.
  val witnessInheritedPeerJoined =
    txCoord.txs.keys().exists(tx => match txCoord.txs.get(tx) {
      | TxRecord_ActiveTx(a) => a.peers.keys().exists(c => a.peers.get(c) == Tx::PeerRole_Inherited)
      | _ => false
    })
  pure val maxSteps_witnessInheritedPeerJoined = 30

  // REQ-13: Direct peer voting commit still results in rollback (forced by remaining inherited peer or prior rollback vote).
  val witnessVoteCommitForcedRollback =
    match lastCall {
      | duckdb_engine_mvccCoordinator(op) => match op {
          | leaveTx(a) => a.vote == Tx::LeaveVote_VoteCommit and a.result == Tx::LeaveOutcome_RolledBack
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessVoteCommitForcedRollback = 40

  // REQ-12: Alias conflict detected when same alias reattaches to a different handle during an active tx.
  val witnessReattachAliasConflict =
    match lastCall {
      | duckdb_engine_mvccCoordinator(op) => match op {
          | bindDbAlias(a) => a.result == Tx::BindOutcome_AliasHandleConflict
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessReattachAliasConflict = 55

  // REQ-9: Active transaction pinned to an invalidated handle is forced to roll back on leave.
  val witnessInvalidatedHandleForcesRollback =
    match lastCall {
      | duckdb_engine_mvccCoordinator(op) => match op {
          | leaveTx(a) =>
              a.result == Tx::LeaveOutcome_RolledBack and
              heldRefs.exists(p => p._1 == a.tx and isInvalidatedHandle(session.handles.get(p._2)))
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessInvalidatedHandleForcesRollback = 50

  // Detached handle stays in draining state while an active transaction still pins a reference.
  val witnessDetachDrainingWithActiveRef =
    session.handles.keys().exists(h =>
      isDrainingHandle(session.handles.get(h)) and handleRefsOf(session.handles.get(h)) != Set())
  pure val maxSteps_witnessDetachDrainingWithActiveRef = 40
}
