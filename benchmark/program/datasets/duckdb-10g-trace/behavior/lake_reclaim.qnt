// @title: Lake File Reclamation Racing Writers
// @hazard: Snapshot expiry, scheduled cleanup or orphan sweeping deletes a data file that a retained version or a write still in progress needs.
// @contracts: duckdb_engine_lakeMeta, duckdb_engine_lakeMaint
module lake_reclaim {
  import contract.* from "../.gen/contract"
  import duckdb_engine_lakeMeta as Meta from "../.gen/contract"
  import duckdb_engine_lakeMaint as Maint from "../.gen/contract"

  // Files written by this instance and by another instance sharing the lake.
  pure val LOCAL = Set("l1", "l2")
  pure val FOREIGN = Set("x1", "x2")
  pure val MIN_AGE = 2
  // Publications that register an already recorded file once more.
  pure val REGISTRATIONS = Set("a1", "a2")

  // ---------- state ----------
  var lake: Meta::Lake
  var maint: Maint::Maint
  // Whether another instance also sweeps this lake; fixed for one run.
  var shared: bool
  var lastCall: Call
  // Lake data storage: each stored file with its age.
  var stored: str -> int
  // Writers: names used, local files announced but not yet stored, and stored
  // files that are not yet published.
  var usedNames: Set[str]
  var announced: Set[str]
  var localPending: Set[str]
  var foreignPending: Set[str]
  // Cleanup and sweep hand-offs.
  var toDelete: Set[str]
  var removedByCleanup: Set[str]
  var listings: Set[str -> int]
  var looks: Set[(str -> int, Set[str])]
  var doomed: Set[str]

  pure val participant_localWriter = Set("announce", "storeLocal", "publishLocal", "registerAgain")
  pure val participant_foreignWriter = Set("storeForeign", "publishForeign", "abandonForeign")
  pure val participant_maintenance = Set("expireOld", "readScheduled", "deleteScheduled", "recordDeleted")
  pure val participant_sweeper = Set("listStorage", "readKnown", "chooseOrphans", "deleteOrphan")
  pure val participant_otherSweeper = Set("sweepElsewhere")
  pure val participant_clock = Set("tick")

  action init = all {
    lake' = Meta::initial,
    maint' = Maint::initial,
    nondet two = Set(true, false).oneOf()
    shared' = two,
    lastCall' = NoCall,
    stored' = Map(),
    usedNames' = Set(),
    announced' = Set(),
    localPending' = Set(),
    foreignPending' = Set(),
    toDelete' = Set(),
    removedByCleanup' = Set(),
    listings' = Set(),
    looks' = Set(),
    doomed' = Set(),
  }

  action keepWriters = all {
    shared' = shared,
    usedNames' = usedNames, announced' = announced,
    localPending' = localPending, foreignPending' = foreignPending,
  }

  action keepCleanup = all { toDelete' = toDelete, removedByCleanup' = removedByCleanup }

