// @title: Lakehouse Ambiguous Remote Commit, Branch Termination & Safe File Cleanup
// @hazard: Ambiguous remote commit failure causes duplicate re-execution or deletion of published physical files, ended branch accepts subsequent commits, or concurrent cleanup deletes files referenced by active branches, tags, or in-flight writes (REQ-5, REQ-18, REQ-19, REQ-20).
// @contracts: duckdb_lakehouseStore
module lakehouse_commit_cleanup {
  import contract.* from "../.gen/contract"
  import duckdb_lakehouseStore as Lake from "../.gen/contract"

  pure val BRANCHES = Set("main", "feat")
  pure val SNAPS = Set(1, 2, 3, 4)
  pure val FILES = Set("p1", "p2", "p3")
  pure val COMMITS = Set("cm1", "cm2", "cm3")
  pure val TAGS = Set("tg1")

  var lake: Lake::LakehouseState
  // Writer-local staged files not yet sent to catalog.
  var stagedFiles: Set[Lake::FileId]
  // In-flight remote commits over the network (survives lost reply).
  var inflightCommits: Set[(Lake::ClientCommitId, Lake::BranchId, Lake::SnapId, Lake::FileId)]
  // Writer-local ambiguous writes after lost reply; writer keeps files until probed NotPublished.
  var ambiguousWrites: Set[(Lake::ClientCommitId, Lake::BranchId, Lake::SnapId, Lake::FileId)]
  // Writer-local files confirmed unpublished (explicitly rejected or probed NotPublished) awaiting writer cleanup.
  var confirmedUnpublished: Set[Lake::FileId]
  // Shared catalog/storage active-write lease set announced by writers so remote maintainer spares in-flight files without reading writer-private state.
  var announcedInflight: Set[Lake::FileId]
  var lastCall: Call

  pure def withoutIntMap(m: int -> a, k: int): int -> a =
    m.keys().exclude(Set(k)).mapBy(j => m.get(j))

  pure def statusReaches(bs: Lake::BranchStatus, b: Lake::BranchId, s: Lake::SnapId): bool = match bs {
    | BranchStatus_ActiveBranch(ab) => Lake::isSnapReachable(ab.lineage, b, s)
    | BranchStatus_BranchEnded(_) => false
  }

  pure def isActiveBranch(bs: Lake::BranchStatus): bool = match bs {
    | BranchStatus_ActiveBranch(_) => true
    | _ => false
  }

  pure def snapIsProtected(b: Lake::BranchId, s: Lake::SnapId, brs: Lake::BranchId -> Lake::BranchStatus, tgs: Lake::TagId -> Lake::TagEntry): bool =
    brs.keys().exists(k => statusReaches(brs.get(k), b, s)) or
    tgs.keys().exists(tk => not(tgs.get(tk).expired) and tgs.get(tk).branchId == b and tgs.get(tk).snapId == s)

  // ---------- contract state transition ----------

