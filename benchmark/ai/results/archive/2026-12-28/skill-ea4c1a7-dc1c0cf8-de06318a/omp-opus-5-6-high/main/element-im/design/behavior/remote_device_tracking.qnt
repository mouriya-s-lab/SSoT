// @title: Tracking Devices of Remote People
// @hazard: A device roster of a remote person is served although no room is shared any more, or although that person made a change that was announced here and is no longer on its way.
// @contracts: elementIm_homeserver_deviceDirectory
module remote_device_tracking {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import elementIm_homeserver_deviceDirectory as Directory from "../.gen/contract"

  // Devices of the remote person after each change.
  pure val ROSTERS: int -> Set[Directory::DeviceId] = Map(
    0 -> Set("phone"), 1 -> Set("phone", "laptop"), 2 -> Set("laptop"))
  // What each change does to the devices.
  pure val CHANGES: List[Directory::DeviceId -> Directory::DeviceChange] =
    List(Map("laptop" -> Directory::DeviceChange_Added), Map("phone" -> Directory::DeviceChange_Removed))

  pure def rosterAt(v: int): Directory::Current = { version: v, devices: ROSTERS.get(v) }

  var directory: Directory::Directory
  // Whether this homeserver has a room in common with the person.
  var sharesRoom: bool
  // Joins and departures of this homeserver on their way to the remote one, oldest first.
  var membershipNews: List[bool]
  // Remote homeserver: whether it announces changes here, and for each change made so far whether it was announced here.
  var announcing: bool
  var changes: List[bool]
  // Notices are kept by the remote homeserver until they are acknowledged.
  var notices: Set[Directory::Change]
  // Exchanges in progress.
  var requests: Set[int]
  var answers: Set[{ askedFor: int, roster: Directory::Current }]
  var lastCall: Call

  // ---------- contract state transition ----------

  pure def directoryAfter(s: Directory::Directory, call: Call): Directory::Directory = match call {
    | elementIm_homeserver_deviceDirectory(op) => match op {
        | startContact(a) => { ...s, doubts: s.doubts + 1,
            listings: s.listings.put(a.p, Directory::Listing_Doubted({ since: s.doubts + 1 })) }
        | endContact(a) => { ...s, listings: s.listings.keys().exclude(Set(a.p)).mapBy(p => s.listings.get(p)) }
        | noteChange(a) => if (not(a.p.in(s.listings.keys()))) s else {
            val upcoming = Directory::afterChange(s.listings.get(a.p), a.c, s.doubts + 1)
            { ...s, listings: s.listings.put(a.p, upcoming),
              doubts: match upcoming { | Listing_Doubted(_) => s.doubts + 1 | _ => s.doubts } } }
        | recordRoster(a) => if (not(a.p.in(s.listings.keys()))) s else
            { ...s, listings: s.listings.put(a.p, Directory::afterRoster(s.listings.get(a.p), a.askedFor, a.roster)) }
        | _ => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    directory' = directoryAfter(directory, call),
  }

  action init = all {
    directory' = Directory::initial,
    sharesRoom' = false, membershipNews' = List(),
    announcing' = false, changes' = List(),
    notices' = Set(), requests' = Set(), answers' = Set(),
    lastCall' = NoCall,
  }

  def tracked: bool = "bob".in(directory.listings.keys())
  def remoteVersion: int = changes.length()
  action remoteUnchanged = all { announcing' = announcing, changes' = changes }
  action roomsUnchanged = all { sharesRoom' = sharesRoom, membershipNews' = membershipNews }

  // ---------- shared rooms ----------

  // REQ-21: tracking begins and ends in the same step that records the shared room here; the remote homeserver hears of it later.
  action meetInRoom = all {
    not(sharesRoom),
    membershipNews.length() < 2,
    sharesRoom' = true, membershipNews' = membershipNews.append(true),
    remoteUnchanged, notices' = notices, requests' = requests, answers' = answers,
    commit(elementIm_homeserver_deviceDirectory(Directory::startContact({ p: "bob" }))),
  }

  // REQ-21: without a shared room the record is dropped.
  action partFromRoom = all {
    sharesRoom,
    membershipNews.length() < 2,
    sharesRoom' = false, membershipNews' = membershipNews.append(false),
    remoteUnchanged, notices' = notices, requests' = requests, answers' = answers,
    commit(elementIm_homeserver_deviceDirectory(Directory::endContact({ p: "bob" }))),
  }

  // ---------- remote homeserver ----------

  // Hearing of a new shared room makes it announce later changes, not earlier ones.
  action hearMembership = all {
    membershipNews != List(),
    sharesRoom' = sharesRoom, membershipNews' = membershipNews.tail(),
    announcing' = membershipNews.head(),
    changes' = changes, notices' = notices, requests' = requests, answers' = answers,
    commit(NoCall),
  }

  action changeDevices = all {
    remoteVersion < CHANGES.length(),
    changes' = changes.append(announcing),
    notices' = if (announcing) notices.union(Set({ previous: remoteVersion, version: remoteVersion + 1, devices: CHANGES[remoteVersion] })) else notices,
    announcing' = announcing, roomsUnchanged, requests' = requests, answers' = answers,
    commit(NoCall),
  }

  action answerRequest(askedFor: int): bool = all {
    askedFor.in(requests),
    requests' = requests.exclude(Set(askedFor)),
    answers' = answers.union(Set({ askedFor: askedFor, roster: rosterAt(remoteVersion) })),
    remoteUnchanged, roomsUnchanged, notices' = notices,
    commit(NoCall),
  }

  // ---------- this homeserver ----------

  // REQ-20: a notice that does not follow the recorded version puts the roster in doubt.
  action takeNotice(c: Directory::Change): bool = all {
    c.in(notices),
    notices' = notices.exclude(Set(c)),
    remoteUnchanged, roomsUnchanged, requests' = requests, answers' = answers,
    commit(elementIm_homeserver_deviceDirectory(Directory::noteChange({ p: "bob", c: c }))),
  }

  // Devices of the person are needed here; they come from the record, or a full roster is requested for the doubt named in the reply.
  // REQ-20, REQ-21: nothing is served while the roster is in doubt or the person is not tracked.
  action askForDevices = {
    val reply = if (tracked) Directory::served(directory.listings.get("bob")) else Directory::Lookup_NotTracked
    all {
      requests' = match reply {
        | Lookup_Ask(q) => requests.union(Set(q.doubt))
        | _ => requests
      },
      remoteUnchanged, roomsUnchanged, notices' = notices, answers' = answers,
      commit(elementIm_homeserver_deviceDirectory(Directory::lookUp({ p: "bob", result: reply }))),
    }
  }

