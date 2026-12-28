// @title: Lake Commit Outcome and File Reclaim
// @hazard: A published or still retained lake snapshot, or a lake commit still in flight, points at a deleted file.
// @contracts: duckdb_lakeMetadata, duckdb_lakeData
module lakePublish {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import versioning as Ver from "../.gen/contract"
  import duckdb_lakeData as Data from "../.gen/contract"
  import duckdb_lakeMetadata as Meta from "../.gen/contract"

  pure val COMMITS = Set("c1", "c2", "c3")
  pure val FILES = Set("f1", "f2", "f3")
  pure val TABLES = Set("table1", "table2")

  type Request = { c: Meta::CommitId, base: int, change: Meta::Change }

  var lake: Meta::Lake
  var objects: Data::Objects
  var freshCommits: Set[Meta::CommitId]
  var freshFiles: Set[Data::FileId]
  // Client tokens: a snapshot read, then a commit awaiting its answer.
  var opened: Set[(Meta::CommitId, int, Set[Data::FileId])]
  var uploaded: Set[Request]
  var awaiting: Set[Request]
  // Messages in flight.
  var requests: Set[Request]
  var replies: Set[(Request, Meta::Published)]
  var toDelete: Set[Data::FileId]
  var lostReplyFor: Set[Meta::CommitId]
  var lastCall: Call

  def lastSnap: int = lake.history.length()
  def endedBy(s: Meta::Span, snapshot: int): bool = match s.ended { | Nil => false | Some(e) => e <= snapshot }
  def filesSeen(snapshot: int): Set[Data::FileId] = lake.files.keys().filter(f =>
    Ver::liveAt(lake.files.get(f).born, lake.files.get(f).ended, snapshot))
  def laterWrites(base: int): Set[Ver::ObjKey] =
    lake.history.indices().filter(i => i >= base).map(i => lake.history[i]).flatten()

  // ---------- contract state transition ----------

  pure def lakeAfter(s: Meta::Lake, call: Call): Meta::Lake = match call {
    | duckdb_lakeMetadata(op) => match op {
        | publish(a) =>
          if (a.c.in(s.published) or a.result == Meta::Published_Conflict) s
          else val newSnap = s.history.length() + 1
            val ended = s.files.keys().filter(f => f.in(a.change.removes))
              .mapBy(f => { born: s.files.get(f).born, ended: Some(newSnap) })
            val kept = s.files.keys().exclude(a.change.removes).mapBy(f => s.files.get(f))
            val all0 = a.change.adds.fold(kept, (m, f) => m.put(f, { born: newSnap, ended: Nil }))
            { ...s,
              history: s.history.append(a.change.writes),
              published: s.published.union(Set(a.c)),
              files: ended.keys().fold(all0, (m, f) => m.put(f, ended.get(f))) }
        | filesAt(_) => s
        | expire(a) => { ...s, retained: a.oldest }
        | forget(a) => { ...s, files: s.files.keys().exclude(Set(a.f)).mapBy(f => s.files.get(f)) }
      }
    | _ => s
  }

