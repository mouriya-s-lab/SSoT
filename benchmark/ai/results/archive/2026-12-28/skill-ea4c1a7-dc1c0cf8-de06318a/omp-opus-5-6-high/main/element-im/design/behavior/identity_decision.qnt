// @title: Trust Decisions under a Hostile Homeserver
// @hazard: The homeserver swaps the identity of a person while the user is deciding about it, so a decision made for one identity takes effect for another and a planted device reads messages meant for confirmed people only.
// @contracts: elementIm_client_encryption
module identity_decision {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import device_trust as Trust from "../.gen/contract"
  import elementIm_client_encryption as Engine from "../.gen/contract"

  pure val ROOM = "room"
  pure val GENUINE = "bobIdentity"
  pure val FORGED = "forgedIdentity"
  pure val BOB_DEVICE = "bobPhone"
  // Devices the homeserver may present for Bob: his own, and one signed by the forged identity.
  pure val CLAIMS: Engine::Claims = Map(
    BOB_DEVICE -> { owner: "bob", signers: Set(GENUINE) },
    "planted" -> { owner: "bob", signers: Set(FORGED) })
  pure val KEYS = Set("k1", "k2", "k3", "k4")

  var engine: Engine::Engine
  // Identity of Bob on the screen of the user.
  var onScreen: Set[Trust::Identity]
  // Every decision the user has made, each naming the identity it was made for, and the one on its way to the client.
  var decided: Set[Trust::Basis]
  var toApply: Set[Trust::Basis]
  // Identity the homeserver presents first; fixed for a run.
  var firstPresented: Trust::Identity
  // Messages in the order they were posted, with the audience the user had chosen at that moment.
  var posted: List[{ key: Engine::MessageKey, audience: Trust::Audience }]
  // Who was handed which key, and from which message on it opens messages.
  var handedOut: Set[{ key: Engine::MessageKey, device: str, from: int }]
  var lastCall: Call

  // ---------- contract state transition ----------