  action takeAnswer(a: { askedFor: int, roster: Directory::Current }): bool = all {
    a.in(answers),
    answers' = answers.exclude(Set(a)),
    remoteUnchanged, roomsUnchanged, notices' = notices, requests' = requests,
    commit(elementIm_homeserver_deviceDirectory(Directory::recordRoster({ p: "bob", askedFor: a.askedFor, roster: a.roster }))),
  }

  // ---------- participants ----------

  pure val participant_homeserver = Set("meetInRoom", "partFromRoom", "takeNotice", "askForDevices", "takeAnswer")
  pure val participant_remoteHomeserver = Set("hearMembership", "changeDevices", "answerRequest")

  action step = {
    nondet c = notices.union(Set({ previous: -1, version: 0, devices: Map() })).oneOf()
    nondet n = requests.union(Set(-1)).oneOf()
    nondet a = answers.union(Set({ askedFor: -1, roster: rosterAt(0) })).oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      meetInRoom,
      hearMembership,
      all { roll <= 3, changeDevices },
      answerRequest(n),
      takeNotice(c),
      all { roll <= 5, askForDevices },
      takeAnswer(a),
      all { roll <= 2, partFromRoom },
    }
  }

  // ---------- safety on observable state ----------

  // Version of the served roster, -1 while nothing is served.
  def servedVersion: int = if (not(tracked)) -1 else match directory.listings.get("bob") {
    | Listing_Current(r) => r.version
    | Listing_Doubted(_) => -1
  }
  def openDoubt: int = if (not(tracked)) -1 else match directory.listings.get("bob") {
    | Listing_Current(_) => -1
    | Listing_Doubted(d) => d.since
  }

  // REQ-21: a roster is served only while a room is shared.
  val servedOnlyWithSharedRoom = servedVersion >= 0 implies sharesRoom
  // REQ-20: a served roster holds the devices of the person as of one version, and every newer change that was announced here has a notice still on its way.
  // A change made before the remote homeserver heard of the shared room is never announced and stays undetected until the next one.
  val announcedChangesAreReflected = servedVersion >= 0 implies all {
    Directory::served(directory.listings.get("bob")) == Directory::Lookup_Known({ devices: ROSTERS.get(servedVersion) }),
    changes.indices().forall(i => (i >= servedVersion and changes[i]) implies notices.exists(c => c.version == i + 1)),
  }
  val safety = servedOnlyWithSharedRoom and announcedChangesAreReflected

  // ---------- reachability witnesses ----------

  // An answer requested for an earlier doubt is still arriving, and it is outdated.
  val witnessOutdatedAnswerArrives = answers.exists(a => a.askedFor < openDoubt and a.roster.version < remoteVersion)
  // REQ-20: a notice skipping the version on record is about to arrive.
  val witnessGapAhead = servedVersion >= 0 and notices.exists(c => c.previous > servedVersion)
  // REQ-21: contact begins anew while an answer from the earlier contact is still arriving.
  val witnessReunionWithOldAnswer = answers != Set() and match lastCall {
    | elementIm_homeserver_deviceDirectory(op) => match op { | startContact(_) => true | _ => false }
    | _ => false
  }
  // The open window: a change made before the remote homeserver heard of the shared room is never announced.
  val witnessChangeNeverAnnounced = servedVersion >= 0 and servedVersion < remoteVersion and notices == Set() and
    announcing and membershipNews == List()
}
