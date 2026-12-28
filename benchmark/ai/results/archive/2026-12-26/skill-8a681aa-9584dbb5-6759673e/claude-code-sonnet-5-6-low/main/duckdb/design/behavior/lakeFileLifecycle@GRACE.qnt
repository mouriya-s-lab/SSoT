// @title: Lake Publication with Unknown Outcome and File Reclaim
// @hazard: A data file still used by a retained lake version is deleted after a lost commit reply, a writer crash or a concurrent clean-up (REQ-8), or a published commit is sent again (REQ-7).
// @contracts: duckdb_lakeCatalog
module lakeFileLifecycle {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import duckdb_lakeCatalog as Lake from "../.gen/contract"

  pure val FILES = Set("f1", "f2", "f3")

  var catalog: Lake::Catalog
  // Lake data files physically present.
  var objects: Set[Lake::FileId]
  var allocated: Set[Lake::FileId]
  // Writer-local, discarded by a writer crash. Each entry is (new file, replaced files).
  var seen: Set[Lake::FileId]
  var staged: Set[(Lake::FileId, Set[Lake::FileId])]
  var awaiting: Set[Lake::FileId]
  // Messages between writer and catalog; they outlive the writer.
  var requests: Set[(Lake::FileId, Set[Lake::FileId])]
  var replies: Set[(Lake::FileId, Lake::Publication)]
  // Files older than the clean-up grace period, and files clean-up has chosen.
  var aged: Set[Lake::FileId]
  var doomed: Set[Lake::FileId]
  var epoch: int
  var lastCall: Call

  action init = all {
    catalog' = Lake::initial,
    objects' = Set(), allocated' = Set(), seen' = Set(), staged' = Set(), awaiting' = Set(),
    requests' = Set(), replies' = Set(), aged' = Set(), doomed' = Set(),
    epoch' = 0,
    lastCall' = NoCall,
  }

  // ---------- writer ----------

  action readVersion: bool = all {
    seen' = catalog.live,
    lastCall' = duckdb_lakeCatalog(Lake::current({ result: catalog.live })),
    catalog' = catalog, objects' = objects, allocated' = allocated, staged' = staged, awaiting' = awaiting,
    requests' = requests, replies' = replies, aged' = aged, doomed' = doomed, epoch' = epoch,
  }

  action writeFile(f: Lake::FileId, replaces: Set[Lake::FileId]): bool = all {
    not(f.in(allocated)),
    replaces.subseteq(seen),
    seen' = seen,
    objects' = objects.union(Set(f)),
    allocated' = allocated.union(Set(f)),
    staged' = staged.union(Set((f, replaces))),
    awaiting' = awaiting, requests' = requests, replies' = replies, aged' = aged, doomed' = doomed,
    catalog' = catalog, epoch' = epoch, lastCall' = NoCall,
  }

  // REQ-7: a request is sent once per written file and is not sent again.
  action sendCommit(f: Lake::FileId, replaces: Set[Lake::FileId]): bool = all {
    (f, replaces).in(staged),
    staged' = staged.exclude(Set((f, replaces))),
    requests' = requests.union(Set((f, replaces))),
    awaiting' = awaiting.union(Set(f)),
    objects' = objects, allocated' = allocated, replies' = replies, aged' = aged, doomed' = doomed,
    catalog' = catalog, epoch' = epoch, seen' = seen, lastCall' = NoCall,
  }

  action receiveReply(f: Lake::FileId, answer: Lake::Publication): bool = all {
    (f, answer).in(replies),
    f.in(awaiting),
    awaiting' = awaiting.exclude(Set(f)),
    replies' = replies.exclude(Set((f, answer))),
    objects' = if (answer == Lake::Publication_Conflict) objects.exclude(Set(f)) else objects,
    allocated' = allocated, staged' = staged, requests' = requests, aged' = aged, doomed' = doomed,
    catalog' = catalog, epoch' = epoch, seen' = seen, lastCall' = NoCall,
  }

  // ---------- catalog ----------

  action applyCommit(f: Lake::FileId, replaces: Set[Lake::FileId], accept: bool): bool = all {
    (f, replaces).in(requests),
    not(f.in(catalog.retained)),
    val ok = accept and replaces.subseteq(catalog.live)
    val answer = if (ok) Lake::Publication_Published else Lake::Publication_Conflict
    all {
      catalog' = if (ok) { live: catalog.live.exclude(replaces).union(Set(f)), retained: catalog.retained.union(Set(f)) }
                 else catalog,
      replies' = replies.union(Set((f, answer))),
      lastCall' = duckdb_lakeCatalog(Lake::publish({ adds: Set(f), removes: replaces, result: answer })),
    },
    requests' = requests.exclude(Set((f, replaces))),
    objects' = objects, allocated' = allocated, staged' = staged, awaiting' = awaiting,
    aged' = aged, doomed' = doomed, epoch' = epoch, seen' = seen,
  }

  // ---------- expiry and clean-up ----------

  action expireVersion(f: Lake::FileId): bool = all {
    f.in(catalog.retained),
    not(f.in(catalog.live)),
    catalog' = { ...catalog, retained: catalog.retained.exclude(Set(f)) },
    lastCall' = duckdb_lakeCatalog(Lake::expire({ files: Set(f) })),
    objects' = objects, allocated' = allocated, staged' = staged, awaiting' = awaiting,
    requests' = requests, replies' = replies, aged' = aged, doomed' = doomed, epoch' = epoch, seen' = seen,
  }

