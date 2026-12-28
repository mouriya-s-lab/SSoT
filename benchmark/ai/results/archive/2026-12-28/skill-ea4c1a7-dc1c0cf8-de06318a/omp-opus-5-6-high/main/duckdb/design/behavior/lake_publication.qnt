// @title: Lake Publication & File Cleanup
// @hazard: A readable lake version needs a file that its writer or a cleanup removed because the writer took a lost reply for a refusal, a crash forgot who owned the file, or cleanup overlapped a commit; or an already published commit is run again.
// @contracts: duckdb_lakeCatalog, duckdb_lakeFiles
module lake_publication {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import duckdb_lakeCatalog as Lake from "../.gen/contract"
  import duckdb_lakeFiles as Files from "../.gen/contract"
  import lake_conflict as Change from "../.gen/contract"
  import version_lifetime as Life from "../.gen/contract"

  // Each transaction brings one file, named after it. "u1" registers a file that the user already had.
  pure val FILES = Set("f1", "f2", "f3", "u1")
  pure val USER_FILES = Set("u1")

  // One commit request: the version its transaction read, and what it wants to publish.
  type Request = { file: Files::FileId, base: Lake::Version, write: Lake::Write }

  var lake: Lake::Lake
  var files: Files::Files
  // Messages between writer and catalog survive a crash of either side.
  var requests: Set[Request]
  var replies: Set[{ file: Files::FileId, result: Lake::Publish_Result }]
  // Files that have been in storage for longer than the grace period.
  var aged: Set[Files::FileId]
  // The engine run that wrote or registered each file.
  var started: Files::FileId -> int
  var epoch: int
  // Engine-local handoff sets (lost when the process dies).
  var toSend: Set[Request]
  var awaiting: Set[Files::FileId]
  var toDiscard: Set[Files::FileId]
  var toForget: Set[Files::FileId]
  // Orphan cleanup: the candidates it found in storage, then the orphans among them.
  var toCheck: Set[Set[Files::FileId]]
  var toRemove: Set[Files::FileId]
  var lastCall: Call

  pure def without(m: str -> a, ks: Set[str]): str -> a = m.keys().exclude(ks).mapBy(k => m.get(k))
  pure def originOf(f: Files::FileId): Files::Origin =
    if (f.in(USER_FILES)) Files::Origin_UserRegistered else Files::Origin_LakeWritten

  def newest: Lake::Version = lake.history.length()
  def stored: Set[Files::FileId] = files.stored.keys()
  def listed: Set[Files::FileId] = lake.files.keys()
  def retired: Set[Files::FileId] = listed.filter(f => lake.files.get(f) == Lake::FileUse_Retired)
  def current: Set[Files::FileId] = listed.filter(f => match lake.files.get(f) {
    | FileUse_Lifetime(l) => Life::visibleAt(l, newest)
    | FileUse_Retired => false
  })
  // Files that open transactions of this engine still own.
  def owned: Set[Files::FileId] = toSend.map(r => r.file).union(awaiting).union(toDiscard)

  // ---------- contract state transition ----------

  pure def lakeAfter(s: Lake::Lake, call: Call): Lake::Lake = match call {
    | duckdb_lakeCatalog(op) => match op {
        | publish(a) => match a.result {
            | Publish_Result_Conflict(_) => s
            | Publish_Result_Version(v) => {
                val gone = Lake::replaced(a.w)
                { readable: s.readable.union(Set(v)),
                  history: s.history.append(a.w.changes),
                  files: s.files.keys().union(a.w.added).mapBy(f =>
                    if (f.in(a.w.added)) Lake::FileUse_Lifetime({ born: v, ended: Nil })
                    else if (f.in(gone)) match s.files.get(f) {
                      | FileUse_Lifetime(l) => Lake::FileUse_Lifetime({ born: l.born, ended: Some(v) })
                      | FileUse_Retired => Lake::FileUse_Retired
                    }
                    else s.files.get(f)) }
              }
          }
        | expire(a) => { ...s, readable: s.readable.exclude(a.vs),
            files: s.files.keys().mapBy(f => match s.files.get(f) {
              | FileUse_Lifetime(l) =>
                  if (Life::neededBy(l, s.readable.exclude(a.vs))) s.files.get(f) else Lake::FileUse_Retired
              | FileUse_Retired => Lake::FileUse_Retired
            }) }
        | forget(a) => { ...s, files: without(s.files, a.fs) }
      }
    | _ => s
  }

