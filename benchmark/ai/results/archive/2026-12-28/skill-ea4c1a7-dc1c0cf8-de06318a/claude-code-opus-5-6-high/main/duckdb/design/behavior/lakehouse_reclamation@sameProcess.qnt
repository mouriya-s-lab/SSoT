// @title: Lakehouse File Reclamation
// @hazard: Storage cleanup removes a data file that a lakehouse version names, because its writer's commit was still open or its reply was lost (REQ-16, REQ-18).
// @contracts: duckdb_lakeCatalog, duckdb_lakeFiles
module lakehouse_reclamation {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import version_visibility as Vis from "../.gen/contract"
  import duckdb_lakeCatalog as Lake from "../.gen/contract"
  import duckdb_lakeFiles as Store from "../.gen/contract"

  pure val FILES = Set("f1", "f2", "f3")
  pure val CLEANER = "p1"
  pure val PROCESSES = Set("p1", "p2")

  // "Open transactions" means those of the process that runs the cleanup; only the minimum age protects others.
  pure def respected(writer: str): bool = writer == CLEANER

  var lake: Lake::Lakehouse
  var disk: Store::Files
  // What each file was written for: the process that wrote it and the files it supersedes.
  var written: Store::FileId -> { by: str, replaces: Set[Store::FileId] }
  // Files of transactions that are still open.
  var openFiles: Set[Store::FileId]
  // Files whose commit got no answer; their writer keeps claiming them while its process lives.
  var unanswered: Set[Store::FileId]
  var toSend: Set[Store::FileId]
  var toDiscard: Set[Store::FileId]
  // Commit requests under way to the catalog, and replies under way back.
  var requests: Set[Store::FileId]
  var replies: Set[(Store::FileId, Lake::PublishResult)]
  // Unnamed files that have reached the minimum age.
  var aged: Set[Store::FileId]
  var toForget: Set[Store::FileId]
  var lastCall: Call

  pure def isCurrent(s: Lake::Lakehouse, f: Store::FileId): bool =
    s.newest > 0 and f.in(Lake::filesAt(s.files, s.newest))
  pure def without(s: Set[Store::FileId], f: Store::FileId): Set[Store::FileId] = s.exclude(Set(f))
  pure def endAt(r: Lake::Record, n: int): Lake::Record = match r {
    | Record_Lifetime(l) => Lake::Record_Lifetime({ ...l, ended: Some(Vis::Standing_Committed({ at: n })) })
    | Record_Released => r
  }

  // ---------- contract state transition ----------

  pure def lakeAfter(s: Lake::Lakehouse, call: Call): Lake::Lakehouse = match call {
    | duckdb_lakeCatalog(op) => match op {
        | publish(a) => match a.result {
            | PublishResult_Refused => s
            | PublishResult_Accepted(v) => {
                newest: v.version,
                retained: s.retained.union(Set(v.version)),
                files: s.files.keys().union(a.c.adds).mapBy(f =>
                  if (f.in(a.c.adds)) Lake::Record_Lifetime({ began: Vis::Standing_Committed({ at: v.version }), ended: Nil })
                  else if (f.in(a.c.replaces)) endAt(s.files.get(f), v.version)
                  else s.files.get(f)) }
          }
        | expire(a) => {
            val keep = s.retained.exclude(Set(a.v))
            { ...s, retained: keep, files: s.files.keys().mapBy(f =>
                if (keep.exists(v => f.in(Lake::filesAt(s.files, v)))) s.files.get(f) else Lake::Record_Released) }
          }
        | forget(a) => { ...s, files: s.files.keys().exclude(Set(a.f)).mapBy(f => s.files.get(f)) }
      }
    | _ => s
  }

