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
  // Files clean-up has chosen.
  var doomed: Set[Lake::FileId]
  var epoch: int
  var lastCall: Call

  def live: Set[Lake::FileId] = catalog.files.keys().filter(f => catalog.files.get(f) == Lake::Standing_Current)
  def retained: Set[Lake::FileId] = catalog.files.keys().filter(f => catalog.files.get(f) != Lake::Standing_Condemned)
  def condemned: Set[Lake::FileId] = catalog.files.keys().filter(f => catalog.files.get(f) == Lake::Standing_Condemned)
  pure def mark(m: Lake::FileId -> Lake::Standing, fs: Set[Lake::FileId], target: Lake::Standing): Lake::FileId -> Lake::Standing =
    m.keys().union(fs).mapBy(f => if (f.in(fs)) target else m.get(f))

  action init = all {
    catalog' = Lake::initial,
    objects' = Set(), allocated' = Set(), seen' = Set(), staged' = Set(), awaiting' = Set(),
    requests' = Set(), replies' = Set(), doomed' = Set(),
    epoch' = 0,
    lastCall' = NoCall,
  }

  // ---------- writer ----------

  action readVersion: bool = all {
    seen' = live,
    lastCall' = duckdb_lakeCatalog(Lake::current({ result: live })),
    catalog' = catalog, objects' = objects, allocated' = allocated, staged' = staged, awaiting' = awaiting,
    requests' = requests, replies' = replies, doomed' = doomed, epoch' = epoch,
  }

  action writeFile(f: Lake::FileId, replaces: Set[Lake::FileId]): bool = all {
    not(f.in(allocated)),
    replaces.subseteq(seen),
    seen' = seen,
    objects' = objects.union(Set(f)),
    allocated' = allocated.union(Set(f)),
    staged' = staged.union(Set((f, replaces))),
    awaiting' = awaiting, requests' = requests, replies' = replies, doomed' = doomed,
    catalog' = catalog, epoch' = epoch, lastCall' = NoCall,
  }

  // REQ-7: a request is sent once per written file and is not sent again.
  action sendCommit(f: Lake::FileId, replaces: Set[Lake::FileId]): bool = all {
    (f, replaces).in(staged),
    staged' = staged.exclude(Set((f, replaces))),
    requests' = requests.union(Set((f, replaces))),
    awaiting' = awaiting.union(Set(f)),
    objects' = objects, allocated' = allocated, replies' = replies, doomed' = doomed,
    catalog' = catalog, epoch' = epoch, seen' = seen, lastCall' = NoCall,
  }

  action receiveReply(f: Lake::FileId, answer: Lake::Publication): bool = all {
    (f, answer).in(replies),
    f.in(awaiting),
    awaiting' = awaiting.exclude(Set(f)),
    replies' = replies.exclude(Set((f, answer))),
    objects' = if (answer == Lake::Publication_Conflict) objects.exclude(Set(f)) else objects,
    allocated' = allocated, staged' = staged, requests' = requests, doomed' = doomed,
    catalog' = catalog, epoch' = epoch, seen' = seen, lastCall' = NoCall,
  }

  // ---------- catalog ----------

  action applyCommit(f: Lake::FileId, replaces: Set[Lake::FileId], accept: bool): bool = all {
    (f, replaces).in(requests),
    not(f.in(retained)),
    val ok = accept and replaces.subseteq(live) and not(f.in(condemned))
    val answer = if (ok) Lake::Publication_Published else Lake::Publication_Conflict
    all {
      catalog' = if (ok) { files: mark(mark(catalog.files, replaces, Lake::Standing_Superseded), Set(f), Lake::Standing_Current) }
                 else catalog,
      replies' = replies.union(Set((f, answer))),
      lastCall' = duckdb_lakeCatalog(Lake::publish({ adds: Set(f), removes: replaces, result: answer })),
    },
    requests' = requests.exclude(Set((f, replaces))),
    objects' = objects, allocated' = allocated, staged' = staged, awaiting' = awaiting,
    doomed' = doomed, epoch' = epoch, seen' = seen,
  }

  // ---------- expiry and clean-up ----------

  action expireVersion(f: Lake::FileId): bool = all {
    f.in(retained),
    not(f.in(live)),
    catalog' = { files: catalog.files.keys().exclude(Set(f)).mapBy(g => catalog.files.get(g)) },
    lastCall' = duckdb_lakeCatalog(Lake::expire({ old: Set(f) })),
    objects' = objects, allocated' = allocated, staged' = staged, awaiting' = awaiting,
    requests' = requests, replies' = replies, doomed' = doomed, epoch' = epoch, seen' = seen,
  }

  // Under @FENCE clean-up condemns a file in the catalog before it may delete it, with no timing assumption.
  action selectUnused(f: Lake::FileId): bool = all {
    f.in(objects),
    val granted = Set(f).exclude(retained)
    all {
      doomed' = doomed.union(granted),
      catalog' = { files: mark(catalog.files, granted, Lake::Standing_Condemned) },
      lastCall' = duckdb_lakeCatalog(Lake::condemn({ candidates: Set(f), result: granted })),
    },
    objects' = objects, allocated' = allocated, seen' = seen, staged' = staged, awaiting' = awaiting,
    requests' = requests, replies' = replies, epoch' = epoch,
  }

  action deleteSelected(f: Lake::FileId): bool = all {
    f.in(doomed),
    f.in(objects),
    objects' = objects.exclude(Set(f)),
    catalog' = catalog, allocated' = allocated, staged' = staged, awaiting' = awaiting,
    requests' = requests, replies' = replies, doomed' = doomed, epoch' = epoch, seen' = seen, lastCall' = NoCall,
  }

  // ---------- environment ----------

  // REQ-8: with the answer lost the outcome is unknown, so the writer keeps the file.
  action replyLost(f: Lake::FileId): bool = all {
    f.in(awaiting),
    awaiting' = awaiting.exclude(Set(f)),
    catalog' = catalog, objects' = objects, allocated' = allocated, staged' = staged,
    requests' = requests, replies' = replies, doomed' = doomed, epoch' = epoch, seen' = seen, lastCall' = NoCall,
  }

  action writerCrash = all {
    epoch' = epoch + 1,
    seen' = Set(), staged' = Set(), awaiting' = Set(),
    catalog' = catalog, objects' = objects, allocated' = allocated,
    requests' = requests, replies' = replies, doomed' = doomed, lastCall' = NoCall,
  }

  // ---------- participants ----------

  pure val participant_writer = Set("readVersion", "writeFile", "sendCommit", "receiveReply")
  val epoch_writer = epoch
  pure val participant_catalog = Set("applyCommit", "expireVersion")
  pure val participant_upkeep = Set("selectUnused", "deleteSelected")
  pure val participant_network = Set("replyLost")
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
      all { roll <= 2, replyLost(f) },
      all { roll == 1, epoch < 2, writerCrash },
    }
  }

  // ---------- safety ----------

  // REQ-8: every file a retained version uses is still present.
  val referencedFilesExist = retained.subseteq(objects)
  // REQ-7: no request for an already published file is still on its way.
  val publishedNeverResent = requests.forall(r => not(r._1.in(retained)))
  val safety = referencedFilesExist and publishedNeverResent

  // ---------- reachability witnesses ----------

  val witnessUnknownButPublished = replies.exists(r => r._2 == Lake::Publication_Published and not(r._1.in(awaiting)))
  val witnessOrphanReclaimed = doomed.exists(f => not(f.in(objects)))
  // A commit still on its way loses the race against clean-up and is refused.
  val witnessFencedCommit = replies.exists(r => r._2 == Lake::Publication_Conflict and r._1.in(condemned))
  pure val maxSteps_witnessFencedCommit = 40
  // Clean-up reclaims a file after a writer has crashed.
  val witnessReclaimAfterWriterCrash = epoch > 0 and doomed.exists(f => not(f.in(objects)))
  pure val maxSteps_witnessReclaimAfterWriterCrash = 40
  val witnessConflict = replies.exists(r => r._2 == Lake::Publication_Conflict)
  val witnessOldVersionExpired = allocated.exists(f => not(f.in(retained)) and doomed.contains(f)
    and replies.contains((f, Lake::Publication_Published)))
  pure val maxSteps_witnessOldVersionExpired = 40
}
