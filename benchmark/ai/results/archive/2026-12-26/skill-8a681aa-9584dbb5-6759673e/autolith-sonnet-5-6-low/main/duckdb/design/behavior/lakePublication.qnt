// @title: Lake Commit Outcome and File Safety
// @hazard: A lake commit with an unknown outcome is published twice, or cleanup deletes a file that a published or pending commit needs.
// @contracts: duckdb.engine.lakeCommit, duckdb.engine.lakeUpkeep
module lakePublication {
  import contract.* from "../.gen/contract"
  import duckdb_engine_lakeCommit as Lake from "../.gen/contract"
  import duckdb_engine_lakeUpkeep as Files from "../.gen/contract"

  pure val WRITERS = Set("x1", "x2", "x3")
  pure val TABLE = "t"
  // x2 drops the table, the others insert one new file named after themselves.
  pure def changeOf(x: str): Lake::Change =
    { kind: if (x == "x2") Lake::Kind_Drop else Lake::Kind_Insert, table: TABLE, files: Set() }
  pure def hasFile(x: str): bool = x != "x2"

  var catalog: Lake::Catalog
  var files: Files::Files
  var started: Set[str]
  var waiting: Set[str]
  var toSend: Set[(str, int)]
  var requests: Set[(str, int)]
  var toReference: Set[str]
  var replies: Set[(str, Lake::Publish_Result)]
  var rejected: Set[str]
  var unknown: Set[str]
  var abandoned: Set[str]
  var retried: Set[str]
  var lastCall: Call

  def published: Set[str] = catalog.history.indices().map(i => catalog.history[i].tx)

  action keepFiles = files' = files
  action init = all {
    catalog' = Lake::initial, files' = Files::initial, started' = Set(), waiting' = Set(), toSend' = Set(), requests' = Set(),
    toReference' = Set(), replies' = Set(), rejected' = Set(), unknown' = Set(), abandoned' = Set(), retried' = Set(), lastCall' = NoCall,
  }

