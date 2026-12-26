// @title: Concurrent Lake Commits with Lost Replies
// @hazard: Two writers that started from the same lake version both publish contradicting changes, or a published commit is treated as failed so that its files are removed or it is published twice.
// @contracts: duckdb_engine_lakeMeta, duckdb_engine_lakeCommit
module lake_commit {
  import contract.* from "../.gen/contract"
  import lake_change as Changes from "../.gen/contract"
  import duckdb_engine_lakeMeta as Meta from "../.gen/contract"
  import duckdb_engine_lakeCommit as Commit from "../.gen/contract"

  pure val WRITERS = Set("c1", "c2", "c3")
  pure val INTENTS = Set("insert", "delete", "compact", "alter", "renameT1", "renameT2")

  pure def changesOf(intent: str): Set[Changes::Change] =
    if (intent == "insert") Set(Changes::Change_AddRows({ table: "t1" }))
    else if (intent == "delete") Set(Changes::Change_DeleteRows({ table: "t1", file: "f0" }))
    else if (intent == "compact") Set(Changes::Change_Rewrite({ table: "t1", files: Set("f0") }))
    else if (intent == "alter") Set(Changes::Change_ChangeSchema({ table: "t1" }))
    // Two different tables renamed to the same new name.
    else if (intent == "renameT1") Set(Changes::Change_ChangeSchema({ table: "t1" }), Changes::Change_CreateName({ name: "n1" }))
    else Set(Changes::Change_ChangeSchema({ table: "t2" }), Changes::Change_CreateName({ name: "n1" }))

  pure def addedBy(c: str, intent: str): Set[str] =
    if (intent == "insert" or intent == "delete" or intent == "compact") Set(c) else Set()

  pure def removedBy(intent: str): Set[str] =
    if (intent == "compact") Set("f0") else Set()

  pure val ALL_CHANGES = INTENTS.map(i => changesOf(i)).flatten()

  // ---------- state ----------
  // The fixed choice the commit decision makes where it is free to refuse.
  var decideGraph: Commit::FnGraph_decide
  var lake: Meta::Lake
  var lastCall: Call
  // Writer: what each pending commit wants to do and the version it started from.
  var intentOf: str -> str
  var baseOf: str -> int
  // Writer-local hand-offs.
  var started: Set[str]
  var fetched: Set[(str, int, Set[Changes::Change])]
  var cleared: Set[(str, int)]
  // Writers that were told the head had moved and read again.
  var retried: Set[str]
  // What the writer told its caller, and the files it removed itself.
  var told_ok: Set[str]
  var told_failed: Set[str]
  var told_unknown: Set[str]
  var discarded: Set[str]

  pure val participant_writer = Set("start", "fetch", "judge", "publishAnswered")
  pure val participant_network = Set("publishReplyLost")
  pure val participant_maintenance = Set("expireOld")

