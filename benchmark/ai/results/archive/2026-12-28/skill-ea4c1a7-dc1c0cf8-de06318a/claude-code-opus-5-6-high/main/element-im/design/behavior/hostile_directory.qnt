// @title: Message Keys under a Hostile Homeserver
// @hazard: A homeserver that swaps the identity of a contact the client already knows, or lists a device of its own under the genuine identity, gets a message key without the user being warned, or gets its identity confirmed by swapping it while the user is comparing (REQ-1).
// @contracts: elementIm_homeserver_keyDirectory, elementIm_webApp_deviceTrust
module hostile_directory {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import device_trust as Rule from "../.gen/contract"
  import elementIm_homeserver_keyDirectory as Directory from "../.gen/contract"
  import elementIm_webApp_deviceTrust as Trust from "../.gen/contract"

  pure val BOB: Directory::UserId = "bob"
  pure val GENUINE = "bobIdentity"
  pure val FORGED = "serverIdentity"
  pure val BOB_DEVICES = Set("bobPhone", "bobLaptop")
  pure val SPY = "serverDevice"

  // What an honest directory holds: only what Bob really published.
  var directory: Directory::Directory
  var contacts: Trust::Contacts
  // Answers on their way to the client; the homeserver may send anything it can produce.
  var answers: Set[Directory::Listing]
  // Identity Bob showed the user in person, and lists the client is about to send with.
  var compared: Set[Directory::IdentityKey]
  var toSend: Set[Directory::Listing]
  // The identity taken over at first contact, and identities the user was warned about.
  var firstSeen: Set[Directory::IdentityKey]
  var told: Set[Directory::IdentityKey]
  // Message keys handed out, with how the contact stood at that moment.
  var sent: Set[{ offer: Directory::Listing, confirmed: bool, standing: Rule::ContactStanding, selection: Trust::Selection }]
  var lastCall: Call

  def isKnown: bool = BOB.in(contacts.pins.keys())
  def knownIs(k: Directory::IdentityKey): bool = isKnown and contacts.pins.get(BOB).known == k

  // ---------- contract state transition ----------

  pure def directoryAfter(s: Directory::Directory, call: Call): Directory::Directory = match call {
    | elementIm_homeserver_keyDirectory(op) => match op {
        | publishIdentity(a) => { ...s, identities: s.identities.put(a.u, a.k) }
        | publishDevice(a) => { ...s, devices: s.devices.put(a.d,
            { owner: a.u, vouchedBy: a.signers, stage: Directory::Published_stage_NoKeys }) }
        | _ => s
      }
    | _ => s
  }