  action selectUnused(f: Lake::FileId): bool = all {
    f.in(aged),
    f.in(objects),
    not(f.in(catalog.retained)),
    doomed' = doomed.union(Set(f)),
    lastCall' = duckdb_lakeCatalog(Lake::referenced({ result: catalog.retained })),
    catalog' = catalog, objects' = objects, allocated' = allocated, staged' = staged, awaiting' = awaiting,
    requests' = requests, replies' = replies, aged' = aged, epoch' = epoch, seen' = seen,
  }

  action deleteSelected(f: Lake::FileId): bool = all {
    f.in(doomed),
    f.in(objects),
    objects' = objects.exclude(Set(f)),
    catalog' = catalog, allocated' = allocated, staged' = staged, awaiting' = awaiting,
    requests' = requests, replies' = replies, aged' = aged, doomed' = doomed, epoch' = epoch, seen' = seen, lastCall' = NoCall,
  }

  // ---------- environment ----------

  // Domain assumption under @GRACE: a file is old only once no commit holding it can still reach the catalog.
  action graceElapses(f: Lake::FileId): bool = all {
    f.in(objects),
    not(f.in(aged)),
    staged.forall(s => s._1 != f),
    requests.forall(r => r._1 != f),
    aged' = aged.union(Set(f)),
    catalog' = catalog, objects' = objects, allocated' = allocated, staged' = staged, awaiting' = awaiting,
    requests' = requests, replies' = replies, doomed' = doomed, epoch' = epoch, seen' = seen, lastCall' = NoCall,
  }

  // REQ-8: with the answer lost the outcome is unknown, so the writer keeps the file.
  action replyLost(f: Lake::FileId): bool = all {
    f.in(awaiting),
    awaiting' = awaiting.exclude(Set(f)),
    catalog' = catalog, objects' = objects, allocated' = allocated, staged' = staged,
    requests' = requests, replies' = replies, aged' = aged, doomed' = doomed, epoch' = epoch, seen' = seen, lastCall' = NoCall,
  }

  action writerCrash = all {
    epoch' = epoch + 1,
    seen' = Set(), staged' = Set(), awaiting' = Set(),
    catalog' = catalog, objects' = objects, allocated' = allocated,
    requests' = requests, replies' = replies, aged' = aged, doomed' = doomed, lastCall' = NoCall,
  }

  // ---------- participants ----------

  pure val participant_writer = Set("readVersion", "writeFile", "sendCommit", "receiveReply")
  val epoch_writer = epoch
  pure val participant_catalog = Set("applyCommit", "expireVersion")
  pure val participant_upkeep = Set("selectUnused", "deleteSelected")
  pure val participant_clockAndNetwork = Set("graceElapses", "replyLost")
  pure val participant_crashEnv = Set("writerCrash")

  action step = {
    nondet f = FILES.oneOf()
    nondet replaces = seen.powerset().filter(s => s.size() <= 1).oneOf()
    nondet req = requests.union(staged).union(Set(("", Set()))).oneOf()
    nondet rep = replies.union(Set(("", Lake::Publication_Conflict))).oneOf()
    nondet accept = Set(true, false).oneOf()
    nondet roll = 1.to(6).oneOf()
    any {
      readVersion,
      writeFile(f, replaces),
      sendCommit(req._1, req._2),
      applyCommit(req._1, req._2, accept),
      receiveReply(rep._1, rep._2),
      expireVersion(f),
      selectUnused(f),
      deleteSelected(f),
      graceElapses(f),
      all { roll <= 2, replyLost(f) },
      all { roll == 1, epoch < 2, writerCrash },
    }
  }

  // ---------- safety ----------

  // REQ-8: every file a retained version uses is still present.
  val referencedFilesExist = catalog.retained.subseteq(objects)
  // REQ-7: no request for an already published file is still on its way.
  val publishedNeverResent = requests.forall(r => not(r._1.in(catalog.retained)))
  val safety = referencedFilesExist and publishedNeverResent

  // ---------- reachability witnesses ----------

  val witnessUnknownButPublished = replies.exists(r => r._2 == Lake::Publication_Published and not(r._1.in(awaiting)))
  val witnessOrphanReclaimed = doomed.exists(f => not(f.in(objects)))
  // Clean-up reclaims one file while another commit is still on its way.
  val witnessReclaimDuringCommit = requests.size() > 0 and doomed.exists(f => not(f.in(objects)))
  pure val maxSteps_witnessReclaimDuringCommit = 40
  // Clean-up reclaims a file after a writer has crashed.
  val witnessReclaimAfterWriterCrash = epoch > 0 and doomed.exists(f => not(f.in(objects)))
  pure val maxSteps_witnessReclaimAfterWriterCrash = 40
  val witnessConflict = replies.exists(r => r._2 == Lake::Publication_Conflict)
  val witnessOldVersionExpired = allocated.exists(f => not(f.in(catalog.retained)) and doomed.contains(f)
    and replies.contains((f, Lake::Publication_Published)))
  pure val maxSteps_witnessOldVersionExpired = 40
}