  pure def objectsAfter(s: Data::Objects, call: Call): Data::Objects = match call {
    | duckdb_lakeData(op) => match op {
        | putFile(a) => { files: s.files.union(Set(a.f)) }
        | remove(a) => { files: s.files.exclude(Set(a.f)) }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    lake' = lakeAfter(lake, call),
    objects' = objectsAfter(objects, call),
  }

  action init = all {
    lake' = Meta::initial,
    objects' = Data::initial,
    freshCommits' = COMMITS,
    freshFiles' = FILES,
    opened' = Set(), uploaded' = Set(), awaiting' = Set(), requests' = Set(), replies' = Set(),
    toDelete' = Set(), lostReplyFor' = Set(),
    lastCall' = NoCall,
  }

  // ---------- committing client ----------

  // REQ-4: a transaction reads the files of one snapshot.
  action openSnapshot(c: Meta::CommitId): bool = all {
    c.in(freshCommits),
    freshCommits' = freshCommits.exclude(Set(c)),
    opened' = opened.union(Set((c, lastSnap, filesSeen(lastSnap)))),
    freshFiles' = freshFiles, uploaded' = uploaded, awaiting' = awaiting, requests' = requests,
    replies' = replies, toDelete' = toDelete, lostReplyFor' = lostReplyFor,
    commit(duckdb_lakeMetadata(Meta::filesAt({ snapshot: lastSnap, result: filesSeen(lastSnap) }))),
  }

  // The new file may replace files of the snapshot, as a delete or compaction does.
  action upload(o: (Meta::CommitId, int, Set[Data::FileId]), f: Data::FileId, rewrite: bool, tab: Ver::ObjKey): bool = all {
    o.in(opened), f.in(freshFiles),
    opened' = opened.exclude(Set(o)),
    freshFiles' = freshFiles.exclude(Set(f)),
    uploaded' = uploaded.union(Set({ c: o._1, base: o._2, change: {
      reads: if (rewrite) Set(tab) else Set(), writes: Set(tab),
      adds: Set(f), removes: if (rewrite) o._3 else Set() } })),
    freshCommits' = freshCommits, awaiting' = awaiting, requests' = requests, replies' = replies,
    toDelete' = toDelete, lostReplyFor' = lostReplyFor,
    commit(duckdb_lakeData(Data::putFile({ f: f }))),
  }

  action sendCommit(r: Request): bool = all {
    r.in(uploaded),
    uploaded' = uploaded.exclude(Set(r)),
    awaiting' = awaiting.union(Set(r)),
    requests' = requests.union(Set(r)),
    freshCommits' = freshCommits, freshFiles' = freshFiles, opened' = opened, replies' = replies,
    toDelete' = toDelete, lostReplyFor' = lostReplyFor,
    commit(NoCall),
  }

  // REQ-8: after an IO error the client gives up waiting and keeps its files.
  action ioError(r: Request): bool = all {
    r.in(awaiting),
    awaiting' = awaiting.exclude(Set(r)),
    lostReplyFor' = lostReplyFor.union(Set(r.c)),
    freshCommits' = freshCommits, freshFiles' = freshFiles, opened' = opened, uploaded' = uploaded,
    requests' = requests, replies' = replies, toDelete' = toDelete, commit(NoCall),
  }

  action acceptSuccess(r: Request): bool = all {
    r.in(awaiting), (r, Meta::Published_Published).in(replies),
    awaiting' = awaiting.exclude(Set(r)),
    replies' = replies.exclude(Set((r, Meta::Published_Published))),
    freshCommits' = freshCommits, freshFiles' = freshFiles, opened' = opened, uploaded' = uploaded,
    requests' = requests, toDelete' = toDelete, lostReplyFor' = lostReplyFor,
    commit(NoCall),
  }

  // Only a definite refusal lets the client delete what it wrote.
  action dropRefused(r: Request, f: Data::FileId): bool = all {
    r.in(awaiting), (r, Meta::Published_Conflict).in(replies), f.in(r.change.adds),
    awaiting' = awaiting.exclude(Set(r)),
    replies' = replies.exclude(Set((r, Meta::Published_Conflict))),
    freshCommits' = freshCommits, freshFiles' = freshFiles, opened' = opened, uploaded' = uploaded,
    requests' = requests, toDelete' = toDelete, lostReplyFor' = lostReplyFor,
    commit(duckdb_lakeData(Data::remove({ f: f }))),
  }

  // ---------- catalog server ----------

  // REQ-5, REQ-6, REQ-7: the server publishes atomically or refuses; it may run the same request again
  // before answering, and a published commit is then answered without publishing again.
  action serve(r: Request, accept: bool, answer: bool): bool = all {
    r.in(requests),
    val refused = not(accept) or Ver::collides(r.change.reads, r.change.writes, laterWrites(r.base))
      or not(r.change.removes.subseteq(filesSeen(lastSnap)))
    val res = if (r.c.in(lake.published)) Meta::Published_Published
              else if (refused) Meta::Published_Conflict else Meta::Published_Published
    all {
      requests' = if (answer) requests.exclude(Set(r)) else requests,
      replies' = if (answer) replies.union(Set((r, res))) else replies,
      freshCommits' = freshCommits, freshFiles' = freshFiles, opened' = opened, uploaded' = uploaded,
      awaiting' = awaiting, toDelete' = toDelete, lostReplyFor' = lostReplyFor,
      commit(duckdb_lakeMetadata(Meta::publish({ c: r.c, base: r.base, change: r.change, result: res }))),
    }
  }

  // ---------- maintenance ----------

  action expireOld(oldest: int): bool = all {
    lake.retained < oldest, oldest <= lastSnap,
    freshCommits' = freshCommits, freshFiles' = freshFiles, opened' = opened, uploaded' = uploaded,
    awaiting' = awaiting, requests' = requests, replies' = replies, toDelete' = toDelete,
    lostReplyFor' = lostReplyFor,
    commit(duckdb_lakeMetadata(Meta::expire({ oldest: oldest }))),
  }

  // REQ-4: the catalog forgets a file before the file is deleted.
  action forgetExpired(f: Data::FileId): bool = all {
    f.in(lake.files.keys()), endedBy(lake.files.get(f), lake.retained),
    toDelete' = toDelete.union(Set(f)),
    freshCommits' = freshCommits, freshFiles' = freshFiles, opened' = opened, uploaded' = uploaded,
    awaiting' = awaiting, requests' = requests, replies' = replies, lostReplyFor' = lostReplyFor,
    commit(duckdb_lakeMetadata(Meta::forget({ f: f }))),
  }

  action deleteForgotten(f: Data::FileId): bool = all {
    f.in(toDelete),
    toDelete' = toDelete.exclude(Set(f)),
    freshCommits' = freshCommits, freshFiles' = freshFiles, opened' = opened, uploaded' = uploaded,
    awaiting' = awaiting, requests' = requests, replies' = replies, lostReplyFor' = lostReplyFor,
    commit(duckdb_lakeData(Data::remove({ f: f }))),
  }

  // ---------- participants ----------

  pure val participant_client = Set("openSnapshot", "upload", "sendCommit", "ioError", "acceptSuccess", "dropRefused")
  pure val participant_server = Set("serve")
  pure val participant_maintenance = Set("expireOld", "forgetExpired", "deleteForgotten")

  action step = {
    nondet c = COMMITS.oneOf()
    nondet f = FILES.oneOf()
    nondet rewrite = Set(true, false).oneOf()
    nondet tab = TABLES.oneOf()
    nondet accept = Set(true, true, true, false).oneOf()
    nondet answer = Set(true, false).oneOf()
    nondet oldest = 1.to(3).oneOf()
    nondet o = opened.union(Set(("", 0, Set()))).oneOf()
    nondet up = uploaded.union(Set({ c: "", base: 0, change: { reads: Set(), writes: Set(), adds: Set(), removes: Set() } })).oneOf()
    nondet wait = awaiting.union(Set({ c: "", base: 0, change: { reads: Set(), writes: Set(), adds: Set(), removes: Set() } })).oneOf()
    nondet req = requests.union(Set({ c: "", base: 0, change: { reads: Set(), writes: Set(), adds: Set(), removes: Set() } })).oneOf()
    nondet roll = 1.to(4).oneOf()
    any {
      openSnapshot(c), upload(o, f, rewrite, tab), sendCommit(up),
      all { roll == 1, ioError(wait) },
      acceptSuccess(wait), dropRefused(wait, f),
      serve(req, accept, answer),
      expireOld(oldest), forgetExpired(f), deleteForgotten(f),
    }
  }

  // ---------- safety on observable state ----------

  // REQ-4: every file of a retained snapshot exists.
  val retainedReadable = lake.files.keys().forall(f => not(endedBy(lake.files.get(f), lake.retained)) implies f.in(objects.files))
  // REQ-8: whatever a commit still in flight would publish still exists.
  val inflightFilesKept = requests.forall(r => not(r.c.in(lake.published)) implies r.change.adds.subseteq(objects.files))
  val safety = retainedReadable and inflightFilesKept

  // ---------- reachability witnesses ----------

  // REQ-8: the client saw an IO error for a commit that was published anyway.
  val witnessPublishedDespiteError = lostReplyFor.exists(c => c.in(lake.published))
  pure val maxSteps_witnessPublishedDespiteError = 40
  // REQ-7: a published request is still in flight and will be run again.
  val witnessPublishedRequestAgain = requests.exists(r => r.c.in(lake.published))
  pure val maxSteps_witnessPublishedRequestAgain = 40
  val witnessRefusedCommit = replies.exists(p => p._2 == Meta::Published_Conflict)
  pure val maxSteps_witnessRefusedCommit = 40
  // REQ-4: a file no retained snapshot needs is forgotten and awaits deletion.
  val witnessReclaimed = toDelete != Set()
  pure val maxSteps_witnessReclaimed = 60
  // REQ-8: the client gave up on a commit that is still in flight and unpublished.
  val witnessGivenUpStillInflight = requests.exists(r => r.c.in(lostReplyFor) and not(r.c.in(lake.published)))
  pure val maxSteps_witnessGivenUpStillInflight = 40
}
