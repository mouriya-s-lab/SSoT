// @title: Lakehouse Commit Outcome under Lost Replies
// @hazard: A commit whose reply is lost is reported as failed or has its data files removed, although the catalog publishes it, possibly only after the client looked it up.
// @contracts: duckdb_lakeCatalog
module lake_commit_outcome {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import duckdb_lakeCatalog as Cat from "../.gen/contract"

  pure val COMMITS = Set("c1", "c2")
  pure val FILE_OF = Map("c1" -> "f1", "c2" -> "f2")
  pure val TABLES = Set("orders")

  var catalog: Cat::Catalog
  var prepared: Set[Cat::CommitId]
  var used: Set[Cat::CommitId]
  var requests: Set[(Cat::CommitId, int)]
  var replies: Set[(Cat::CommitId, Cat::PublishResult)]
  var waiting: Set[Cat::CommitId]
  var rejected: Set[Cat::CommitId]
  var reportedOk: Set[Cat::CommitId]
  var reportedFailed: Set[Cat::CommitId]
  var reportedUnknown: Set[Cat::CommitId]
  var lastCall: Call

  pure def referencedIn(s: Cat::Catalog): Set[Cat::FileId] =
    s.snapshots.keys().fold(Set(), (acc, n) => acc.union(s.snapshots.get(n)))
  pure def without(m: Cat::FileId -> a, drop: Set[Cat::FileId]): Cat::FileId -> a =
    m.keys().exclude(drop).mapBy(k => m.get(k))
  def isStaged(f: Cat::FileId): bool = f.in(catalog.fate.keys()) and catalog.fate.get(f) == Cat::Fate_Staged
  def isRemoved(f: Cat::FileId): bool = f.in(catalog.fate.keys()) and catalog.fate.get(f) == Cat::Fate_Removed

  // ---------- contract state transition ----------

