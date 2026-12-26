// @title: Room Key Sharing
// @hazard: The homeserver swaps a member's identity or slips in a device, and message keys reach a device that the sender's choices exclude (REQ-1, REQ-15, REQ-25).
// @contracts: elementIM_webApp_cryptoEngine
module room_key_sharing {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import device_trust as Trust from "../.gen/contract"
  import elementIM_webApp_cryptoEngine as Engine from "../.gen/contract"

  pure val BOB = "bob"
  pure val REAL = "bobsIdentity"
  // Two forgeries, so that the homeserver can claim one while the user is still answering about the other.
  pure val FORGED = "forgedIdentity"
  pure val FORGED_AGAIN = "forgedAgainIdentity"
  pure val IDENTITIES = Set(REAL, FORGED, FORGED_AGAIN)
  pure val PHONE: Trust::Device = { key: "phone", owner: BOB, signer: Some(REAL) }
  pure val IMPOSTOR: Trust::Device = { key: "impostor", owner: BOB, signer: Some(FORGED) }
  pure val UNSIGNED: Trust::Device = { key: "unsigned", owner: BOB, signer: Nil }
  pure val DEVICES = Set(PHONE, IMPOSTOR, UNSIGNED)
  pure val KEYS = Set("k1", "k2", "k3", "k4")

  var engine: Engine::Engine
  // The identity the homeserver currently claims for Bob; it may lie at any time.
  var claimed: Trust::Identity
  // The identity change on the user's screen, with the turn it refers to, and the answer on its way back.
  var prompts: Set[(int, Trust::Identity)]
  var answers: Set[(int, Trust::Identity)]
  // The identity the user last settled on for Bob, by answering or by meeting him.
  var settled: Opt[Trust::Identity]
  // Client-side handoffs: a fetched device list, a key ready for use.
  var toShare: Set[Set[Trust::Device]]
  var ready: Set[str]
  // Sent messages: the key, the policy the sender had chosen, and what the sender accepted as Bob's identity then.
  var sent: Set[{ key: str, policy: Trust::Policy, identity: Opt[Trust::Identity] }]
  var lastCall: Call

  def isMet: bool = BOB.in(engine.regards.keys())
  def accepted: Opt[Trust::Identity] = if (isMet) Some(engine.regards.get(BOB).known.identity) else Nil
  def turn: int = engine.regards.get(BOB).turn

  // ---------- contract state transition ----------

  pure def resettled(s: Engine::Engine, u: str, k: Trust::Known): Engine::Engine = {
    val turns = if (u.in(s.regards.keys())) s.regards.get(u).turn + 1 else 0
    { ...s, regards: s.regards.put(u, { known: k, turn: turns }) }
  }

