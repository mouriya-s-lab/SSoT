// @title: DuckLake File Lifetime
// @hazard: A data file is deleted although a retained snapshot refers to it, after a commit whose reply was lost (REQ-24, REQ-25) or an expiry (REQ-26), or while an open commit adds it again (REQ-28).
// @contracts: duckdb_lakeCatalog
module lake_file_lifetime {
  import contract.* from "../.gen/contract"
  import duckdb_lakeCatalog as Lake from "../.gen/contract"

  pure val WRITERS = Set("w1", "w2")
  pure val FILES = Set("f1", "f2", "f3")
  pure val MAX_CRASHES = 2

  type Verdict = Published | Rejected
  type Request = { writer: str, base: int, added: Set[str], dropped: Set[str], attempt: int }
  type Reply = { writer: str, attempt: int, verdict: Verdict }

  var lake: Lake::Lake
  // Files that exist in object storage; deleting an absent file is harmless.
  var present: Set[str]
  // Every file ever written, with the writer and the attempt it was written for; a name is never used twice.
  var created: str -> (str, int)
  // Messages between a writer and the catalog; they outlive the writer.
  var requests: Set[Request]
  var replies: Set[Reply]
  // Writer-local tokens, cleared when that writer crashes; base is the snapshot its transaction works on.
  var base: str -> Set[Lake::SnapshotView]
  var unsent: str -> Set[str]
  var awaiting: str -> Set[str]
  // Files the maintainer deleted whose catalog record is still to be cleared.
  var toForget: Set[str]
  // Tells replies to the current commit from late ones.
  var attempt: str -> int
  var epoch: int
  var lastCall: Call

  pure def referenced(s: Lake::Lake): Set[str] =
    s.files.keys().filter(f => s.files.get(f) != Lake::Registration_ToDelete)
  def heldBy(w: str): Set[str] = unsent.get(w).union(awaiting.get(w))

  // ---------- contract state transition ----------

  pure def published(s: Lake::Lake, n: int, added: Set[str], dropped: Set[str]): Lake::Lake =
    val carried = Lake::filesOf(s.files, s.latest).exclude(dropped)
    { latest: n, retained: s.retained.union(Set(n)),
      files: s.files.keys().union(added).mapBy(f =>
        if (f.in(added)) Lake::Registration_Referenced({ snapshots: Set(n) })
        else match s.files.get(f) {
          | Registration_Referenced(r) => if (f.in(carried)) Lake::Registration_Referenced({ snapshots: r.snapshots.union(Set(n)) }) else s.files.get(f)
          | Registration_ToDelete => Lake::Registration_ToDelete
        }) }

  pure def lakeAfter(s: Lake::Lake, call: Call): Lake::Lake = match call {
    | duckdb_lakeCatalog(op) => match op {
        | publishSnapshot(a) => match a.result {
            | PublishSnapshot_Result_SnapshotNo(n) => published(s, n, a.added, a.dropped)
            | PublishSnapshot_Result_Superseded(_) => s
          }
        | expireSnapshots(a) => { ...s, retained: s.retained.exclude(a.ss),
            files: s.files.keys().mapBy(f => match s.files.get(f) {
              | Registration_Referenced(r) => if (r.snapshots.subseteq(a.ss)) Lake::Registration_ToDelete
                  else Lake::Registration_Referenced({ snapshots: r.snapshots.exclude(a.ss) })
              | Registration_ToDelete => Lake::Registration_ToDelete
            }) }
        | forgetFile(a) => { ...s, files: s.files.keys().exclude(Set(a.f)).mapBy(f => s.files.get(f)) }
        | readLatest(_) => s
        | readSnapshot(_) => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all { lastCall' = call, lake' = lakeAfter(lake, call) }
  action storageUnchanged = all { present' = present, created' = created }
  action networkUnchanged = all { requests' = requests, replies' = replies }
  action writersUnchanged = all { base' = base, unsent' = unsent, awaiting' = awaiting, attempt' = attempt, epoch' = epoch }

  action init = all {
    lake' = Lake::initial,
    present' = Set(), created' = Map(),
    requests' = Set(), replies' = Set(),
    base' = WRITERS.mapBy(_ => Set()), unsent' = WRITERS.mapBy(_ => Set()), awaiting' = WRITERS.mapBy(_ => Set()),
    attempt' = WRITERS.mapBy(_ => 0), epoch' = 0,
    toForget' = Set(),
    lastCall' = NoCall,
  }

  // ---------- writer ----------

  action beginWrite(w: str): bool = all {
    base.get(w) == Set(),
    awaiting.get(w) == Set(),
    val view = { number: lake.latest, files: Lake::filesOf(lake.files, lake.latest) }
    all {
      base' = base.put(w, Set(view)),
      commit(duckdb_lakeCatalog(Lake::readLatest({ result: view }))),
    },
    unsent' = unsent, awaiting' = awaiting, attempt' = attempt, epoch' = epoch,
    toForget' = toForget, networkUnchanged, storageUnchanged,
  }

  action writeFile(w: str, f: str): bool = all {
    base.get(w) != Set(),
    heldBy(w) == Set(),
    not(f.in(created.keys())),
    created' = created.put(f, (w, attempt.get(w))), present' = present.union(Set(f)),
    unsent' = unsent.put(w, Set(f)),
    base' = base, awaiting' = awaiting, attempt' = attempt, epoch' = epoch,
    toForget' = toForget, networkUnchanged,
    commit(NoCall),
  }

  // REQ-28: a file marked for deletion that is still there may be added again.
  action reuseFile(w: str, f: str): bool = all {
    base.get(w) != Set(),
    heldBy(w) == Set(),
    f.in(present),
    f.in(lake.files.keys()),
    lake.files.get(f) == Lake::Registration_ToDelete,
    unsent' = unsent.put(w, Set(f)),
    base' = base, awaiting' = awaiting, attempt' = attempt, epoch' = epoch,
    toForget' = toForget, networkUnchanged, storageUnchanged,
    commit(NoCall),
  }

  // A commit adds the writer's files and may drop files its base snapshot refers to.
  action sendCommit(w: str, replacing: bool): bool = all {
    unsent.get(w) != Set(),
    base.get(w) != Set(),
    requests' = requests.union(base.get(w).map(v => { writer: w, base: v.number, added: unsent.get(w),
      dropped: if (replacing) v.files.exclude(unsent.get(w)) else Set(), attempt: attempt.get(w) })),
    base' = base.put(w, Set()),
    replies' = replies,
    unsent' = unsent.put(w, Set()), awaiting' = awaiting.put(w, unsent.get(w)),
    attempt' = attempt, epoch' = epoch,
    toForget' = toForget, storageUnchanged,
    commit(NoCall),
  }