  pure def filesAfter(s: Files::Files, call: Call): Files::Files = match call {
    | duckdb_lakeFiles(op) => match op {
        | addFile(a) => { stored: s.stored.put(a.f, a.o) }
        | discard(a) => { stored: without(s.stored, Set(a.f)) }
        | remove(a) => { stored: without(s.stored, Set(a.f)) }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    lake' = lakeAfter(lake, call),
    files' = filesAfter(files, call),
  }

  action writerUnchanged = all {
    toSend' = toSend, awaiting' = awaiting, toDiscard' = toDiscard, started' = started,
  }

  action messagesUnchanged = all { requests' = requests, replies' = replies }

  action cleanupUnchanged = all { toCheck' = toCheck, toRemove' = toRemove }

  action init = all {
    lake' = Lake::initial,
    files' = Files::initial,
    requests' = Set(), replies' = Set(),
    aged' = Set(), started' = Map(),
    epoch' = 0,
    toSend' = Set(), awaiting' = Set(), toDiscard' = Set(), toForget' = Set(), toCheck' = Set(), toRemove' = Set(),
    lastCall' = NoCall,
  }

  // ---------- writer ----------

  pure def changeOf(kind: Change::Activity, target: Set[Files::FileId]): Change::TableChange = match kind {
    | Activity_Append => { activities: Set(Change::Activity_Append), deletedFrom: Set(), compacted: Set() }
    | _ => { activities: Set(Change::Activity_Delete), deletedFrom: target, compacted: Set() }
  }

  // The file is complete before any commit names it.
  action writeFile(f: Files::FileId, change: Change::TableChange): bool = all {
    not(f.in(started.keys())),
    change.deletedFrom.union(change.compacted).subseteq(current),
    started' = started.put(f, epoch),
    toSend' = toSend.union(Set({ file: f, base: newest, write: { added: Set(f), changes: Map("t" -> change) } })),
    awaiting' = awaiting, toDiscard' = toDiscard, toForget' = toForget,
    messagesUnchanged, aged' = aged, epoch' = epoch,
    cleanupUnchanged,
    commit(duckdb_lakeFiles(Files::addFile({ f: f, o: originOf(f) }))),
  }

  // A user-registered file survives a transaction that publishes nothing.
  action rollBack(r: Request): bool = all {
    r.in(toSend),
    toSend' = toSend.exclude(Set(r)),
    toDiscard' = toDiscard.union(Set(r.file).exclude(USER_FILES)),
    awaiting' = awaiting, started' = started, toForget' = toForget,
    messagesUnchanged, aged' = aged, epoch' = epoch,
    cleanupUnchanged,
    commit(NoCall),
  }

  action sendCommit(r: Request): bool = all {
    r.in(toSend),
    toSend' = toSend.exclude(Set(r)),
    awaiting' = awaiting.union(Set(r.file)),
    requests' = requests.union(Set(r)),
    replies' = replies, toDiscard' = toDiscard, started' = started, toForget' = toForget,
    aged' = aged, epoch' = epoch,
    cleanupUnchanged,
    commit(NoCall),
  }

  action receiveReply(m: { file: Files::FileId, result: Lake::Publish_Result }): bool = all {
    m.in(replies),
    m.file.in(awaiting),
    replies' = replies.exclude(Set(m)),
    awaiting' = awaiting.exclude(Set(m.file)),
    toDiscard' = match m.result {
      | Publish_Result_Version(_) => toDiscard
      | Publish_Result_Conflict(_) => toDiscard.union(Set(m.file).exclude(USER_FILES))
    },
    requests' = requests, toSend' = toSend, started' = started, toForget' = toForget,
    aged' = aged, epoch' = epoch,
    cleanupUnchanged,
    commit(NoCall),
  }

  // REQ-32, REQ-33: without a reply the outcome is unknown: the writer keeps the file and does not send the commit again.
  action giveUpWaiting(f: Files::FileId): bool = all {
    f.in(awaiting),
    awaiting' = awaiting.exclude(Set(f)),
    toSend' = toSend, toDiscard' = toDiscard, started' = started, toForget' = toForget,
    messagesUnchanged, aged' = aged, epoch' = epoch,
    cleanupUnchanged,
    commit(NoCall),
  }