  pure def engineAfter(s: Engine::Engine, call: Call): Engine::Engine = match call {
    | elementIM_webApp_cryptoEngine(op) => match op {
        | meet(a) => resettled(s, a.u, { identity: a.i, basis: Trust::Basis_FirstSeen })
        | accept(a) =>
            if (a.result == Engine::Acceptance_Superseded) s
            else resettled(s, a.u, { identity: a.i, basis: Trust::Basis_FirstSeen })
        | verify(a) => resettled(s, a.u, { identity: a.i, basis: Trust::Basis_Verified })
        | choosePolicy(a) => { ...s, policy: a.p }
        | share(a) => { ...s, holders: s.holders.put(a.k, Engine::recipients(s.policy, s.regards, a.listed)) }
        | seal(_) => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all { lastCall' = call, engine' = engineAfter(engine, call) }

  action userUnchanged = all { prompts' = prompts, answers' = answers, settled' = settled }
  action sendingUnchanged = all { toShare' = toShare, ready' = ready, sent' = sent }

  action init = all {
    engine' = Engine::initial,
    claimed' = REAL,
    prompts' = Set(), answers' = Set(), settled' = Nil,
    toShare' = Set(), ready' = Set(), sent' = Set(),
    lastCall' = NoCall,
  }

  // ---------- homeserver ----------

  action swapIdentity(i: Trust::Identity): bool = all {
    i != claimed,
    claimed' = i,
    userUnchanged, sendingUnchanged,
    commit(NoCall),
  }

  // The homeserver decides which devices it lists.
  action listDevices(ds: Set[Trust::Device]): bool = all {
    toShare == Set(),
    toShare' = Set(ds), ready' = ready, sent' = sent,
    claimed' = claimed, userUnchanged,
    commit(NoCall),
  }

  // ---------- client ----------

  action meetBob = all {
    not(isMet),
    claimed' = claimed, userUnchanged, sendingUnchanged,
    commit(elementIM_webApp_cryptoEngine(Engine::meet({ u: BOB, i: claimed }))),
  }

  // Warn about an identity the user has not settled on; a newer claim takes the place of the warning on screen.
  action warnUser = all {
    isMet,
    answers == Set(),
    Some(claimed) != accepted and Some(claimed) != settled,
    prompts != Set((turn, claimed)),
    prompts' = Set((turn, claimed)), answers' = answers, settled' = settled,
    claimed' = claimed, sendingUnchanged,
    commit(NoCall),
  }

  // The answer carries what was shown, not whatever the homeserver claims by now.
  action applyAnswer(a: (int, Trust::Identity)): bool = all {
    a.in(answers),
    val res = if (isMet and turn == a._1) Engine::Acceptance_Applied else Engine::Acceptance_Superseded
    all {
      answers' = answers.exclude(Set(a)), prompts' = prompts, settled' = settled,
      claimed' = claimed, sendingUnchanged,
      commit(elementIM_webApp_cryptoEngine(Engine::accept({ u: BOB, turn: a._1, i: a._2, result: res }))),
    }
  }

  // REQ-1: the key goes only to those listed devices that the engine lets through, even before Bob's identity is known.
  action shareKey(k: str, ds: Set[Trust::Device]): bool = all {
    ds.in(toShare),
    not(k.in(engine.holders.keys())),
    toShare' = toShare.exclude(Set(ds)), ready' = Set(k), sent' = sent,
    claimed' = claimed, userUnchanged,
    commit(elementIM_webApp_cryptoEngine(Engine::share({ k: k, listed: ds }))),
  }

  // REQ-15: settings and regards may have changed since the key was shared; then a new key is needed.
  action sendMessage(k: str): bool = all {
    k.in(ready),
    val holders = engine.holders.get(k)
    val res = if (Engine::recipients(engine.policy, engine.regards, holders) == holders) Engine::Seal_Sealed
              else Engine::Seal_Outdated
    all {
      sent' = if (res == Engine::Seal_Sealed) sent.union(Set({ key: k, policy: engine.policy, identity: accepted })) else sent,
      ready' = if (res == Engine::Seal_Sealed) ready else ready.exclude(Set(k)),
      toShare' = toShare,
      claimed' = claimed, userUnchanged,
      commit(elementIM_webApp_cryptoEngine(Engine::seal({ k: k, result: res }))),
    }
  }

  // ---------- user ----------

  action agree(a: (int, Trust::Identity)): bool = all {
    a.in(prompts),
    prompts' = prompts.exclude(Set(a)), answers' = answers.union(Set(a)), settled' = Some(a._2),
    claimed' = claimed, sendingUnchanged,
    commit(NoCall),
  }

  // Meeting Bob in person can only confirm the identity he really has; a pending warning becomes pointless.
  action compareInPerson = all {
    prompts' = Set(), answers' = answers, settled' = Some(REAL),
    claimed' = claimed, sendingUnchanged,
    commit(elementIM_webApp_cryptoEngine(Engine::verify({ u: BOB, i: REAL }))),
  }

  action changePolicy(p: Trust::Policy): bool = all {
    p != engine.policy,
    claimed' = claimed, userUnchanged, sendingUnchanged,
    commit(elementIM_webApp_cryptoEngine(Engine::choosePolicy({ p: p }))),
  }

  // ---------- participants ----------

  pure val participant_homeserver = Set("swapIdentity", "listDevices")
  pure val participant_client = Set("meetBob", "warnUser", "applyAnswer", "shareKey", "sendMessage")
  pure val participant_user = Set("agree", "compareInPerson", "changePolicy")

  action step = {
    nondet i = IDENTITIES.oneOf()
    nondet ds = DEVICES.powerset().oneOf()
    nondet fetched = toShare.union(Set(Set())).oneOf()
    nondet k = KEYS.oneOf()
    val none = (-1, "")
    nondet asked = prompts.union(Set(none)).oneOf()
    nondet given = answers.union(Set(none)).oneOf()
    nondet p = Set(Trust::Policy_Default, Trust::Policy_VerifiedOnly).oneOf()
    nondet roll = 1.to(6).oneOf()
    any {
      listDevices(ds), meetBob, warnUser, applyAnswer(given), shareKey(k, fetched), sendMessage(k), agree(asked),
      all { roll <= 2, swapIdentity(i) },
      all { roll == 3, compareInPerson },
      all { roll == 4, changePolicy(p) },
    }
  }

  // ---------- safety on observable state ----------

  // Once no answer is under way, the engine accepts exactly the identity the user last settled on.
  val userDecides = (answers == Set() and settled != Nil) implies accepted == settled
  // REQ-25: whatever the homeserver claims, a message sent under the restricted policy is readable on verified devices only.
  val restrictionHolds = sent.forall(m =>
    m.policy == Trust::Policy_VerifiedOnly implies engine.holders.get(m.key).forall(d => d.signer == Some(REAL)))
  // REQ-1, REQ-15: no message is readable on a device that the identity accepted at that moment does not vouch for.
  val strangersLeftOut = sent.forall(m => engine.holders.get(m.key).forall(d => d.signer != Nil and d.signer == m.identity))
  val safety = userDecides and restrictionHolds and strangersLeftOut

  // ---------- reachability witnesses ----------

  // The user agrees to one identity while the homeserver already claims another.
  val witnessStaleAnswer = answers.exists(a => a._2 != claimed)
  pure val maxSteps_witnessStaleAnswer = 40
  // An earlier agreement arrives after the user has verified Bob in person, and is turned down.
  val witnessLateAnswerTurnedDown = settled == Some(REAL) and accepted == Some(REAL) and
    Set(FORGED, FORGED_AGAIN).exists(i => 0.to(3).exists(t => lastCall ==
      elementIM_webApp_cryptoEngine(Engine::accept({ u: BOB, turn: t, i: i, result: Engine::Acceptance_Superseded }))))
  pure val maxSteps_witnessLateAnswerTurnedDown = 60
  // A key shared under the default is refused once the sender restricts sending to verified devices.
  val witnessKeyOutdated = engine.policy == Trust::Policy_VerifiedOnly and KEYS.exists(k => lastCall ==
    elementIM_webApp_cryptoEngine(Engine::seal({ k: k, result: Engine::Seal_Outdated })) and
    PHONE.in(engine.holders.get(k)))
  pure val maxSteps_witnessKeyOutdated = 60
  val witnessRestrictedDelivery = sent.exists(m => m.policy == Trust::Policy_VerifiedOnly and PHONE.in(engine.holders.get(m.key)))
  pure val maxSteps_witnessRestrictedDelivery = 60
  // The homeserver lists strangers next to Bob's phone, and only the phone gets the key.
  val witnessStrangerExcluded = KEYS.exists(k => lastCall ==
    elementIM_webApp_cryptoEngine(Engine::share({ k: k, listed: DEVICES })) and engine.holders.get(k) == Set(PHONE))
  pure val maxSteps_witnessStrangerExcluded = 60
}
