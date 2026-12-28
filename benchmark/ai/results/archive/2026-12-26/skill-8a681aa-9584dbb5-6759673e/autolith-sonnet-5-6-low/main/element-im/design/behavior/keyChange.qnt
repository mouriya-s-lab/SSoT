// @title: Device Key Change While A Query Is In Flight
// @hazard: An answer taken before a second key change arrives after its notice, and the client keeps the old key as current (REQ-8).
// @contracts: elementIm_homeserver_keyDirectory, elementIm_webApp_deviceTrust
module keyChange {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import elementIm_homeserver_keyDirectory as Keys from "../.gen/contract"
  import elementIm_webApp_deviceTrust as Trust from "../.gen/contract"

  pure val PEER = "p1"
  pure val DEVICE = "d1"
  pure val KEYS = Set("k1", "k2")

  var directory: Keys::Directory
  var trust: Trust::Trust
  // Published changes not yet announced.
  var toAnnounce: Set[Keys::IdentityKey]
  // Notices in flight to the client.
  var notices: Set[Keys::IdentityKey]
  // Answers in flight to the client.
  var answers: Set[Keys::IdentityKey]
  // The client heard of a change that no query it has sent covers.
  var outdated: bool
  var lastCall: Call

  action init = all {
    directory' = Keys::initial, trust' = Trust::initial,
    toAnnounce' = Set(), notices' = Set(), answers' = Set(), outdated' = false, lastCall' = NoCall,
  }

  action publishKey(k: Keys::IdentityKey): bool = all {
    not(directory.published.keys().contains(DEVICE) and directory.published.get(DEVICE) == k),
    directory' = { published: directory.published.put(DEVICE, k) },
    toAnnounce' = Set(k),
    trust' = trust, notices' = notices, answers' = answers, outdated' = outdated,
    lastCall' = elementIm_homeserver_keyDirectory(Keys::publish({ d: DEVICE, k: k })),
  }

  action announceChange(k: Keys::IdentityKey): bool = all {
    k.in(toAnnounce),
    toAnnounce' = toAnnounce.exclude(Set(k)), notices' = notices.union(Set(k)),
    directory' = directory, trust' = trust, answers' = answers, outdated' = outdated,
    lastCall' = elementIm_homeserver_keyDirectory(Keys::announce({ d: DEVICE, k: k })),
  }

  action hearNotice(k: Keys::IdentityKey): bool = all {
    k.in(notices),
    notices' = notices.exclude(Set(k)), outdated' = true,
    directory' = directory, trust' = trust, toAnnounce' = toAnnounce, answers' = answers, lastCall' = NoCall,
  }

  // One query at a time: a notice heard meanwhile asks again afterwards.
  action sendQuery = all {
    outdated, answers == Set(), directory.published.keys().contains(DEVICE),
    answers' = Set(directory.published.get(DEVICE)), outdated' = false,
    directory' = directory, trust' = trust, toAnnounce' = toAnnounce, notices' = notices,
    lastCall' = elementIm_homeserver_keyDirectory(Keys::query(
      { d: DEVICE, result: Keys::Query_Result_IdentityKey(directory.published.get(DEVICE)) })),
  }

  action applyAnswer(k: Keys::IdentityKey): bool = all {
    k.in(answers),
    answers' = answers.exclude(Set(k)),
    trust' = { listed: trust.listed.put(DEVICE, { owner: PEER, validSigner: Nil }),
               current: trust.current.put(PEER, k), verified: trust.verified },
    directory' = directory, toAnnounce' = toAnnounce, notices' = notices, outdated' = outdated,
    lastCall' = elementIm_webApp_deviceTrust(Trust::learnDirectory(
      { u: PEER, i: k, d: DEVICE, sig: Nil })),
  }

  pure val participant_owner = Set("publishKey")
  pure val participant_homeserver = Set("announceChange")
  pure val participant_client = Set("hearNotice", "sendQuery", "applyAnswer")

  action step = {
    nondet k = KEYS.oneOf()
    any { publishKey(k), announceChange(k), hearNotice(k), sendQuery, applyAnswer(k) }
  }

  def settled: bool = toAnnounce == Set() and notices == Set() and answers == Set() and not(outdated)
  // REQ-8: once everything in flight has landed, the client holds the published key.
  val safety = (settled and directory.published.keys().contains(DEVICE)) implies
    (trust.current.keys().contains(PEER) and trust.current.get(PEER) == directory.published.get(DEVICE))

  val witnessSettled = settled and trust.current.keys().contains(PEER)
  val witnessOvertakenAnswer = answers.exists(k => directory.published.get(DEVICE) != k)
}