  action keepSweep = all { listings' = listings, looks' = looks, doomed' = doomed }

  action callMeta(c: Meta::Call): bool = lastCall' = duckdb_engine_lakeMeta(c)

  action callMaint(c: Maint::Call): bool = lastCall' = duckdb_engine_lakeMaint(c)

  def liveVersions(l: Meta::Lake): Set[int] =
    1.to(l.snapshots.length()).filter(v => not(l.expired.contains(v)))

  def usedByVersions(l: Meta::Lake, vs: Set[int]): Set[str] =
    vs.map(v => l.snapshots[v - 1].files).flatten()

  def scheduled(l: Meta::Lake): Set[str] =
    l.reclaim.keys().filter(f => l.reclaim.get(f) == Meta::Reclaim_Scheduled)

  def removeFiles(files: str -> int, gone: Set[str]): str -> int =
    files.keys().exclude(gone).mapBy(f => files.get(f))

  // Publishing a new version that adds one file and may replace older ones.
  action publishFile(id: str, f: str, removed: Set[str]): bool = all {
    val newest = lake.snapshots.length()
    val p = { at: newest + 1, commit: id, changes: Set(), added: Set(f), removed: removed }
    val res = if (p.added.intersect(lake.reclaim.keys()) != Set()) Meta::Published_FileGone
              else Meta::Published_Published
    val newestFiles = if (newest == 0) Set() else lake.snapshots[newest - 1].files
    all {
      callMeta(Meta::publish({ expected: newest, p: p, result: res })),
      lake' = if (res != Meta::Published_Published) lake
              else { ...lake, snapshots: lake.snapshots.append({
                       at: p.at, commit: id, changes: Set(),
                       files: newestFiles.exclude(removed).union(Set(f)) }) },
    },
  }

  // ---------- local writer ----------
  action announce(f: str): bool = all {
    shared' = shared,
    not(usedNames.contains(f)),
    callMaint(Maint::protect({ f: f })),
    maint' = { protected: maint.protected.union(Set(f)) },
    usedNames' = usedNames.union(Set(f)),
    announced' = announced.union(Set(f)),
    localPending' = localPending, foreignPending' = foreignPending,
    lake' = lake, stored' = stored,
    keepCleanup, keepSweep,
  }

  action storeLocal(f: str): bool = all {
    shared' = shared,
    f.in(announced),
    stored' = stored.put(f, 0),
    announced' = announced.exclude(Set(f)),
    localPending' = localPending.union(Set(f)),
    lastCall' = NoCall,
    usedNames' = usedNames, foreignPending' = foreignPending,
    lake' = lake, maint' = maint,
    keepCleanup, keepSweep,
  }

  action publishLocal(f: str, removed: Set[str]): bool = all {
    shared' = shared,
    f.in(localPending),
    publishFile(f, f, removed),
    localPending' = localPending.exclude(Set(f)),
    usedNames' = usedNames, announced' = announced, foreignPending' = foreignPending,
    stored' = stored, maint' = maint,
    keepCleanup, keepSweep,
  }

  // A file that some version already uses or used is registered once more.
  // The record refuses it once it awaits deletion. Files that were never
  // recorded are out of scope here.
  action registerAgain(id: str, f: str, removed: Set[str]): bool = all {
    not(lake.snapshots.indices().exists(i => lake.snapshots[i].commit == id)),
    lake.snapshots.indices().exists(i => lake.snapshots[i].files.contains(f)),
    publishFile(id, f, removed),
    keepWriters,
    stored' = stored, maint' = maint,
    keepCleanup, keepSweep,
  }

  // ---------- writer in another instance ----------
  action storeForeign(f: str): bool = all {
    shared' = shared,
    not(usedNames.contains(f)),
    stored' = stored.put(f, 0),
    usedNames' = usedNames.union(Set(f)),
    foreignPending' = foreignPending.union(Set(f)),
    lastCall' = NoCall,
    announced' = announced, localPending' = localPending,
    lake' = lake, maint' = maint,
    keepCleanup, keepSweep,
  }

  action publishForeign(f: str, removed: Set[str]): bool = all {
    shared' = shared,
    f.in(foreignPending),
    publishFile(f, f, removed),
    foreignPending' = foreignPending.exclude(Set(f)),
    usedNames' = usedNames, announced' = announced, localPending' = localPending,
    stored' = stored, maint' = maint,
    keepCleanup, keepSweep,
  }

  // The other instance stops and will never publish: its file is now an orphan.
  action abandonForeign(f: str): bool = all {
    shared' = shared,
    f.in(foreignPending),
    foreignPending' = foreignPending.exclude(Set(f)),
    lastCall' = NoCall,
    usedNames' = usedNames, announced' = announced, localPending' = localPending,
    lake' = lake, maint' = maint, stored' = stored,
    keepCleanup, keepSweep,
  }

  // Domain assumption: a writer the sweeper cannot see publishes or gives up
  // before its unpublished file reaches the age limit. That is every writer of
  // another instance, and, when another instance sweeps too, this instance's.
  action tick = all {
    val unseen = if (shared) foreignPending.union(localPending) else foreignPending
    all {
      unseen.forall(f => stored.get(f) + 1 < MIN_AGE),
      stored.keys().exists(f => stored.get(f) < MIN_AGE),
    },
    stored' = stored.keys().mapBy(f => if (stored.get(f) < MIN_AGE) stored.get(f) + 1 else stored.get(f)),
    lastCall' = NoCall,
    lake' = lake, maint' = maint,
    keepWriters, keepCleanup, keepSweep,
  }

  // Another instance's sweep knows the lake record but not what this instance
  // announced. Its storage listing and record read are taken as one step.
  action sweepElsewhere(f: str): bool = all {
    shared,
    stored.keys().contains(f),
    stored.get(f) >= MIN_AGE,
    val known = usedByVersions(lake, liveVersions(lake)).union(scheduled(lake))
    all {
      not(known.contains(f)),
      callMeta(Meta::knownFiles({ result: known })),
    },
    stored' = removeFiles(stored, Set(f)),
    lake' = lake, maint' = maint,
    keepWriters, keepCleanup, keepSweep,
  }

  // ---------- expiry and scheduled cleanup ----------
  action expireOld(vs: Set[int]): bool = all {
    vs != Set(),
    vs.subseteq(liveVersions(lake).exclude(Set(lake.snapshots.length()))),
    val still = usedByVersions(lake, liveVersions(lake).exclude(vs))
    val freed = usedByVersions(lake, vs).exclude(still).exclude(lake.reclaim.keys())
    all {
      callMeta(Meta::expire({ versions: vs })),
      lake' = { ...lake,
                expired: lake.expired.union(vs),
                reclaim: lake.reclaim.keys().union(freed).mapBy(f =>
                  if (freed.contains(f)) Meta::Reclaim_Scheduled else lake.reclaim.get(f)) },
    },
    stored' = stored, maint' = maint,
    keepWriters, keepCleanup, keepSweep,
  }