  pure def diskAfter(s: Store::Files, call: Call): Store::Files = match call {
    | duckdb_lakeFiles(op) => match op {
        | addFile(a) => { stored: s.stored.union(Set(a.f)) }
        | removeFile(a) => { stored: s.stored.exclude(Set(a.f)) }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    lake' = lakeAfter(lake, call),
    disk' = diskAfter(disk, call),
  }

  action init = all {
    lake' = Lake::initial,
    disk' = Store::initial,
    written' = Map(),
    openFiles' = Set(), unanswered' = Set(), toSend' = Set(), toDiscard' = Set(),
    requests' = Set(), replies' = Set(),
    aged' = Set(), toForget' = Set(),
    lastCall' = NoCall,
  }

  // ---------- writers ----------

  // A writer stores its file before asking for the version that names it.
  action storeFile(f: Store::FileId, p: str, old: Store::FileId): bool = all {
    not(f.in(written.keys())),
    written' = written.put(f, { by: p, replaces: if (isCurrent(lake, old)) Set(old) else Set() }),
    openFiles' = openFiles.union(Set(f)),
    toSend' = toSend.union(Set(f)),
    unanswered' = unanswered, toDiscard' = toDiscard, requests' = requests, replies' = replies, aged' = aged, toForget' = toForget,
    commit(duckdb_lakeFiles(Store::addFile({ f: f }))),
  }

  action sendCommit(f: Store::FileId): bool = all {
    f.in(toSend),
    toSend' = without(toSend, f),
    requests' = requests.union(Set(f)),
    written' = written, openFiles' = openFiles, unanswered' = unanswered, toDiscard' = toDiscard, replies' = replies, aged' = aged, toForget' = toForget,
    commit(NoCall),
  }

  action receiveReply(f: Store::FileId, res: Lake::PublishResult): bool = all {
    (f, res).in(replies),
    f.in(openFiles),
    replies' = replies.exclude(Set((f, res))),
    toDiscard' = if (res == Lake::PublishResult_Refused) toDiscard.union(Set(f)) else toDiscard,
    openFiles' = if (res == Lake::PublishResult_Refused) openFiles else without(openFiles, f),
    written' = written, unanswered' = unanswered, toSend' = toSend, requests' = requests, aged' = aged, toForget' = toForget,
    commit(NoCall),
  }

  // REQ-16: a writer that gets no answer ends its transaction, keeps the file, and still claims it.
  action giveUpWaiting(f: Store::FileId): bool = all {
    f.in(openFiles),
    not(f.in(toSend)),
    not(f.in(toDiscard)),
    openFiles' = without(openFiles, f),
    unanswered' = unanswered.union(Set(f)),
    written' = written, toSend' = toSend, toDiscard' = toDiscard, requests' = requests, replies' = replies,
    aged' = aged, toForget' = toForget,
    commit(NoCall),
  }

  action discardFile(f: Store::FileId): bool = all {
    f.in(toDiscard),
    f.in(disk.stored),
    toDiscard' = without(toDiscard, f),
    openFiles' = without(openFiles, f),
    written' = written, unanswered' = unanswered, toSend' = toSend, requests' = requests, replies' = replies, aged' = aged, toForget' = toForget,
    commit(duckdb_lakeFiles(Store::removeFile({ f: f }))),
  }

  // ---------- catalog ----------

  // The catalog may refuse any change, and always refuses one whose replaced file is no longer current.
  action answerCommit(f: Store::FileId, accept: bool): bool = all {
    f.in(requests),
    val c = { adds: Set(f), replaces: written.get(f).replaces }
    val res = if (accept and c.replaces.forall(o => isCurrent(lake, o))) Lake::PublishResult_Accepted({ version: lake.newest + 1 })
              else Lake::PublishResult_Refused
    all {
      requests' = without(requests, f),
      replies' = replies.union(Set((f, res))),
      written' = written, openFiles' = openFiles, unanswered' = unanswered, toSend' = toSend, toDiscard' = toDiscard, aged' = aged, toForget' = toForget,
      commit(duckdb_lakeCatalog(Lake::publish({ c: c, result: res }))),
    }
  }

  // ---------- maintenance ----------

  action writersUnchanged = all {
    written' = written, openFiles' = openFiles, unanswered' = unanswered, toSend' = toSend, toDiscard' = toDiscard,
    requests' = requests, replies' = replies, aged' = aged,
  }

  action expireVersion(v: int): bool = all {
    v.in(lake.retained),
    v != lake.newest,
    writersUnchanged, toForget' = toForget,
    commit(duckdb_lakeCatalog(Lake::expire({ v: v }))),
  }

  // A file is removed only after the catalog has recorded that no version needs it.
  action removeReleased(f: Store::FileId): bool = all {
    f.in(lake.files.keys()),
    lake.files.get(f) == Lake::Record_Released,
    f.in(disk.stored),
    writersUnchanged, toForget' = toForget.union(Set(f)),
    commit(duckdb_lakeFiles(Store::removeFile({ f: f }))),
  }

  action forgetFile(f: Store::FileId): bool = all {
    f.in(toForget),
    writersUnchanged, toForget' = without(toForget, f),
    commit(duckdb_lakeCatalog(Lake::forget({ f: f }))),
  }

  // REQ-18: an unnamed file is an orphan once it is old enough and no open or unanswered transaction that cleanup respects holds it.
  action removeOrphan(f: Store::FileId): bool = all {
    f.in(disk.stored),
    f.in(aged),
    not(f.in(lake.files.keys())),
    not(f.in(openFiles.union(unanswered)) and respected(written.get(f).by)),
    writersUnchanged, toForget' = toForget,
    commit(duckdb_lakeFiles(Store::removeFile({ f: f }))),
  }

  // ---------- environment ----------

  // The minimum age far exceeds the time a sent request needs to reach the catalog.
  action reachMinimumAge(f: Store::FileId): bool = all {
    f.in(written.keys()),
    not(f.in(aged)),
    not(f.in(requests)),
    aged' = aged.union(Set(f)),
    written' = written, openFiles' = openFiles, unanswered' = unanswered, toSend' = toSend, toDiscard' = toDiscard,
    requests' = requests, replies' = replies, toForget' = toForget,
    commit(NoCall),
  }

  // A crash ends the connection, so a request of the process has already taken effect or never will.
  action writerCrash(p: str): bool = {
    val lost = openFiles.union(unanswered).filter(f => written.get(f).by == p)
    all {
      lost != Set(),
      openFiles' = openFiles.exclude(lost), unanswered' = unanswered.exclude(lost),
      toSend' = toSend.exclude(lost), toDiscard' = toDiscard.exclude(lost), requests' = requests.exclude(lost),
      written' = written, replies' = replies, aged' = aged, toForget' = toForget,
      commit(NoCall),
    }
  }

  // ---------- participants ----------

  pure val participant_writer = Set("storeFile", "sendCommit", "receiveReply", "giveUpWaiting", "discardFile")
  pure val participant_catalogService = Set("answerCommit")
  pure val participant_maintenance = Set("expireVersion", "removeReleased", "forgetFile", "removeOrphan")
  pure val participant_environment = Set("reachMinimumAge", "writerCrash")

  action step = {
    nondet f = FILES.oneOf()
    nondet old = FILES.oneOf()
    nondet p = PROCESSES.oneOf()
    nondet accept = Set(true, false).oneOf()
    nondet v = 1.to(3).oneOf()
    nondet reply = replies.union(Set(("", Lake::PublishResult_Refused))).oneOf()
    nondet roll = 1.to(6).oneOf()
    any {
      storeFile(f, p, old), sendCommit(f),
      all { roll <= 2, answerCommit(f, accept) },
      receiveReply(reply._1, reply._2), discardFile(f),
      expireVersion(v), removeReleased(f), forgetFile(f), removeOrphan(f),
      all { roll <= 4, reachMinimumAge(f) },
      all { roll <= 3, giveUpWaiting(f) },
      all { roll == 4, writerCrash(p) },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-18: every retained version finds each of its files in storage, if cleanup respects the process that wrote the file.
  val versionsAreReadable = lake.retained.forall(v => Lake::filesAt(lake.files, v).forall(f =>
    f.in(disk.stored) or not(respected(written.get(f).by))))
  val safety = versionsAreReadable

  // ---------- reachability witnesses ----------

  // REQ-16: the writer stopped waiting, its request is still under way, and the file is in place.
  val witnessLateCommitAfterGivingUp = requests.exists(f => f.in(unanswered) and f.in(aged) and f.in(disk.stored))
  pure val maxSteps_witnessLateCommitAfterGivingUp = 40
  // An abandoned file that no version names has been removed.
  val witnessOrphanRemoved = written.keys().exists(f =>
    f.in(aged) and not(f.in(disk.stored)) and not(f.in(lake.files.keys())) and not(f.in(openFiles.union(toDiscard))))
  pure val maxSteps_witnessOrphanRemoved = 40
  // A replaced file is removed after the last version containing it expired.
  val witnessReleasedFileRemoved = lake.newest >= 2 and lake.files.keys().exists(f =>
    lake.files.get(f) == Lake::Record_Released and not(f.in(disk.stored)))
  pure val maxSteps_witnessReleasedFileRemoved = 40
  // The record of a replaced file ends once the file is gone from storage.
  val witnessRemovalRecorded = written.keys().exists(g => written.get(g).replaces.exists(f =>
    not(f.in(disk.stored)) and not(f.in(lake.files.keys()))))
  pure val maxSteps_witnessRemovalRecorded = 40
  // A version names a file that cleanup in another process removed before the commit.
  val witnessForeignFileLost = lake.retained.exists(v =>
    Lake::filesAt(lake.files, v).exists(f => not(f.in(disk.stored))))
  pure val maxSteps_witnessForeignFileLost = 40
}