  action discardFile(f: Files::FileId): bool = all {
    f.in(toDiscard),
    toDiscard' = toDiscard.exclude(Set(f)),
    toSend' = toSend, awaiting' = awaiting, started' = started, toForget' = toForget,
    messagesUnchanged, aged' = aged, epoch' = epoch,
    cleanupUnchanged,
    commit(duckdb_lakeFiles(Files::discard({ f: f }))),
  }

  // ---------- catalog ----------

  // Domain assumption: once its writer has stopped waiting, a commit takes effect before the file written for it
  // is older than the grace period, or never. A file that the user already had can be of any age.
  action answerCommit(r: Request): bool = all {
    r.in(requests),
    r.file.in(awaiting) or not(r.file.in(aged)) or r.file.in(USER_FILES),
    val result = if (Lake::clashes(r.base, r.write, lake.history)) Lake::Publish_Result_Conflict(Lake::Conflict_Conflict)
                 else Lake::Publish_Result_Version(newest + 1)
    all {
      requests' = requests.exclude(Set(r)),
      replies' = replies.union(Set({ file: r.file, result: result })),
      writerUnchanged, toForget' = toForget, aged' = aged, epoch' = epoch,
      cleanupUnchanged,
      commit(duckdb_lakeCatalog(Lake::publish({ base: r.base, w: r.write, result: result }))),
    }
  }

  // ---------- maintenance ----------

  action expireVersions(vs: Set[Lake::Version]): bool = all {
    vs != Set(),
    writerUnchanged, messagesUnchanged, toForget' = toForget, aged' = aged, epoch' = epoch,
    cleanupUnchanged,
    commit(duckdb_lakeCatalog(Lake::expire({ vs: vs }))),
  }

  // REQ-34: only files that a committed expiry has retired are removed.
  action removeRetired(f: Files::FileId): bool = all {
    f.in(retired),
    not(f.in(toForget)),
    toForget' = toForget.union(Set(f)),
    writerUnchanged, messagesUnchanged, aged' = aged, epoch' = epoch,
    cleanupUnchanged,
    commit(duckdb_lakeFiles(Files::remove({ f: f }))),
  }

  action forgetRetired(f: Files::FileId): bool = all {
    f.in(toForget),
    toForget' = toForget.exclude(Set(f)),
    writerUnchanged, messagesUnchanged, aged' = aged, epoch' = epoch,
    cleanupUnchanged,
    commit(duckdb_lakeCatalog(Lake::forget({ fs: Set(f) }))),
  }

  // REQ-37, REQ-38: cleanup first looks at storage and at the open transactions of this engine. Only files that are old
  // enough and that no open transaction owns are candidates; a file that the user brought never is.
  action beginCleanup = all {
    toCheck == Set(),
    toRemove == Set(),
    toCheck' = Set(stored.intersect(aged).exclude(owned).exclude(USER_FILES)),
    toRemove' = toRemove, toForget' = toForget,
    writerUnchanged, messagesUnchanged, aged' = aged, epoch' = epoch,
    commit(NoCall),
  }

  // REQ-37: only afterwards does it read which files the catalog lists, so a commit that lands in between is not missed.
  action chooseOrphans(candidates: Set[Files::FileId]): bool = all {
    candidates.in(toCheck),
    toCheck' = Set(),
    toRemove' = candidates.exclude(listed),
    toForget' = toForget,
    writerUnchanged, messagesUnchanged, aged' = aged, epoch' = epoch,
    commit(NoCall),
  }

  action removeOrphan(f: Files::FileId): bool = all {
    f.in(toRemove),
    toRemove' = toRemove.exclude(Set(f)),
    toCheck' = toCheck, toForget' = toForget,
    writerUnchanged, messagesUnchanged, aged' = aged, epoch' = epoch,
    commit(duckdb_lakeFiles(Files::remove({ f: f }))),
  }

  // ---------- environment ----------

  action graceElapses(f: Files::FileId): bool = all {
    f.in(started.keys()),
    not(f.in(aged)),
    aged' = aged.union(Set(f)),
    writerUnchanged, messagesUnchanged, toForget' = toForget, epoch' = epoch,
    cleanupUnchanged,
    commit(NoCall),
  }

  action crash = all {
    epoch' = epoch + 1,
    toSend' = Set(), awaiting' = Set(), toDiscard' = Set(), toForget' = Set(), toCheck' = Set(), toRemove' = Set(),
    started' = started, aged' = aged,
    messagesUnchanged,
    commit(NoCall),
  }

  // ---------- participants ----------