  // Only what the committed record schedules is deleted.
  action readScheduled = all {
    callMeta(Meta::scheduledFiles({ result: scheduled(lake) })),
    toDelete' = scheduled(lake),
    removedByCleanup' = Set(),
    lake' = lake, stored' = stored, maint' = maint,
    keepWriters, keepSweep,
  }

  action deleteScheduled(f: str): bool = all {
    f.in(toDelete),
    stored' = removeFiles(stored, Set(f)),
    toDelete' = toDelete.exclude(Set(f)),
    removedByCleanup' = removedByCleanup.union(Set(f)),
    lastCall' = NoCall,
    lake' = lake, maint' = maint,
    keepWriters, keepSweep,
  }

  action recordDeleted = all {
    removedByCleanup != Set(),
    removedByCleanup.subseteq(scheduled(lake)),
    callMeta(Meta::markDeleted({ files: removedByCleanup })),
    lake' = { ...lake, reclaim: lake.reclaim.keys().mapBy(f =>
                if (removedByCleanup.contains(f)) Meta::Reclaim_Deleted else lake.reclaim.get(f)) },
    removedByCleanup' = Set(),
    toDelete' = toDelete,
    stored' = stored, maint' = maint,
    keepWriters, keepSweep,
  }

  // ---------- orphan sweep ----------
  // Storage is listed first and the lake record is read afterwards.
  action listStorage = all {
    stored.keys() != Set(),
    listings' = Set(stored),
    lastCall' = NoCall,
    looks' = looks, doomed' = doomed,
    lake' = lake, stored' = stored, maint' = maint,
    keepWriters, keepCleanup,
  }

  action readKnown(listing: str -> int): bool = all {
    listing.in(listings),
    val known = usedByVersions(lake, liveVersions(lake)).union(scheduled(lake))
    all {
      callMeta(Meta::knownFiles({ result: known })),
      looks' = Set((listing, known)),
    },
    listings' = Set(),
    doomed' = doomed,
    lake' = lake, stored' = stored, maint' = maint,
    keepWriters, keepCleanup,
  }

  action chooseOrphans(listing: str -> int, known: Set[str], all_eligible: bool): bool = all {
    (listing, known).in(looks),
    val eligible = listing.keys().filter(f =>
      listing.get(f) >= MIN_AGE and not(known.contains(f)) and not(maint.protected.contains(f)))
    val chosen = if (all_eligible) eligible else Set()
    all {
      callMaint(Maint::orphans({ s: { listing: listing, known: known, minAge: MIN_AGE }, result: chosen })),
      doomed' = doomed.union(chosen),
    },
    looks' = Set(),
    listings' = listings,
    lake' = lake, stored' = stored, maint' = maint,
    keepWriters, keepCleanup,
  }

  action deleteOrphan(f: str): bool = all {
    f.in(doomed),
    stored' = removeFiles(stored, Set(f)),
    doomed' = doomed.exclude(Set(f)),
    lastCall' = NoCall,
    listings' = listings, looks' = looks,
    lake' = lake, maint' = maint,
    keepWriters, keepCleanup,
  }

  action step = {
    nondet lf = LOCAL.oneOf()
    nondet ff = FOREIGN.oneOf()
    nondet af = LOCAL.union(FOREIGN).oneOf()
    nondet removed = LOCAL.union(FOREIGN).powerset().oneOf()
    nondet id = REGISTRATIONS.oneOf()
    nondet vs = 1.to(3).powerset().oneOf()
    nondet l = listings.union(Set(Map())).oneOf()
    nondet x = looks.union(Set((Map(), Set("")))).oneOf()
    nondet every = Set(true, false).oneOf()
    nondet abandonRoll = 1.to(3).oneOf()
    any {
      announce(lf),
      storeLocal(lf),
      publishLocal(lf, removed),
      registerAgain(id, af, removed),
      storeForeign(ff),
      publishForeign(ff, removed),
      all { abandonRoll == 1, abandonForeign(ff) },
      tick,
      expireOld(vs),
      readScheduled,
      deleteScheduled(af),
      recordDeleted,
      listStorage,
      readKnown(l),
      chooseOrphans(x._1, x._2, every),
      deleteOrphan(af),
      sweepElsewhere(af),
    }
  }

  // ---------- safety ----------
  val retainedFilesPresent =
    usedByVersions(lake, liveVersions(lake)).subseteq(stored.keys())
  val writesInProgressPresent =
    localPending.union(foreignPending).subseteq(stored.keys())
  val safety = retainedFilesPresent and writesInProgressPresent

  // ---------- reachability ----------
  val witnessScheduledDeleted =
    lake.reclaim.keys().exists(f => lake.reclaim.get(f) == Meta::Reclaim_Deleted)
  val witnessSharedFileKept = lake.expired.exists(v =>
    lake.snapshots[v - 1].files.intersect(usedByVersions(lake, liveVersions(lake))) != Set())
  val witnessOrphanSwept = match lastCall {
    | duckdb_engine_lakeMaint(c) => match c {
        | orphans(p) => p.result != Set()
        | _ => false
      }
    | _ => false
  }
  // With no other sweeper, this instance's sweep removed a file no version ever used.
  val witnessOrphanDeleted = not(shared) and usedNames.exists(f =>
    not(stored.keys().contains(f)) and not(announced.contains(f)) and
    not(lake.snapshots.indices().exists(i => lake.snapshots[i].files.contains(f))))
  val witnessReRegistrationRefused = match lastCall {
    | duckdb_engine_lakeMeta(c) => match c {
        | publish(p) => p.result == Meta::Published_FileGone
        | _ => false
      }
    | _ => false
  }
  // A file that was listed while unpublished is published before the record is read.
  val witnessPublishedBetweenListAndRead = match lastCall {
    | duckdb_engine_lakeMeta(c) => match c {
        | publish(p) => listings.exists(l => p.p.added.exists(f => l.keys().contains(f)))
        | _ => false
      }
    | _ => false
  }
  // This instance's sweep spares a listed, unknown, old file it announced.
  val witnessAnnouncedOldFileSpared = match lastCall {
    | duckdb_engine_lakeMaint(c) => match c {
        | orphans(p) => p.s.listing.keys().exists(f =>
            p.s.listing.get(f) >= MIN_AGE and not(p.s.known.contains(f)) and localPending.contains(f))
        | _ => false
      }
    | _ => false
  }
  // Another instance's unfinished file is listed, unknown and spared for being young.
  val witnessYoungForeignSpared = match lastCall {
    | duckdb_engine_lakeMaint(c) => match c {
        | orphans(p) => p.s.listing.keys().exists(f =>
            p.s.listing.get(f) < MIN_AGE and not(p.s.known.contains(f)) and foreignPending.contains(f))
        | _ => false
      }
    | _ => false
  }
  // An old published file of another instance is spared because it is known.
  val witnessKnownOldSpared = match lastCall {
    | duckdb_engine_lakeMaint(c) => match c {
        | orphans(p) => p.s.listing.keys().exists(f =>
            p.s.listing.get(f) >= MIN_AGE and p.s.known.contains(f) and not(maint.protected.contains(f)))
        | _ => false
      }
    | _ => false
  }
  pure val maxSteps_witnessYoungForeignSpared = 40
  pure val maxSteps_witnessKnownOldSpared = 40
  pure val maxSteps_witnessScheduledDeleted = 40
  pure val maxSteps_witnessReRegistrationRefused = 40
  pure val maxSteps_witnessSharedFileKept = 40
  pure val maxSteps_witnessOrphanSwept = 40
  pure val maxSteps_witnessOrphanDeleted = 80
  pure val maxSteps_witnessPublishedBetweenListAndRead = 40
  pure val maxSteps_witnessAnnouncedOldFileSpared = 40
}