  pure def catalogAfter(s: Cat::Catalog, call: Call): Cat::Catalog = match call {
    | duckdb_lakeCatalog(op) => match op {
        | stageFile(a) => { ...s, fate: s.fate.put(a.f, Cat::Fate_Staged) }
        | dropStaged(a) => { ...s, fate: without(s.fate, Set(a.f)) }
        | publish(a) => match a.result {
            | PublishResult_Conflict => s
            | PublishResult_Published => { ...s,
                head: s.head + 1,
                snapshots: s.snapshots.put(s.head + 1, s.snapshots.get(s.head).exclude(a.ch.removes).union(a.ch.adds)),
                changed: s.changed.put(s.head + 1, a.ch.writes),
                published: s.published.union(Set(a.c)),
                fate: without(s.fate, a.ch.adds) }
          }
        | reclaim(a) => match a.result {
            | ReclaimResult_Kept => s
            | ReclaimResult_Removed => { ...s, fate: s.fate.put(a.f, Cat::Fate_Removed) }
          }
        | isPublished(_) => s
        | filesAt(_) => s
        | expireSnapshot(a) => { ...s, snapshots: s.snapshots.keys().exclude(Set(a.s)).mapBy(n => s.snapshots.get(n)) }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    catalog' = catalogAfter(catalog, call),
  }

  action reportsUnchanged = all {
    reportedOk' = reportedOk, reportedFailed' = reportedFailed, reportedUnknown' = reportedUnknown,
  }

  action init = all {
    catalog' = Cat::initial,
    prepared' = Set(), used' = Set(), requests' = Set(), replies' = Set(), waiting' = Set(), rejected' = Set(),
    reportedOk' = Set(), reportedFailed' = Set(), reportedUnknown' = Set(),
    lastCall' = NoCall,
  }

  // ---------- client ----------

  action prepare(c: Cat::CommitId): bool = all {
    not(c.in(used)),
    used' = used.union(Set(c)),
    prepared' = prepared.union(Set(c)),
    requests' = requests, replies' = replies, waiting' = waiting, rejected' = rejected, reportsUnchanged,
    commit(duckdb_lakeCatalog(Cat::stageFile({ f: FILE_OF.get(c) }))),
  }

  action send(c: Cat::CommitId): bool = all {
    c.in(prepared),
    prepared' = prepared.exclude(Set(c)),
    requests' = requests.union(Set((c, catalog.head))),
    waiting' = waiting.union(Set(c)),
    used' = used, replies' = replies, rejected' = rejected, reportsUnchanged,
    commit(NoCall),
  }

  // REQ-5: a published reply is success; a conflict reply is a definite failure.
  action receiveReply(c: Cat::CommitId, res: Cat::PublishResult): bool = all {
    (c, res).in(replies),
    c.in(waiting),
    replies' = replies.exclude(Set((c, res))),
    waiting' = waiting.exclude(Set(c)),
    reportedOk' = if (res == Cat::PublishResult_Published) reportedOk.union(Set(c)) else reportedOk,
    reportedFailed' = if (res == Cat::PublishResult_Conflict) reportedFailed.union(Set(c)) else reportedFailed,
    rejected' = if (res == Cat::PublishResult_Conflict) rejected.union(Set(c)) else rejected,
    reportedUnknown' = reportedUnknown, prepared' = prepared, used' = used, requests' = requests,
    commit(NoCall),
  }

  // REQ-8: without a reply the outcome is unknown, and the files are kept.
  action giveUpWaiting(c: Cat::CommitId): bool = all {
    c.in(waiting),
    waiting' = waiting.exclude(Set(c)),
    reportedUnknown' = reportedUnknown.union(Set(c)),
    reportedOk' = reportedOk, reportedFailed' = reportedFailed,
    prepared' = prepared, used' = used, requests' = requests, replies' = replies, rejected' = rejected,
    commit(NoCall),
  }

  // A negative lookup proves nothing while the request may still be in flight.
  action lookUp(c: Cat::CommitId): bool = all {
    c.in(reportedUnknown),
    val found = c.in(catalog.published)
    all {
      reportedUnknown' = if (found) reportedUnknown.exclude(Set(c)) else reportedUnknown,
      reportedOk' = if (found) reportedOk.union(Set(c)) else reportedOk,
      reportedFailed' = reportedFailed,
      prepared' = prepared, used' = used, requests' = requests, replies' = replies, waiting' = waiting, rejected' = rejected,
      commit(duckdb_lakeCatalog(Cat::isPublished({ c: c, result: found }))),
    }
  }

  // REQ-8: only a definitely rejected commit gives up its file.
  action discardRejected(c: Cat::CommitId): bool = all {
    c.in(rejected),
    isStaged(FILE_OF.get(c)),
    prepared' = prepared, used' = used, requests' = requests, replies' = replies, waiting' = waiting, rejected' = rejected,
    reportsUnchanged,
    commit(duckdb_lakeCatalog(Cat::dropStaged({ f: FILE_OF.get(c) }))),
  }

  // ---------- catalog side ----------

  action serve(c: Cat::CommitId, base: int): bool = all {
    (c, base).in(requests),
    requests' = requests.exclude(Set((c, base))),
    nondet lockFailure = Set(true, false).oneOf()
    val clash = catalog.changed.keys().exists(n => n > base and catalog.changed.get(n).intersect(TABLES) != Set())
    val res = if (clash or lockFailure) Cat::PublishResult_Conflict else Cat::PublishResult_Published
    all {
      replies' = replies.union(Set((c, res))),
      prepared' = prepared, used' = used, waiting' = waiting, rejected' = rejected, reportsUnchanged,
      commit(duckdb_lakeCatalog(Cat::publish({ c: c,
        ch: { base: base, depends: TABLES, writes: TABLES, adds: Set(FILE_OF.get(c)), removes: Set() },
        result: res }))),
    }
  }

  // ---------- maintenance environment ----------

  action cleanUp(f: Cat::FileId): bool = all {
    f.in(used.map(c => FILE_OF.get(c))),
    not(isRemoved(f)),
    val res = if (f.in(referencedIn(catalog)) or isStaged(f)) Cat::ReclaimResult_Kept else Cat::ReclaimResult_Removed
    all {
      prepared' = prepared, used' = used, requests' = requests, replies' = replies, waiting' = waiting, rejected' = rejected,
      reportsUnchanged,
      commit(duckdb_lakeCatalog(Cat::reclaim({ f: f, result: res }))),
    }
  }

  val RESULTS = Set(Cat::PublishResult_Published, Cat::PublishResult_Conflict)

  action step = {
    nondet c = COMMITS.oneOf()
    nondet r = RESULTS.oneOf()
    nondet b = 0.to(2).oneOf()
    nondet f = Set("f1", "f2").oneOf()
    any {
      prepare(c), send(c), receiveReply(c, r), giveUpWaiting(c), lookUp(c), discardRejected(c),
      serve(c, b), cleanUp(f),
    }
  }

  pure val participant_client = Set("prepare", "send", "receiveReply", "giveUpWaiting", "lookUp", "discardRejected")
  pure val participant_catalogServer = Set("serve")
  pure val participant_maintenance = Set("cleanUp")

  // ---------- properties ----------

  // REQ-8: a commit reported as failed was not published.
  val failedMeansUnpublished = reportedFailed.intersect(catalog.published) == Set()
  // REQ-5: a commit reported as successful is published.
  val okMeansPublished = reportedOk.subseteq(catalog.published)
  // REQ-8: the files of a commit with unknown outcome are kept.
  val unknownKeepsFiles = reportedUnknown.forall(c => not(isRemoved(FILE_OF.get(c))))
  val safety = failedMeansUnpublished and okMeansPublished and unknownKeepsFiles

  // A lookup answered "not published" while the request was still in flight.
  val witnessNegativeLookupInFlight = match lastCall {
    | duckdb_lakeCatalog(op) => match op {
        | isPublished(a) => not(a.result) and requests.exists(p => p._1 == a.c)
        | _ => false
      }
    | _ => false
  }
  val witnessPublishedWhileUnknown = reportedUnknown.exists(c => c.in(catalog.published))
  val witnessConflictCleaned = rejected.exists(c => isRemoved(FILE_OF.get(c)))
  val witnessTwoPublished = catalog.published.size() == 2
  pure val maxSteps_witnessNegativeLookupInFlight = 30
  pure val maxSteps_witnessPublishedWhileUnknown = 30
  pure val maxSteps_witnessConflictCleaned = 40
  pure val maxSteps_witnessTwoPublished = 40
}