  action startWrite(x: str): bool = all {
    abandoned' = abandoned, retried' = retried,
    not(x.in(started)),
    started' = started.union(Set(x)),
    waiting' = waiting.union(Set(x)), toSend' = toSend,
    if (hasFile(x)) all {
      files' = { refs: files.refs.put(x, Set()), guarded: files.guarded.union(Set(x)) },
      lastCall' = duckdb_engine_lakeUpkeep(Files::upload({ f: x })),
    } else all { keepFiles, lastCall' = NoCall },
    catalog' = catalog, requests' = requests, toReference' = toReference, replies' = replies,
    rejected' = rejected, unknown' = unknown,
  }

  // The catalog tells a new writer which snapshot it starts from.
  action giveSnapshot(x: str): bool = all {
    abandoned' = abandoned, retried' = retried,
    x.in(waiting),
    waiting' = waiting.exclude(Set(x)),
    toSend' = toSend.union(Set((x, catalog.history.length()))),
    lastCall' = NoCall, keepFiles,
    catalog' = catalog, started' = started, requests' = requests, toReference' = toReference, replies' = replies,
    rejected' = rejected, unknown' = unknown,
  }

  // REQ-5: each commit request is sent once.
  action send(x: str, base: int): bool = all {
    abandoned' = abandoned, retried' = retried,
    (x, base).in(toSend),
    toSend' = toSend.exclude(Set((x, base))),
    requests' = requests.union(Set((x, base))),
    lastCall' = NoCall, keepFiles,
    catalog' = catalog, started' = started, toReference' = toReference, replies' = replies,
    waiting' = waiting,
    rejected' = rejected, unknown' = unknown,
  }

  // The request may arrive late, even after the writer has given up waiting.
  action serve(x: str, base: int, accept: bool): bool = all {
    abandoned' = abandoned, retried' = retried,
    (x, base).in(requests),
    val winners = catalog.history.indices().filter(i => i >= base).map(i => catalog.history[i])
    val forcedNo = winners.exists(e => Lake::mustConflict(changeOf(x), e.change))
    val forcedYes = winners.forall(e => e.change.table != TABLE)
    val ok = if (forcedNo) false else if (forcedYes) true else accept
    val result = if (ok) Lake::Publish_Result_Published else Lake::Publish_Result_Rejected
    all {
      catalog' = if (ok) { history: catalog.history.append({ tx: x, change: changeOf(x) }) } else catalog,
    waiting' = waiting,
      toReference' = if (ok and hasFile(x)) toReference.union(Set(x)) else toReference,
      replies' = replies.union(Set((x, result))),
      lastCall' = duckdb_engine_lakeCommit(Lake::publish({ x: x, base: base, c: changeOf(x), result: result })),
    },
    requests' = requests.exclude(Set((x, base))),
    keepFiles, started' = started, toSend' = toSend, rejected' = rejected, unknown' = unknown,
  }

  // The published snapshot takes over the file it recorded.
  action recordFile(x: str): bool = all {
    abandoned' = abandoned, retried' = retried,
    x.in(toReference),
    files' = { refs: files.refs.put(x, files.refs.get(x).union(Set(x))), guarded: files.guarded.exclude(Set(x)) },
    toReference' = toReference.exclude(Set(x)),
    lastCall' = duckdb_engine_lakeUpkeep(Files::reference({ f: x, s: x })),
    catalog' = catalog, started' = started, toSend' = toSend, requests' = requests, replies' = replies,
    waiting' = waiting,
    rejected' = rejected, unknown' = unknown,
  }

  // REQ-6: only a definite rejection lets the writer give up its file.
  action onReply(x: str, res: Lake::Publish_Result): bool = all {
    abandoned' = abandoned, retried' = retried,
    (x, res).in(replies), not(x.in(unknown)),
    replies' = replies.exclude(Set((x, res))),
    if (res == Lake::Publish_Result_Rejected) all {
      rejected' = rejected.union(Set(x)),
    } else rejected' = rejected,
    keepFiles, lastCall' = NoCall,
    catalog' = catalog, started' = started, toSend' = toSend, requests' = requests,
    waiting' = waiting,
    toReference' = toReference, unknown' = unknown,
  }

  // REQ-5: only a commit known not to be published may be tried again, with its file.
  action retryCommit(x: str): bool = all {
    x.in(rejected), not(x.in(abandoned)), not(x.in(retried)),
    retried' = retried.union(Set(x)), abandoned' = abandoned,
    rejected' = rejected.exclude(Set(x)),
    waiting' = waiting.union(Set(x)),
    lastCall' = NoCall, keepFiles,
    catalog' = catalog, started' = started, toSend' = toSend, requests' = requests,
    toReference' = toReference, replies' = replies, unknown' = unknown,
  }

  // REQ-6: a writer that gives up after a definite rejection releases its file.
  action giveUp(x: str): bool = all {
    x.in(rejected), hasFile(x), not(x.in(abandoned)),
    abandoned' = abandoned.union(Set(x)), retried' = retried,
    files' = { ...files, guarded: files.guarded.exclude(Set(x)) },
    lastCall' = duckdb_engine_lakeUpkeep(Files::letGo({ f: x })),
    catalog' = catalog, started' = started, waiting' = waiting, toSend' = toSend, requests' = requests,
    toReference' = toReference, replies' = replies, rejected' = rejected, unknown' = unknown,
  }

  // REQ-6: the connection fails before an answer, so the writer keeps the file and does not resend.
  action loseConnection(x: str): bool = all {
    abandoned' = abandoned, retried' = retried,
    x.in(requests.map(r => r._1).union(replies.map(r => r._1))),
    not(x.in(unknown)),
    unknown' = unknown.union(Set(x)),
    replies' = replies.filter(r => r._1 != x),
    lastCall' = NoCall, keepFiles,
    catalog' = catalog, started' = started, toSend' = toSend, requests' = requests,
    waiting' = waiting,
    toReference' = toReference, rejected' = rejected,
  }

  action cleanup(f: str): bool = all {
    abandoned' = abandoned, retried' = retried,
    f.in(files.refs.keys()), not(f.in(files.guarded)), files.refs.get(f) == Set(),
    files' = { ...files, refs: files.refs.keys().exclude(Set(f)).mapBy(k => files.refs.get(k)) },
    lastCall' = duckdb_engine_lakeUpkeep(Files::reclaim({ f: f, result: Files::Reclaim_Result_Deleted })),
    catalog' = catalog, started' = started, toSend' = toSend, requests' = requests,
    waiting' = waiting,
    toReference' = toReference, replies' = replies, rejected' = rejected, unknown' = unknown,
  }

  action step = {
    nondet x = WRITERS.oneOf()
    nondet accept = Set(true, false).oneOf()
    nondet q = toSend.union(Set(("", -1))).oneOf()
    nondet m = requests.union(Set(("", -1))).oneOf()
    nondet r = replies.union(Set(("", Lake::Publish_Result_Published))).oneOf()
    any {
      startWrite(x), giveSnapshot(x), send(q._1, q._2), serve(m._1, m._2, accept), recordFile(x),
      onReply(r._1, r._2), retryCommit(x), giveUp(x), loseConnection(x), cleanup(x),
    }
  }

  pure val participant_writer = Set("startWrite", "send", "onReply", "retryCommit", "giveUp")
  pure val participant_catalog = Set("giveSnapshot", "serve", "recordFile")
  pure val participant_network = Set("loseConnection")
  pure val participant_maintenance = Set("cleanup")

  // REQ-5: no commit is published more than once.
  val publishedOnce = published.size() == catalog.history.length()
  // Every published file still exists.
  val publishedFilesExist = published.filter(x => hasFile(x)).subseteq(files.refs.keys())
  // REQ-6: a file of a commit with an unknown outcome is kept.
  val unknownFilesKept = unknown.filter(x => hasFile(x) and not(x.in(rejected))).subseteq(files.refs.keys())
  val safety = publishedOnce and publishedFilesExist and unknownFilesKept

  val witnessPublishedButUnknown = unknown.exists(x => x.in(published) and x.in(files.refs.keys()))
  val witnessRetriedCommitPublished = retried.exists(x => x.in(published))
  pure val maxSteps_witnessRetriedCommitPublished = 40
  val witnessRejectedFileRemoved = abandoned.exists(x => hasFile(x) and not(x.in(files.refs.keys())))
  pure val maxSteps_witnessRejectedFileRemoved = 40
  val witnessPendingAfterLostConnection = unknown.exists(x => requests.exists(p => p._1 == x))
}