  // REQ-23: once the commit is known to be published, the writer is done and never sends it again.
  // After a certain rejection the files it wrote itself are unsent once more and can go into a commit on a newer snapshot.
  action learnOutcome(w: str): bool = all {
    replies.exists(r => r.writer == w and r.attempt == attempt.get(w)),
    val ok = replies.exists(r => r.writer == w and r.attempt == attempt.get(w) and r.verdict == Published)
    all {
      replies' = replies.filter(r => not(r.writer == w and r.attempt == attempt.get(w))),
      awaiting' = awaiting.put(w, Set()),
      unsent' = if (ok) unsent else unsent.put(w, awaiting.get(w).exclude(lake.files.keys())),
    },
    base' = base, attempt' = attempt.put(w, attempt.get(w) + 1),
    requests' = requests, epoch' = epoch,
    toForget' = toForget, storageUnchanged,
    commit(NoCall),
  }

  // REQ-24, REQ-25: without a reply the writer neither deletes its files nor sends the commit again.
  action giveUpWaiting(w: str): bool = all {
    awaiting.get(w) != Set(),
    awaiting' = awaiting.put(w, Set()),
    base' = base, attempt' = attempt.put(w, attempt.get(w) + 1),
    unsent' = unsent, epoch' = epoch,
    toForget' = toForget, networkUnchanged, storageUnchanged,
    commit(NoCall),
  }

  // REQ-24: a writer deletes only files it wrote itself, and only while no commit naming them can have been published.
  action abandonCommit(w: str): bool = all {
    unsent.get(w) != Set(),
    present' = present.exclude(unsent.get(w).exclude(lake.files.keys())), created' = created,
    unsent' = unsent.put(w, Set()),
    base' = base, awaiting' = awaiting, attempt' = attempt, epoch' = epoch,
    toForget' = toForget, networkUnchanged,
    commit(NoCall),
  }

  // ---------- catalog and network ----------

  // The request may take effect long after its writer stopped waiting; its reply may be lost.
  action applyCommit(q: Request, delivered: bool): bool = all {
    q.in(requests),
    val wins = q.base == lake.latest
    all {
      requests' = requests.exclude(Set(q)),
      replies' = if (delivered) replies.union(Set({ writer: q.writer, attempt: q.attempt, verdict: if (wins) Published else Rejected })) else replies,
      commit(duckdb_lakeCatalog(Lake::publishSnapshot({ base: q.base, added: q.added, dropped: q.dropped,
        result: if (wins) Lake::PublishSnapshot_Result_SnapshotNo(lake.latest + 1)
                else Lake::PublishSnapshot_Result_Superseded(Lake::Superseded_Superseded) }))),
    },
    toForget' = toForget, storageUnchanged, writersUnchanged,
  }

  action loseRequest(q: Request): bool = all {
    q.in(requests),
    requests' = requests.exclude(Set(q)),
    replies' = replies,
    toForget' = toForget, storageUnchanged, writersUnchanged,
    commit(NoCall),
  }

  // ---------- maintenance ----------

  // REQ-26: expiry changes the catalog only.
  action expireOld = all {
    lake.retained.size() > 1,
    toForget' = toForget, storageUnchanged, networkUnchanged, writersUnchanged,
    commit(duckdb_lakeCatalog(Lake::expireSnapshots({ ss: lake.retained.exclude(Set(lake.latest)) }))),
  }