  pure val participant_engine = Set("writeFile", "rollBack", "sendCommit", "receiveReply", "giveUpWaiting", "discardFile",
    "expireVersions", "removeRetired", "forgetRetired", "beginCleanup", "chooseOrphans", "removeOrphan")
  val epoch_engine = epoch
  pure val participant_catalog = Set("answerCommit")
  pure val participant_clock = Set("graceElapses")
  pure val participant_crashEnv = Set("crash")

  pure val noWrite: Lake::Write = { added: Set(), changes: Map() }

  action step = {
    nondet f = FILES.oneOf()
    nondet kind = Set(Change::Activity_Append, Change::Activity_Delete).oneOf()
    nondet target = current.powerset().oneOf()
    nondet compact = Set(true, false).oneOf()
    nondet r = toSend.union(requests).union(Set({ file: "", base: 0, write: noWrite })).oneOf()
    nondet m = replies.union(Set({ file: "", result: Lake::Publish_Result_Version(0) })).oneOf()
    nondet vs = lake.readable.exclude(Set(newest)).powerset().oneOf()
    nondet candidates = toCheck.union(Set(Set())).oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      writeFile(f, if (compact and target != Set()) { activities: Set(), deletedFrom: Set(), compacted: target }
                   else changeOf(kind, target)),
      all { roll == 1, rollBack(r) },
      sendCommit(r), answerCommit(r), receiveReply(m),
      all { roll == 2, giveUpWaiting(f) },
      discardFile(f),
      all { roll <= 3, expireVersions(vs) },
      removeRetired(f), forgetRetired(f), graceElapses(f),
      all { roll <= 4, beginCleanup }, chooseOrphans(candidates), removeOrphan(f),
      all { roll == 4, epoch < 2, crash },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-33, REQ-34, REQ-37: every file that a readable version needs is in storage.
  val readableVersionsAreComplete = listed.exclude(retired).subseteq(stored)
  // REQ-32: nothing that is still to be sent or answered has been published already.
  val publishedIsNotRunAgain = toSend.union(requests).map(r => r.file).intersect(listed) == Set()
  val safety = readableVersionsAreComplete and publishedIsNotRunAgain

  // ---------- reachability witnesses ----------

  // REQ-33: the commit was published, but its writer never learned that.
  val witnessPublishedWithoutReply = replies.exists(m => m.result != Lake::Publish_Result_Conflict(Lake::Conflict_Conflict) and
    not(m.file.in(awaiting)) and m.file.in(listed))
  pure val maxSteps_witnessPublishedWithoutReply = 40
  // REQ-33: a commit is still on its way to the catalog after the engine run that sent it died.
  val witnessCommitOutlivesWriter = requests.exists(r => r.file.in(stored) and started.get(r.file) < epoch)
  // REQ-37: cleanup is under way while an old file that no version lists still belongs to an open transaction.
  val witnessOwnedFileMeetsCleanup = toCheck != Set() and owned.intersect(stored).intersect(aged).exclude(listed).exclude(USER_FILES) != Set()
  pure val maxSteps_witnessOwnedFileMeetsCleanup = 40
  // REQ-37: a commit has just landed between the two looks of cleanup, and its file is already old.
  val witnessPublishedDuringCleanup = toCheck != Set() and match lastCall {
    | duckdb_lakeCatalog(op) => match op {
        | publish(a) => a.result != Lake::Publish_Result_Conflict(Lake::Conflict_Conflict) and
            a.w.added.intersect(aged).exclude(USER_FILES) != Set()
        | _ => false
      }
    | _ => false
  }
  pure val maxSteps_witnessPublishedDuringCleanup = 60
  // REQ-38: cleanup has just removed a file that no version lists and whose engine run died.
  val witnessOrphanRemoved = FILES.exists(f => f.in(started.keys()) and started.get(f) < epoch and
    not(f.in(listed)) and lastCall == duckdb_lakeFiles(Files::remove({ f: f })))
  pure val maxSteps_witnessOrphanRemoved = 60
  // REQ-34: a retired file is gone from storage while the catalog still lists it, and the engine that removed it died.
  val witnessRemovalNotRecorded = epoch > 0 and toForget == Set() and retired.exclude(stored) != Set()
  pure val maxSteps_witnessRemovalNotRecorded = 60
  val witnessConflictRefused = replies.exists(m => m.result == Lake::Publish_Result_Conflict(Lake::Conflict_Conflict))
  pure val maxSteps_witnessConflictRefused = 40
}