  pure def engineAfter(s: Engine::Engine, call: Call): Engine::Engine = match call {
    | elementIm_client_encryption(op) => match op {
        | observePerson(a) => { ...s, people: s.people.put(a.p,
            if (a.p.in(s.people.keys())) { ...s.people.get(a.p), current: a.i }
            else { current: a.i, basis: Trust::Basis_LetPass({ identity: a.i }) }) }
        | confirmPerson(a) => { ...s, people: s.people.put(a.p, { current: a.i, basis: Trust::Basis_Compared({ identity: a.i }) }) }
        | letPass(a) => { ...s, people: s.people.put(a.p, { current: a.i, basis: Trust::Basis_LetPass({ identity: a.i }) }) }
        | chooseAudience(a) => { ...s, audience: a.a }
        | observeRoom(a) => if (a.r.in(s.rooms.keys()) and (a.c == Engine::RoomClaim_Unencrypted or s.rooms.get(a.r) != Engine::RoomSecrecy_Unencrypted)) s
            else { ...s, rooms: s.rooms.put(a.r, if (a.c == Engine::RoomClaim_Encrypted) Engine::RoomSecrecy_NoKeyYet else Engine::RoomSecrecy_Unencrypted) }
        | sealMessage(a) => match a.result {
            | SealMessage_Result_Sealing(x) => { ...s, spent: s.spent.union(Set(x.key)),
                rooms: s.rooms.put(a.r, Engine::RoomSecrecy_Outbound({ key: x.key, holders: Engine::allowed(a.cs, a.present, s.audience, s.people) })) }
            | SealMessage_Result_Readable => s
          }
        | _ => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    engine' = engineAfter(engine, call),
  }

  action init = {
    nondet first = Set(GENUINE, FORGED).oneOf()
    all {
      engine' = Engine::initial,
      onScreen' = Set(), decided' = Set(), toApply' = Set(), firstPresented' = first,
      posted' = List(), handedOut' = Set(),
      lastCall' = NoCall,
    }
  }

  action nothingPosted = all { posted' = posted, handedOut' = handedOut }
  def bobSeen: bool = "bob".in(engine.people.keys())
  def bobNow: Trust::Regard = engine.people.get("bob")
  // The key in use for the room and the devices holding it.
  def inUse: Set[Engine::Outbound] = if (not(ROOM.in(engine.rooms.keys()))) Set() else match engine.rooms.get(ROOM) {
    | RoomSecrecy_Outbound(o) => Set(o)
    | _ => Set()
  }
  action userUnchanged = all { onScreen' = onScreen, decided' = decided, toApply' = toApply, firstPresented' = firstPresented }

  // ---------- homeserver ----------

  action presentIdentity(i: Trust::Identity): bool = all {
    if (bobSeen) bobNow.current != i else i == firstPresented,
    userUnchanged, nothingPosted,
    commit(elementIm_client_encryption(Engine::observePerson({ p: "bob", i: i }))),
  }

  action describeRoom = all {
    not(ROOM.in(engine.rooms.keys())),
    userUnchanged, nothingPosted,
    commit(elementIm_client_encryption(Engine::observeRoom({ r: ROOM, c: Engine::RoomClaim_Encrypted }))),
  }

  // ---------- user ----------

  // Comparing in person succeeds only for the identity Bob really has.
  action compareInPerson = all {
    onScreen == Set(GENUINE),
    decided' = decided.union(Set(Trust::Basis_Compared({ identity: GENUINE }))),
    toApply' = Set(Trust::Basis_Compared({ identity: GENUINE })),
    onScreen' = Set(), firstPresented' = firstPresented, nothingPosted,
    commit(NoCall),
  }

  // Acknowledges the identity shown without comparing it.
  action letItPass(i: Trust::Identity): bool = all {
    i.in(onScreen),
    decided' = decided.union(Set(Trust::Basis_LetPass({ identity: i }))),
    toApply' = Set(Trust::Basis_LetPass({ identity: i })),
    onScreen' = Set(), firstPresented' = firstPresented, nothingPosted,
    commit(NoCall),
  }

  // ---------- client ----------

  action pickAudience(a: Trust::Audience): bool = all {
    engine.audience != a,
    userUnchanged, nothingPosted,
    commit(elementIm_client_encryption(Engine::chooseAudience({ a: a }))),
  }

  // REQ-28: the person is shown together with the warning that is due.
  action showPerson = all {
    bobSeen,
    onScreen == Set(), toApply == Set(),
    onScreen' = Set(bobNow.current), decided' = decided, toApply' = toApply, firstPresented' = firstPresented, nothingPosted,
    commit(elementIm_client_encryption(Engine::checkPerson({ p: "bob", result: Trust::trustOf(Trust::Knowledge_Regard(bobNow)) }))),
  }

  // REQ-28: a decision counts only for the identity it was made for; if another one is presented by now, the user has to decide again.
  action applyDecision(d: Trust::Basis): bool = all {
    d.in(toApply),
    toApply' = Set(),
    onScreen' = onScreen, decided' = decided, firstPresented' = firstPresented, nothingPosted,
    match d {
      | Basis_Compared(x) => commit(if (x.identity == bobNow.current)
          elementIm_client_encryption(Engine::confirmPerson({ p: "bob", i: x.identity })) else NoCall)
      | Basis_LetPass(x) => commit(if (x.identity == bobNow.current)
          elementIm_client_encryption(Engine::letPass({ p: "bob", i: x.identity })) else NoCall)
    },
  }

  // The homeserver chooses which devices the client sees for this message.
  action send(presented: Set[str], k: Engine::MessageKey, renew: bool): bool = {
    val cs = CLAIMS.keys().intersect(presented).mapBy(d => CLAIMS.get(d))
    val ok = Engine::allowed(cs, Set("bob"), engine.audience, engine.people)
    val reusable = inUse.filter(o => o.holders.subseteq(ok))
    val sealing = if (reusable != Set() and not(renew))
        reusable.fold({ key: k, newHolders: ok }, (_, o) => { key: o.key, newHolders: ok.exclude(o.holders) })
      else { key: k, newHolders: ok }
    all {
      ROOM.in(engine.rooms.keys()),
      posted.length() < 4,
      (reusable != Set() and not(renew)) or not(k.in(engine.spent)),
      posted' = posted.append({ key: sealing.key, audience: engine.audience }),
      handedOut' = handedOut.union(sealing.newHolders.map(d => { key: sealing.key, device: d, from: posted.length() })),
      userUnchanged,
      commit(elementIm_client_encryption(Engine::sealMessage({ r: ROOM, present: Set("bob"), cs: cs,
        result: Engine::SealMessage_Result_Sealing(sealing) }))),
    }
  }

  // ---------- participants ----------

  pure val participant_homeserver = Set("presentIdentity", "describeRoom")
  pure val participant_user = Set("compareInPerson", "letItPass")
  pure val participant_client = Set("showPerson", "applyDecision", "pickAudience", "send")

  action step = {
    nondet i = Set(GENUINE, FORGED).oneOf()
    nondet a = Set(Trust::Audience_Everyone, Trust::Audience_ConfirmedOnly).oneOf()
    nondet d = decided.union(Set(Trust::Basis_LetPass({ identity: "" }))).oneOf()
    nondet presented = CLAIMS.keys().powerset().oneOf()
    nondet k = KEYS.oneOf()
    nondet renew = Set(true, false).oneOf()
    any {
      presentIdentity(i),
      describeRoom,
      compareInPerson,
      letItPass(i),
      pickAudience(a),
      showPerson,
      applyDecision(d),
      send(presented, k, renew),
    }
  }

  // ---------- safety on observable state ----------

  def readersOf(n: int): Set[str] =
    handedOut.filter(h => h.key == posted[n].key and h.from <= n).map(h => h.device)

  // REQ-28: apart from the first identity presented, the client goes only by decisions the user made for that very identity.
  val everyBasisWasDecided = not(bobSeen) or bobNow.basis == Trust::Basis_LetPass({ identity: firstPresented }) or
    bobNow.basis.in(decided)
  // REQ-26: only the genuine device of Bob ever reads a message sent to confirmed people, whatever keys were handed out before.
  val confirmedOnlyStaysPrivate = posted.indices().forall(n =>
    posted[n].audience == Trust::Audience_ConfirmedOnly implies readersOf(n).subseteq(Set(BOB_DEVICE)))
  val safety = everyBasisWasDecided and confirmedOnlyStaysPrivate

  // ---------- reachability witnesses ----------

  // The user compared the genuine identity, but the homeserver presents the forged one before the decision arrives.
  val witnessSwappedWhileDeciding = toApply == Set(Trust::Basis_Compared({ identity: GENUINE })) and bobNow.current == FORGED
  // The user acknowledged one identity, but another one that needs a warning is presented before the acknowledgement arrives.
  val witnessOutdatedAcknowledgement = toApply == Set(Trust::Basis_LetPass({ identity: GENUINE })) and bobNow.current == FORGED and
    Trust::trustOf(Trust::Knowledge_Regard(bobNow)) == Trust::PersonTrust_ChangedUnnoticed
  // A confirmed person carries another identity, and the device signed by it is refused.
  val witnessPlantedDeviceRefused = match lastCall {
    | elementIm_client_encryption(op) => match op {
        | sealMessage(x) => bobSeen and "planted".in(x.cs.keys()) and inUse.exists(o => o.holders == Set()) and
            engine.audience == Trust::Audience_ConfirmedOnly and
            Trust::trustOf(Trust::Knowledge_Regard(bobNow)) == Trust::PersonTrust_ChangedAfterConfirmation
        | _ => false
      }
    | _ => false
  }
  pure val maxSteps_witnessPlantedDeviceRefused = 60
  // The planted device could read the previous message but not the next one, sent to confirmed people under another key.
  val witnessKeyTakenAway = posted.indices().exists(n => n > 0 and posted[n].audience == Trust::Audience_ConfirmedOnly and
    readersOf(n) == Set(BOB_DEVICE) and "planted".in(readersOf(n - 1)))
  pure val maxSteps_witnessKeyTakenAway = 80
}