  // REQ-26, REQ-28: a marked file is deleted only after the expiry that marked it is in the catalog, and not while a commit
  // that adds it again is open, which includes one still under way after its writer is gone. How that is found out is left to code.
  action deleteMarked(f: str): bool = all {
    f.in(lake.files.keys()),
    lake.files.get(f) == Lake::Registration_ToDelete,
    not(WRITERS.exists(w => f.in(heldBy(w)))),
    not(requests.exists(q => f.in(q.added))),
    present' = present.exclude(Set(f)), created' = created,
    toForget' = toForget.union(Set(f)),
    networkUnchanged, writersUnchanged,
    commit(NoCall),
  }

  action clearRecord(f: str): bool = all {
    f.in(toForget),
    toForget' = toForget.exclude(Set(f)),
    storageUnchanged, networkUnchanged, writersUnchanged,
    commit(duckdb_lakeCatalog(Lake::forgetFile({ f: f }))),
  }

  // ---------- crash environment ----------

  action crashWriter(w: str): bool = all {
    heldBy(w) != Set(),
    base' = base.put(w, Set()), unsent' = unsent.put(w, Set()), awaiting' = awaiting.put(w, Set()),
    attempt' = attempt.put(w, attempt.get(w) + 1), epoch' = epoch + 1,
    toForget' = toForget, networkUnchanged, storageUnchanged,
    commit(NoCall),
  }

  // ---------- participants ----------

  pure val participant_writer = Set("beginWrite", "writeFile", "reuseFile", "sendCommit", "learnOutcome", "giveUpWaiting", "abandonCommit")
  val epoch_writer = epoch
  pure val participant_catalogLink = Set("applyCommit", "loseRequest")
  pure val participant_maintainer = Set("expireOld", "deleteMarked", "clearRecord")
  pure val participant_crashEnv = Set("crashWriter")

  action step = {
    nondet w = WRITERS.oneOf()
    nondet f = FILES.oneOf()
    nondet replacing = Set(true, false).oneOf()
    nondet delivered = Set(true, false).oneOf()
    nondet q = requests.union(Set({ writer: "", base: -1, added: Set(), dropped: Set(), attempt: -1 })).oneOf()
    nondet roll = 1.to(6).oneOf()
    any {
      beginWrite(w), writeFile(w, f), reuseFile(w, f), sendCommit(w, replacing), learnOutcome(w), giveUpWaiting(w), abandonCommit(w),
      applyCommit(q, delivered), all { roll == 1, loseRequest(q) },
      expireOld, deleteMarked(f), clearRecord(f),
      all { roll == 2, epoch < MAX_CRASHES, crashWriter(w) },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-25, REQ-26: every file a retained snapshot refers to exists.
  val referencedFilesExist = referenced(lake).subseteq(present)
  // REQ-23: as long as a commit is undecided, its new files are in no other commit.
  val undecidedNeverResent = requests.forall(a => requests.forall(b =>
    a != b implies a.added.intersect(b.added).subseteq(lake.files.keys())))
  val safety = referencedFilesExist and undecidedNeverResent

  // ---------- reachability witnesses ----------

  // REQ-24, REQ-25: the commit took effect, its writer still waits, and no reply is under way.
  val witnessPublishedWithoutReply = WRITERS.exists(w =>
    awaiting.get(w).exists(f => f.in(referenced(lake)) and created.get(f) == (w, attempt.get(w))) and
    not(replies.exists(r => r.writer == w and r.attempt == attempt.get(w))))
  pure val maxSteps_witnessPublishedWithoutReply = 40
  // REQ-24: a request that can still win although its writer gave up or crashed.
  val witnessLateRequest = requests.exists(q => q.attempt < attempt.get(q.writer) and q.base == lake.latest)
  pure val maxSteps_witnessLateRequest = 40
  // REQ-24: a waiting writer is about to learn that its commit was certainly not published.
  val witnessCertainRejection = replies.exists(r => r.verdict == Rejected and r.attempt == attempt.get(r.writer) and
    awaiting.get(r.writer) != Set())
  pure val maxSteps_witnessCertainRejection = 40
  // REQ-23, REQ-24: a certainly rejected commit is sent again with the same files.
  val witnessResentAfterRejection = requests.exists(q => q.added.exists(f =>
    created.get(f)._2 < q.attempt and not(f.in(lake.files.keys()))))
  pure val maxSteps_witnessResentAfterRejection = 40
  // REQ-28: a commit that can win adds a marked file again.
  val witnessMarkedFileAddedAgain = requests.exists(q => q.base == lake.latest and q.added.exists(f => f.in(lake.files.keys())))
  pure val maxSteps_witnessMarkedFileAddedAgain = 60
  // REQ-26: a file was deleted after expiry while the latest snapshot still has all of its own.
  val witnessExpiredFileDeleted = lake.files.keys().exists(f => lake.files.get(f) == Lake::Registration_ToDelete and
    not(f.in(present))) and referenced(lake) != Set()
  pure val maxSteps_witnessExpiredFileDeleted = 60
}