  pure def lakeAfter(s: Lake::LakehouseState, call: Call): Lake::LakehouseState = match call {
    | duckdb_lakehouseStore(op) => match op {
        | writePhysicalFile(a) => { ...s, storedFiles: s.storedFiles.union(Set(a.f)) }
        | createBranch(a) => {
            ...s,
            branches: s.branches.put(a.b, Lake::BranchStatus_ActiveBranch({ headSnap: a.initSnap, lineage: a.lineage })),
            snapshots: if (a.initSnap.in(s.snapshots.keys())) s.snapshots
                       else s.snapshots.put(a.initSnap, { branchId: a.b, files: Set() }),
          }
        | commitMetadata(a) => match a.result {
            | LakeCommitResult_Committed => match s.branches.get(a.b) {
                | BranchStatus_ActiveBranch(ab) => {
                    ...s,
                    branches: s.branches.put(a.b, Lake::BranchStatus_ActiveBranch({
                      headSnap: a.newSnap,
                      lineage: ab.lineage.put(a.b, a.newSnap),
                    })),
                    snapshots: s.snapshots.put(a.newSnap, { branchId: a.b, files: a.files }),
                    publishedCommits: s.publishedCommits.union(Set(a.cid)),
                  }
                | _ => s
              }
            | _ => s
          }
        | probeCommitPublished(_) => s
        | endBranch(a) => { ...s, branches: s.branches.put(a.b, Lake::BranchStatus_BranchEnded(Lake::BranchEnded_Ended)) }
        | createTag(a) => { ...s, tags: s.tags.put(a.t, { branchId: a.b, snapId: a.s, expired: false }) }
        | expireTag(a) => { ...s, tags: s.tags.put(a.t, { ...s.tags.get(a.t), expired: true }) }
        | expireSnapshot(a) => match a.result {
            | MaintenanceResult_Cleaned => { ...s, snapshots: withoutIntMap(s.snapshots, a.s) }
            | MaintenanceResult_Protected => s
          }
        | cleanupOrphanFile(a) => match a.result {
            | MaintenanceResult_Cleaned => { ...s, storedFiles: s.storedFiles.exclude(Set(a.f)) }
            | MaintenanceResult_Protected => s
          }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    lake' = lakeAfter(lake, call),
  }

  action init = all {
    lake' = Lake::initial,
    stagedFiles' = Set(),
    inflightCommits' = Set(),
    ambiguousWrites' = Set(),
    confirmedUnpublished' = Set(),
    announcedInflight' = Set(),
    lastCall' = NoCall,
  }

  // ---------- branch & tag administration ----------

  action initMainBranch: bool = all {
    not("main".in(lake.branches.keys())),
    stagedFiles' = stagedFiles, inflightCommits' = inflightCommits,
    ambiguousWrites' = ambiguousWrites, confirmedUnpublished' = confirmedUnpublished,
    announcedInflight' = announcedInflight,
    commit(duckdb_lakehouseStore(Lake::createBranch({
      b: "main",
      initSnap: 0,
      lineage: Map("main" -> 0),
    }))),
  }

  action forkFeatureBranch: bool = all {
    "main".in(lake.branches.keys()),
    not("feat".in(lake.branches.keys())),
    isActiveBranch(lake.branches.get("main")),
    val mainHead = match lake.branches.get("main") { | BranchStatus_ActiveBranch(ab) => ab.headSnap | _ => 0 }
    all {
      stagedFiles' = stagedFiles, inflightCommits' = inflightCommits,
      ambiguousWrites' = ambiguousWrites, confirmedUnpublished' = confirmedUnpublished,
      announcedInflight' = announcedInflight,
      commit(duckdb_lakehouseStore(Lake::createBranch({
        b: "feat",
        initSnap: mainHead,
        lineage: Map("main" -> mainHead, "feat" -> mainHead),
      }))),
    }
  }

  action pinTag(t: Lake::TagId, s: Lake::SnapId): bool = all {
    not(t.in(lake.tags.keys())),
    s.in(lake.snapshots.keys()),
    val b = lake.snapshots.get(s).branchId
    all {
      b.in(lake.branches.keys()),
      isActiveBranch(lake.branches.get(b)),
      stagedFiles' = stagedFiles, inflightCommits' = inflightCommits,
      ambiguousWrites' = ambiguousWrites, confirmedUnpublished' = confirmedUnpublished,
      announcedInflight' = announcedInflight,
      commit(duckdb_lakehouseStore(Lake::createTag({ t: t, b: b, s: s }))),
    }
  }

  action expirePinTag(t: Lake::TagId): bool = all {
    t.in(lake.tags.keys()),
    not(lake.tags.get(t).expired),
    stagedFiles' = stagedFiles, inflightCommits' = inflightCommits,
    ambiguousWrites' = ambiguousWrites, confirmedUnpublished' = confirmedUnpublished,
    announcedInflight' = announcedInflight,
    commit(duckdb_lakehouseStore(Lake::expireTag({ t: t }))),
  }

  // REQ-20: Terminate feature branch; subsequent requests on it fail closed.
  action terminateFeatureBranch: bool = all {
    "feat".in(lake.branches.keys()),
    isActiveBranch(lake.branches.get("feat")),
    stagedFiles' = stagedFiles, inflightCommits' = inflightCommits,
    ambiguousWrites' = ambiguousWrites, confirmedUnpublished' = confirmedUnpublished,
    announcedInflight' = announcedInflight,
    commit(duckdb_lakehouseStore(Lake::endBranch({ b: "feat" }))),
  }

  // ---------- writer actions ----------

  action writeDataFile(f: Lake::FileId): bool = all {
    not(f.in(lake.storedFiles)),
    not(f.in(announcedInflight)),
    not(f.in(confirmedUnpublished)),
    stagedFiles' = stagedFiles.union(Set(f)),
    inflightCommits' = inflightCommits,
    ambiguousWrites' = ambiguousWrites,
    confirmedUnpublished' = confirmedUnpublished,
    announcedInflight' = announcedInflight.union(Set(f)),
    commit(duckdb_lakehouseStore(Lake::writePhysicalFile({ f: f }))),
  }

  action sendRemoteCommit(cid: Lake::ClientCommitId, b: Lake::BranchId, newSnap: Lake::SnapId, f: Lake::FileId): bool = all {
    f.in(stagedFiles),
    b.in(lake.branches.keys()),
    not(cid.in(lake.publishedCommits)),
    not(newSnap.in(lake.snapshots.keys())),
    not(inflightCommits.exists(p => p._1 == cid or p._3 == newSnap or p._4 == f)),
    not(ambiguousWrites.exists(p => p._1 == cid or p._4 == f)),
    stagedFiles' = stagedFiles.exclude(Set(f)),
    inflightCommits' = inflightCommits.union(Set((cid, b, newSnap, f))),
    ambiguousWrites' = ambiguousWrites,
    confirmedUnpublished' = confirmedUnpublished,
    announcedInflight' = announcedInflight,
    commit(NoCall),
  }

  // REQ-19: After an ambiguous IO error, probe catalog before deciding whether to keep or clean up the written file.
  action probeAmbiguous(cid: Lake::ClientCommitId, b: Lake::BranchId, s: Lake::SnapId, f: Lake::FileId): bool = all {
    (cid, b, s, f).in(ambiguousWrites),
    val res = if (cid.in(lake.publishedCommits)) Lake::ProbeResult_FoundPublished else Lake::ProbeResult_NotPublished
    all {
      stagedFiles' = stagedFiles,
      inflightCommits' = inflightCommits,
      ambiguousWrites' = ambiguousWrites.exclude(Set((cid, b, s, f))),
      confirmedUnpublished' = if (res == Lake::ProbeResult_NotPublished) confirmedUnpublished.union(Set(f)) else confirmedUnpublished,
      announcedInflight' = announcedInflight.exclude(Set(f)),
      commit(duckdb_lakehouseStore(Lake::probeCommitPublished({ cid: cid, result: res }))),
    }
  }

  // REQ-18: Client retry of an already-published ambiguous commit returns AlreadyPublished without re-running it.
  action retryPublishedCommit(cid: Lake::ClientCommitId, b: Lake::BranchId, s: Lake::SnapId, f: Lake::FileId): bool = all {
    (cid, b, s, f).in(ambiguousWrites),
    cid.in(lake.publishedCommits),
    stagedFiles' = stagedFiles,
    inflightCommits' = inflightCommits,
    ambiguousWrites' = ambiguousWrites.exclude(Set((cid, b, s, f))),
    confirmedUnpublished' = confirmedUnpublished,
    announcedInflight' = announcedInflight.exclude(Set(f)),
    commit(duckdb_lakehouseStore(Lake::commitMetadata({ cid: cid, b: b, newSnap: s, files: Set(f), result: Lake::LakeCommitResult_AlreadyPublished }))),
  }

  // REQ-19: Writer cleans up only files confirmed unpublished (explicitly rejected or probed NotPublished).
  action writerCleanupFailedFile(f: Lake::FileId): bool = all {
    f.in(confirmedUnpublished),
    f.in(lake.storedFiles),
    val referenced = lake.snapshots.keys().exists(s => f.in(lake.snapshots.get(s).files))
    val res = if (referenced) Lake::MaintenanceResult_Protected else Lake::MaintenanceResult_Cleaned
    all {
      stagedFiles' = stagedFiles,
      inflightCommits' = inflightCommits,
      ambiguousWrites' = ambiguousWrites,
      confirmedUnpublished' = confirmedUnpublished.exclude(Set(f)),
      announcedInflight' = announcedInflight.exclude(Set(f)),
      commit(duckdb_lakehouseStore(Lake::cleanupOrphanFile({ f: f, inflightFiles: Set(), result: res }))),
    }
  }

  // ---------- remote catalog delivery (normal reply, conflict, or lost reply) ----------

  // REQ-18, REQ-19, REQ-20: Catalog processes commit; network may return reply or drop reply (leaving writer ambiguous).
  action deliverRemoteCommit(cid: Lake::ClientCommitId, b: Lake::BranchId, newSnap: Lake::SnapId, f: Lake::FileId, conflict: bool, dropReply: bool): bool = all {
    (cid, b, newSnap, f).in(inflightCommits),
    f.in(lake.storedFiles),
    not(newSnap.in(lake.snapshots.keys())),
    val already = cid.in(lake.publishedCommits)
    val ended = not(b.in(lake.branches.keys())) or not(isActiveBranch(lake.branches.get(b)))
    val canCommit = not(already) and not(ended) and
      match lake.branches.get(b) { | BranchStatus_ActiveBranch(ab) => newSnap > ab.headSnap | _ => false }
    val res = if (already) Lake::LakeCommitResult_AlreadyPublished
              else if (ended) Lake::LakeCommitResult_BranchEnded
              else if (conflict or not(canCommit)) Lake::LakeCommitResult_ConflictRejected
              else Lake::LakeCommitResult_Committed
    val isLost = dropReply and (res == Lake::LakeCommitResult_Committed or res == Lake::LakeCommitResult_ConflictRejected)
    all {
      stagedFiles' = stagedFiles,
      inflightCommits' = inflightCommits.exclude(Set((cid, b, newSnap, f))),
      ambiguousWrites' = if (isLost) ambiguousWrites.union(Set((cid, b, newSnap, f))) else ambiguousWrites,
      confirmedUnpublished' = if (not(isLost) and (res == Lake::LakeCommitResult_ConflictRejected or res == Lake::LakeCommitResult_BranchEnded))
                                confirmedUnpublished.union(Set(f))
                              else confirmedUnpublished,
      announcedInflight' = if (not(isLost) and res == Lake::LakeCommitResult_Committed) announcedInflight.exclude(Set(f))
                           else announcedInflight,
      commit(duckdb_lakehouseStore(Lake::commitMetadata({ cid: cid, b: b, newSnap: newSnap, files: Set(f), result: res }))),
    }
  }

  // ---------- maintenance (snapshot expiration & orphan cleanup using only catalog + announcedInflight) ----------

  // REQ-5: Expire snapshot only if unreachable from all active branches and unexpired tags.
  action runExpireSnapshot(s: Lake::SnapId): bool = all {
    s.in(lake.snapshots.keys()),
    val b = lake.snapshots.get(s).branchId
    val res = if (snapIsProtected(b, s, lake.branches, lake.tags)) Lake::MaintenanceResult_Protected
              else Lake::MaintenanceResult_Cleaned
    all {
      stagedFiles' = stagedFiles, inflightCommits' = inflightCommits,
      ambiguousWrites' = ambiguousWrites, confirmedUnpublished' = confirmedUnpublished,
      announcedInflight' = announcedInflight,
      commit(duckdb_lakehouseStore(Lake::expireSnapshot({ s: s, result: res }))),
    }
  }

  // REQ-5, REQ-19: Remote maintainer cleans only files neither referenced by live snapshots nor in announcedInflight.
  action runOrphanCleanup(f: Lake::FileId): bool = all {
    f.in(lake.storedFiles),
    val referenced = lake.snapshots.keys().exists(s => f.in(lake.snapshots.get(s).files))
    val res = if (f.in(announcedInflight) or referenced) Lake::MaintenanceResult_Protected
              else Lake::MaintenanceResult_Cleaned
    all {
      stagedFiles' = stagedFiles, inflightCommits' = inflightCommits,
      ambiguousWrites' = ambiguousWrites, confirmedUnpublished' = confirmedUnpublished,
      announcedInflight' = announcedInflight,
      commit(duckdb_lakehouseStore(Lake::cleanupOrphanFile({ f: f, inflightFiles: announcedInflight, result: res }))),
    }
  }

  // ---------- participants ----------

  pure val participant_branchAdmin = Set("initMainBranch", "forkFeatureBranch", "pinTag", "expirePinTag", "terminateFeatureBranch")
  pure val participant_lakeWriter = Set("writeDataFile", "sendRemoteCommit", "probeAmbiguous", "retryPublishedCommit", "writerCleanupFailedFile")
  pure val participant_remoteNet = Set("deliverRemoteCommit")
  pure val participant_maintainer = Set("runExpireSnapshot", "runOrphanCleanup")

  action step = {
    nondet b = BRANCHES.oneOf()
    nondet s = SNAPS.oneOf()
    nondet f = FILES.oneOf()
    nondet cid = COMMITS.oneOf()
    nondet t = TAGS.oneOf()
    nondet conflict = Set(true, false).oneOf()
    nondet dropReply = Set(true, false).oneOf()
    nondet req = inflightCommits.union(Set(("", "", -1, ""))).oneOf()
    nondet amb = ambiguousWrites.union(Set(("", "", -1, ""))).oneOf()
    nondet roll = 1.to(6).oneOf()
    any {
      initMainBranch,
      forkFeatureBranch,
      pinTag(t, s),
      expirePinTag(t),
      writeDataFile(f),
      sendRemoteCommit(cid, b, s, f),
      deliverRemoteCommit(req._1, req._2, req._3, req._4, conflict, dropReply),
      probeAmbiguous(amb._1, amb._2, amb._3, amb._4),
      retryPublishedCommit(amb._1, amb._2, amb._3, amb._4),
      writerCleanupFailedFile(f),
      runExpireSnapshot(s),
      runOrphanCleanup(f),
      all { roll == 1, terminateFeatureBranch },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-19: Client keeps all staged, in-flight, and ambiguous-IO files intact in storedFiles.
  val ambiguousAndStagedFilesPreserved =
    stagedFiles.subseteq(lake.storedFiles) and
    inflightCommits.forall(p => p._4.in(lake.storedFiles)) and
    ambiguousWrites.forall(p => p._4.in(lake.storedFiles))

  // REQ-19: No file marked confirmedUnpublished is referenced by any live published snapshot.
  val confirmedUnpublishedNeverLive =
    confirmedUnpublished.forall(f => not(lake.snapshots.keys().exists(s => f.in(lake.snapshots.get(s).files))))

  // REQ-20: A commit succeeds only on an active branch (ended branches never accept commits).
  val endedBranchNeverCommits =
    match lastCall {
      | duckdb_lakehouseStore(op) => match op {
          | commitMetadata(a) => a.result == Lake::LakeCommitResult_Committed implies isActiveBranch(lake.branches.get(a.b))
          | _ => true
        }
      | _ => true
    }

  val safety = ambiguousAndStagedFilesPreserved and confirmedUnpublishedNeverLive and endedBranchNeverCommits

  // ---------- reachability witnesses ----------

  // REQ-19: Lost reply after publication is probed as FoundPublished and its file stays intact.
  val witnessLostReplyProbedPublished =
    match lastCall {
      | duckdb_lakehouseStore(op) => match op {
          | probeCommitPublished(a) => a.result == Lake::ProbeResult_FoundPublished
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessLostReplyProbedPublished = 40

  // REQ-18: Retrying an already-published commit returns AlreadyPublished without re-running.
  val witnessAlreadyPublishedRejected =
    match lastCall {
      | duckdb_lakehouseStore(op) => match op {
          | commitMetadata(a) => a.result == Lake::LakeCommitResult_AlreadyPublished
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessAlreadyPublishedRejected = 45

  // REQ-19: Writer removes a file only after confirming it was not published.
  val witnessConfirmedUnpublishedCleaned =
    match lastCall {
      | duckdb_lakehouseStore(op) => match op {
          | cleanupOrphanFile(a) => a.result == Lake::MaintenanceResult_Cleaned and a.inflightFiles == Set()
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessConfirmedUnpublishedCleaned = 40

  // REQ-20: Commit targeting an ended branch is rejected fail-closed.
  val witnessEndedBranchRejected =
    match lastCall {
      | duckdb_lakehouseStore(op) => match op {
          | commitMetadata(a) => a.result == Lake::LakeCommitResult_BranchEnded
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessEndedBranchRejected = 40

  // REQ-5: Snapshot on ended branch is expired once no active branch or unexpired tag protects it.
  val witnessSnapshotExpiredAfterBranchEnd =
    match lastCall {
      | duckdb_lakehouseStore(op) => match op {
          | expireSnapshot(a) => a.result == Lake::MaintenanceResult_Cleaned
          | _ => false
        }
      | _ => false
    }
  pure val maxSteps_witnessSnapshotExpiredAfterBranchEnd = 45
}