  pure def contactsAfter(s: Trust::Contacts, call: Call): Trust::Contacts = match call {
    | elementIm_webApp_deviceTrust(op) => match op {
        | observeIdentity(a) => { pins: s.pins.put(a.u,
            if (a.u.in(s.pins.keys())) { ...s.pins.get(a.u), known: a.k } else { known: a.k, accepted: a.k, confirmed: false }) }
        | acceptIdentity(a) => { pins: s.pins.put(a.u, { known: a.k, accepted: a.k, confirmed: false }) }
        | confirmContact(a) => { pins: s.pins.put(a.u, { known: a.k, accepted: a.k, confirmed: true }) }
        | _ => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    directory' = directoryAfter(directory, call),
    contacts' = contactsAfter(contacts, call),
  }

  action clientUnchanged = all { compared' = compared, toSend' = toSend, sent' = sent, firstSeen' = firstSeen, told' = told }

  action init = all {
    directory' = Directory::initial, contacts' = Trust::initial,
    answers' = Set(), compared' = Set(), toSend' = Set(), sent' = Set(), firstSeen' = Set(), told' = Set(),
    lastCall' = NoCall,
  }

  // ---------- the contact ----------

  action publishSelf = all {
    not(BOB.in(directory.identities.keys())),
    commit(elementIm_homeserver_keyDirectory(Directory::publishIdentity({ u: BOB, k: GENUINE }))),
    answers' = answers, clientUnchanged,
  }

  action addDevice(d: Directory::DeviceKey, signed: bool): bool = all {
    BOB.in(directory.identities.keys()),
    not(d.in(directory.devices.keys())),
    commit(elementIm_homeserver_keyDirectory(Directory::publishDevice({
      u: BOB, d: d, signers: if (signed) Set(GENUINE) else Set() }))),
    answers' = answers, clientUnchanged,
  }

  action showIdentityInPerson = all {
    BOB.in(directory.identities.keys()),
    compared' = compared.union(Set(GENUINE)),
    answers' = answers, toSend' = toSend, sent' = sent, firstSeen' = firstSeen, told' = told,
    commit(NoCall),
  }

  // ---------- the homeserver, honest or not ----------

  action answerHonestly = all {
    BOB.in(directory.identities.keys()),
    val listing = {
      identity: directory.identities.get(BOB),
      devices: directory.devices.keys().filter(d => directory.devices.get(d).owner == BOB)
        .map(d => { device: d, vouchedBy: directory.devices.get(d).vouchedBy }),
    }
    all {
      answers' = answers.union(Set(listing)),
      commit(elementIm_homeserver_keyDirectory(Directory::lookUp({ u: BOB, result: listing }))),
    },
    clientUnchanged,
  }

  // The homeserver can add a device and swap the identity, but it cannot sign with the identity of Bob.
  action answerFalsely(swap: bool, spySigned: bool, keepBob: bool): bool = all {
    val genuine = if (keepBob) directory.devices.keys().map(d => { device: d, vouchedBy: directory.devices.get(d).vouchedBy }) else Set()
    val spy = { device: SPY, vouchedBy: if (spySigned) Set(FORGED) else Set() }
    answers' = answers.union(Set({ identity: if (swap) FORGED else GENUINE, devices: genuine.union(Set(spy)) })),
    clientUnchanged,
    commit(NoCall),
  }

  // ---------- the client ----------

  action receiveAnswer(l: Directory::Listing): bool = all {
    l.in(answers),
    answers' = answers.exclude(Set(l)),
    toSend' = toSend.union(Set(l)),
    firstSeen' = if (isKnown) firstSeen else Set(l.identity),
    compared' = compared, sent' = sent, told' = told,
    commit(elementIm_webApp_deviceTrust(Trust::observeIdentity({ u: BOB, k: l.identity }))),
  }

  // A list that presents another identity than the one last seen is dropped before sending.
  action dropOutdated(l: Directory::Listing): bool = all {
    l.in(toSend),
    not(knownIs(l.identity)),
    toSend' = toSend.exclude(Set(l)),
    answers' = answers, compared' = compared, sent' = sent, firstSeen' = firstSeen, told' = told,
    commit(NoCall),
  }

  action sendMessageKey(l: Directory::Listing): bool = all {
    l.in(toSend),
    knownIs(l.identity),
    val pin = contacts.pins.get(BOB)
    val standing = Trust::contactStanding(pin)
    val chosen = l.devices.filter(x => Rule::mayReceiveKeys(Trust::deviceStanding(pin, x.vouchedBy), standing))
    val warned = standing != Rule::ContactStanding_Unchanged or
      chosen.exists(x => Trust::deviceStanding(pin, x.vouchedBy) == Rule::DeviceStanding_Unvouched)
    val selection = {
      readers: chosen.map(x => x.device),
      notice: if (warned) Trust::Selection_notice_Warned else Trust::Selection_notice_Quiet,
    }
    all {
      sent' = sent.union(Set({ offer: l, confirmed: pin.confirmed, standing: standing, selection: selection })),
      told' = if (warned) told.union(Set(l.identity)) else told,
      commit(elementIm_webApp_deviceTrust(Trust::chooseReaders({ u: BOB, offer: l, result: selection }))),
    },
    toSend' = toSend.exclude(Set(l)),
    answers' = answers, compared' = compared, firstSeen' = firstSeen,
  }

  // ---------- the user ----------

  action confirmCompared(k: Directory::IdentityKey): bool = all {
    k.in(compared),
    knownIs(k),
    compared' = compared.exclude(Set(k)),
    commit(elementIm_webApp_deviceTrust(Trust::confirmContact({ u: BOB, k: k }))),
    answers' = answers, toSend' = toSend, sent' = sent, firstSeen' = firstSeen, told' = told,
  }

  // After a warning the user may settle for the new identity without comparing it.
  action acceptChange(k: Directory::IdentityKey): bool = all {
    k.in(told),
    knownIs(k),
    Trust::contactStanding(contacts.pins.get(BOB)) != Rule::ContactStanding_Unchanged,
    commit(elementIm_webApp_deviceTrust(Trust::acceptIdentity({ u: BOB, k: k }))),
    answers' = answers, clientUnchanged,
  }

  // ---------- participants ----------

  pure val participant_contact = Set("publishSelf", "addDevice", "showIdentityInPerson")
  pure val participant_homeserver = Set("answerHonestly", "answerFalsely")
  pure val participant_client = Set("receiveAnswer", "dropOutdated", "sendMessageKey")
  pure val participant_user = Set("confirmCompared", "acceptChange")

  pure val NO_LISTING: Directory::Listing = { identity: "", devices: Set() }

  action step = {
    nondet d = BOB_DEVICES.oneOf()
    nondet a = Set(true, false).oneOf()
    nondet b = Set(true, false).oneOf()
    nondet c = Set(true, false).oneOf()
    nondet answer = answers.union(Set(NO_LISTING)).oneOf()
    nondet list = toSend.union(Set(NO_LISTING)).oneOf()
    nondet k = Set(GENUINE, FORGED).oneOf()
    nondet roll = 1.to(4).oneOf()
    any {
      publishSelf, addDevice(d, a), showIdentityInPerson,
      answerHonestly, receiveAnswer(answer), dropOutdated(list), sendMessageKey(list),
      confirmCompared(k),
      all { roll == 1, answerFalsely(a, b, c) },
      all { roll == 2, acceptChange(k) },
    }
  }

  // ---------- safety on observable state ----------

  def isForeign(d: Directory::DeviceKey): bool = not(d.in(directory.devices.keys()))

  // REQ-1: whatever the homeserver answers, a confirmed identity is the one the contact published.
  val confirmedIsGenuine = (isKnown and contacts.pins.get(BOB).confirmed) implies
    Set(contacts.pins.get(BOB).accepted) == directory.identities.keys().map(u => directory.identities.get(u))
  // REQ-1: a foreign device never gets a key quietly under the genuine identity, and under a forged one only if
  // the client met the contact with it or the user was warned about it.
  val noSilentLeak = sent.forall(x =>
    (x.selection.notice == Trust::Selection_notice_Quiet and x.selection.readers.exists(r => isForeign(r))) implies
      (x.offer.identity != GENUINE and x.offer.identity.in(firstSeen.union(told))))
  val safety = confirmedIsGenuine and noSilentLeak

  // ---------- reachability witnesses ----------

  // The contact is reached quietly after the user confirmed the identity.
  val witnessQuietDelivery = sent.exists(x => x.confirmed and x.selection.readers != Set() and
    x.selection.notice == Trust::Selection_notice_Quiet)
  pure val maxSteps_witnessQuietDelivery = 40
  // The client sends while the homeserver presents another identity than the confirmed one.
  val witnessSendAfterBrokenConfirmation = sent.exists(x => x.standing == Rule::ContactStanding_ChangedConfirmed)
  pure val maxSteps_witnessSendAfterBrokenConfirmation = 60
  // A foreign device gets a key after the identity of a contact who was never confirmed is swapped.
  val witnessForeignReader = sent.exists(x => x.standing == Rule::ContactStanding_ChangedUnconfirmed and
    x.selection.readers.exists(r => isForeign(r)))
  pure val maxSteps_witnessForeignReader = 60
  // The client sends while the homeserver lists a device of its own under the genuine identity.
  val witnessForeignDeviceListed = sent.exists(x => x.offer.identity == GENUINE and
    x.standing == Rule::ContactStanding_Unchanged and x.offer.devices.exists(v => isForeign(v.device)))
  pure val maxSteps_witnessForeignDeviceListed = 40
  // The user settles for the swapped identity after the warning, and later sending is quiet.
  val witnessAcceptedSwap = sent.exists(x => x.offer.identity == FORGED and not(FORGED.in(firstSeen)) and
    x.selection.notice == Trust::Selection_notice_Quiet)
  pure val maxSteps_witnessAcceptedSwap = 80
  // The genuine identity is swapped while the user is still comparing it.
  val witnessSwapWhileComparing = GENUINE.in(compared) and knownIs(FORGED) and contacts.pins.get(BOB).accepted == GENUINE
  pure val maxSteps_witnessSwapWhileComparing = 40
  // An answer became outdated between receiving it and sending with it.
  val witnessOutdatedList = toSend.exists(l => not(knownIs(l.identity)))
}