  action init = all {
    lake' = Meta::initial,
    lastCall' = NoCall,
    nondet cautious = Set(true, false).oneOf()
    decideGraph' = tuples(INTENTS.map(i => changesOf(i)), ALL_CHANGES.powerset()).mapBy(k =>
      if (Changes::conflicts(k._1, k._2)) Commit::Decision_Abort
      else if (Changes::safeToRetry(k._1, k._2)) Commit::Decision_Proceed
      else if (cautious) Commit::Decision_Abort
      else Commit::Decision_Proceed),
    intentOf' = Map(),
    baseOf' = Map(),
    started' = Set(),
    fetched' = Set(),
    cleared' = Set(),
    retried' = Set(),
    told_ok' = Set(),
    told_failed' = Set(),
    told_unknown' = Set(),
    discarded' = Set(),
  }

  action callMeta(c: Meta::Call): bool = lastCall' = duckdb_engine_lakeMeta(c)

  action keepReports = all {
    told_ok' = told_ok, told_failed' = told_failed,
    told_unknown' = told_unknown, discarded' = discarded,
  }

  def liveVersions(l: Meta::Lake): Set[int] =
    1.to(l.snapshots.length()).filter(v => not(l.expired.contains(v)))

  def newestFiles(l: Meta::Lake): Set[str] =
    if (l.snapshots.length() == 0) Set() else l.snapshots[l.snapshots.length() - 1].files

  // ---------- writer ----------
  // The writer works from the version that was newest when it started.
  action start(c: str, intent: str): bool = all {
    not(intentOf.keys().contains(c)),
    val newest = lake.snapshots.length()
    all {
      callMeta(Meta::currentVersion({ result: newest })),
      baseOf' = baseOf.put(c, newest),
    },
    intentOf' = intentOf.put(c, intent),
    started' = started.union(Set(c)),
    decideGraph' = decideGraph,
    lake' = lake, fetched' = fetched, cleared' = cleared, retried' = retried,
    keepReports,
  }

  // REQ-6: the writer reads every change committed after its base.
  action fetch(c: str): bool = all {
    c.in(started),
    val base = baseOf.get(c)
    val gone = lake.expired.exists(v => v > base)
    val theirs = (base + 1).to(lake.snapshots.length()).map(v => lake.snapshots[v - 1].changes).flatten()
    val upto = lake.snapshots.length()
    val res = if (gone) Meta::ChangesSince_Result_HistoryExpired(Meta::HistoryExpired_HistoryExpired)
              else Meta::ChangesSince_Result_Changes({ changes: theirs, upto: upto })
    all {
      callMeta(Meta::changesSince({ base: base, result: res })),
      // History it needs is gone: the writer cannot prove safety and gives up.
      if (gone) all {
        fetched' = fetched,
        told_failed' = told_failed.union(Set(c)),
        discarded' = discarded.union(addedBy(c, intentOf.get(c))),
      } else all {
        fetched' = fetched.union(Set((c, upto, theirs))),
        told_failed' = told_failed,
        discarded' = discarded,
      },
    },
    decideGraph' = decideGraph,
    started' = started.exclude(Set(c)),
    lake' = lake, intentOf' = intentOf, baseOf' = baseOf, cleared' = cleared, retried' = retried,
    told_ok' = told_ok, told_unknown' = told_unknown,
  }

  // REQ-5: conflicting work is reported as failed and only then its files go.
  action judge(c: str, upto: int, theirs: Set[Changes::Change]): bool = all {
    (c, upto, theirs).in(fetched),
    val mine = changesOf(intentOf.get(c))
    val res = decideGraph.get((mine, theirs))
    all {
      lastCall' = NoCall,
      if (res == Commit::Decision_Abort) all {
        cleared' = cleared,
        told_failed' = told_failed.union(Set(c)),
        discarded' = discarded.union(addedBy(c, intentOf.get(c))),
      } else all {
        cleared' = cleared.union(Set((c, upto))),
        told_failed' = told_failed,
        discarded' = discarded,
      },
    },
    decideGraph' = decideGraph,
    fetched' = fetched.exclude(Set((c, upto, theirs))),
    lake' = lake, intentOf' = intentOf, baseOf' = baseOf, started' = started, retried' = retried,
    told_ok' = told_ok, told_unknown' = told_unknown,
  }

  def publication(c: str): Meta::Publication = {
    at: lake.snapshots.length() + 1,
    commit: c,
    changes: changesOf(intentOf.get(c)),
    added: addedBy(c, intentOf.get(c)),
    removed: removedBy(intentOf.get(c)),
  }

  // REQ-4: the lake takes the whole commit on the expected version or nothing.
  def publishResult(l: Meta::Lake, expected: int, p: Meta::Publication): Meta::Published =
    if (expected != l.snapshots.length()) Meta::Published_HeadMoved
    else if (p.added.intersect(l.reclaim.keys()) != Set()) Meta::Published_FileGone
    else Meta::Published_Published

  action publishCall(c: str, expected: int): bool = all {
    val p = publication(c)
    val res = publishResult(lake, expected, p)
    all {
      callMeta(Meta::publish({ expected: expected, p: p, result: res })),
      lake' = if (res != Meta::Published_Published) lake
              else { ...lake, snapshots: lake.snapshots.append({
                       at: p.at, commit: c, changes: p.changes,
                       files: newestFiles(lake).exclude(p.removed).union(p.added) }) },
    },
    decideGraph' = decideGraph,
    cleared' = cleared.exclude(Set((c, expected))),
    intentOf' = intentOf, baseOf' = baseOf, fetched' = fetched,
  }

  action publishAnswered(c: str, expected: int): bool = all {
    (c, expected).in(cleared),
    publishCall(c, expected),
    val res = publishResult(lake, expected, publication(c))
    all {
      told_ok' = if (res == Meta::Published_Published) told_ok.union(Set(c)) else told_ok,
      // A moved head is retried from a fresh read.
      started' = if (res == Meta::Published_HeadMoved) started.union(Set(c)) else started,
      retried' = if (res == Meta::Published_HeadMoved) retried.union(Set(c)) else retried,
      told_failed' = if (res == Meta::Published_FileGone) told_failed.union(Set(c)) else told_failed,
      discarded' = if (res == Meta::Published_FileGone) discarded.union(addedBy(c, intentOf.get(c))) else discarded,
    },
    told_unknown' = told_unknown,
  }

  // REQ-7, REQ-9: without an answer the outcome is unknown; the writer keeps the
  // files and never runs the commit again.
  action publishReplyLost(c: str, expected: int): bool = all {
    (c, expected).in(cleared),
    publishCall(c, expected),
    told_unknown' = told_unknown.union(Set(c)),
    retried' = retried,
    started' = started, told_ok' = told_ok, told_failed' = told_failed, discarded' = discarded,
  }

  // ---------- maintenance ----------
  action expireOld(v: int): bool = all {
    v.in(liveVersions(lake)),
    v != lake.snapshots.length(),
    val kept = liveVersions(lake).exclude(Set(v))
    val still = kept.map(k => lake.snapshots[k - 1].files).flatten()
    val freed = lake.snapshots[v - 1].files.exclude(still).exclude(lake.reclaim.keys())
    all {
      callMeta(Meta::expire({ versions: Set(v) })),
      lake' = { ...lake,
                expired: lake.expired.union(Set(v)),
                reclaim: lake.reclaim.keys().union(freed).mapBy(f =>
                  if (freed.contains(f)) Meta::Reclaim_Scheduled else lake.reclaim.get(f)) },
    },
    intentOf' = intentOf, baseOf' = baseOf, started' = started, fetched' = fetched, cleared' = cleared,
    retried' = retried, decideGraph' = decideGraph,
    keepReports,
  }

  action step = {
    nondet c = WRITERS.oneOf()
    nondet intent = INTENTS.oneOf()
    nondet x = fetched.union(Set(("", -1, Set()))).oneOf()
    nondet y = cleared.union(Set(("", -1))).oneOf()
    nondet v = 1.to(3).oneOf()
    nondet lostRoll = 1.to(3).oneOf()
    nondet expireRoll = 1.to(4).oneOf()
    any {
      start(c, intent),
      fetch(c),
      judge(x._1, x._2, x._3),
      publishAnswered(y._1, y._2),
      all { lostRoll == 1, publishReplyLost(y._1, y._2) },
      all { expireRoll == 1, expireOld(v) },
    }
  }

  // ---------- safety ----------
  val published = lake.snapshots.indices().map(i => lake.snapshots[i].commit)
  // REQ-5, REQ-6: a later version never contradicts a version that was
  // committed after its writer had started.
  val noContradictingVersions = lake.snapshots.indices().forall(j =>
    lake.snapshots.indices().forall(i =>
      (i < j and i + 1 > baseOf.get(lake.snapshots[j].commit)) implies
        not(Changes::conflicts(lake.snapshots[j].changes, lake.snapshots[i].changes))))
  // REQ-9: no version refers to a file that its own writer removed.
  val versionsKeepTheirFiles = lake.snapshots.indices().forall(i =>
    lake.snapshots[i].files.intersect(discarded) == Set())
  // REQ-8: what was reported as failed is not in the lake.
  val failedPublishedNothing = told_failed.intersect(published) == Set()
  val successIsPublished = told_ok.subseteq(published)
  val safety = noContradictingVersions and versionsKeepTheirFiles and
    failedPublishedNothing and successIsPublished

  // ---------- reachability ----------
  // REQ-5: a writer published although another writer had committed since it started.
  val witnessRebasedPublish = lake.snapshots.indices().exists(i =>
    i > baseOf.get(lake.snapshots[i].commit) and told_ok.contains(lake.snapshots[i].commit))
  // A version committed after the writer started contradicts its changes.
  def overtaken(c: str): bool = lake.snapshots.indices().exists(i =>
    i + 1 > baseOf.get(c) and
    Changes::conflicts(changesOf(intentOf.get(c)), lake.snapshots[i].changes))
  // REQ-5, REQ-6: of two writers with contradicting changes, the later one failed.
  val witnessConflictRefused = told_failed.exists(c => overtaken(c))
  // REQ-5: both passed the check, the second found the head moved, read again
  // and was refused.
  val witnessRefusedAfterRetry = told_failed.exists(c => c.in(retried) and overtaken(c))
  // REQ-9: a commit with files was published although its writer never learned it.
  val witnessPublishedButUnknown = told_unknown.exists(c =>
    c.in(published) and addedBy(c, intentOf.get(c)) != Set())
  // Renaming two tables to the same new name: one of them fails.
  val witnessRenameRefused = told_failed.exists(c =>
    intentOf.get(c).in(Set("renameT1", "renameT2")) and overtaken(c))
  pure val maxSteps_witnessRenameRefused = 40
  val witnessUnknownNotPublished = told_unknown.exclude(published) != Set()
  val witnessHistoryExpired = match lastCall {
    | duckdb_engine_lakeMeta(c) => match c {
        | changesSince(p) => match p.result {
            | ChangesSince_Result_HistoryExpired(x) => true
            | _ => false
          }
        | _ => false
      }
    | _ => false
  }
  pure val maxSteps_witnessRebasedPublish = 30
  pure val maxSteps_witnessRefusedAfterRetry = 40
  pure val maxSteps_witnessHistoryExpired = 40
}
