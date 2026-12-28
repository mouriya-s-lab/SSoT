// @title: Delivery of Letters to One Device
// @hazard: A letter acknowledged to its sender is neither kept in the mailbox nor saved by the device, after a lost answer, a repeated delivery, or a crash on either side.
// @contracts: elementIm_homeserver_deviceMailbox
module device_message_delivery {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import elementIm_homeserver_deviceMailbox as Mailbox from "../.gen/contract"

  pure val LETTERS = Set("m1", "m2")
  pure val DEVICE = "phone"

  var mail: Mailbox::Mailboxes
  // Sending homeserver: letters written so far, and those kept until acknowledged.
  var written: Set[Mailbox::LetterRef]
  var outbox: Set[Mailbox::LetterRef]
  // Exchanges under way; lost with the connection.
  var deliveries: Set[Mailbox::LetterRef]
  var acknowledgements: Set[Mailbox::LetterRef]
  var asks: Set[int]
  var answers: Set[Mailbox::Batch]
  // Device: durable facts, then the batch it is still working on.
  var saved: Set[Mailbox::LetterRef]
  var confirmedUpTo: int
  var inHand: Set[Mailbox::Batch]
  var toConfirm: Set[int]
  var deviceEpoch: int
  var serverEpoch: int
  var lastCall: Call

  // ---------- contract state transition ----------

  // Positions are taken consecutively, and an answer with nothing left takes the newest one; the contract allows gaps and lower positions, which cover no other letters.
  pure def mailAfter(s: Mailbox::Mailboxes, call: Call): Mailbox::Mailboxes = match call {
    | elementIm_homeserver_deviceMailbox(op) => match op {
        | accept(a) => {
            val was = Mailbox::mailOf(a.d, s.mail)
            if (a.ref.in(was.recognised)) s else
              { newest: s.newest + 1, mail: s.mail.put(a.d,
                  { waiting: was.waiting.put(s.newest + 1, a.ref), recognised: was.recognised.union(Set(a.ref)) }) }
          }
        | collect(a) => if (not(a.d.in(s.mail.keys()))) s else
            { ...s, mail: s.mail.put(a.d, { ...s.mail.get(a.d), waiting: Mailbox::unconfirmed(s.mail.get(a.d).waiting, a.since) }) }
      }
    | _ => s
  }
  def ofDevice: Mailbox::Mail = Mailbox::mailOf(DEVICE, mail.mail)

  action commit(call: Call): bool = all {
    lastCall' = call,
    mail' = mailAfter(mail, call),
  }

  action init = all {
    mail' = Mailbox::initial,
    written' = Set(), outbox' = Set(),
    deliveries' = Set(), acknowledgements' = Set(), asks' = Set(), answers' = Set(),
    saved' = Set(), confirmedUpTo' = 0, inHand' = Set(), toConfirm' = Set(),
    deviceEpoch' = 0, serverEpoch' = 0,
    lastCall' = NoCall,
  }

  action senderUnchanged = all { written' = written, outbox' = outbox }
  action deviceUnchanged = all {
    saved' = saved, confirmedUpTo' = confirmedUpTo, inHand' = inHand, toConfirm' = toConfirm, deviceEpoch' = deviceEpoch,
  }

  // ---------- sending homeserver ----------

  action write(ref: Mailbox::LetterRef): bool = all {
    not(ref.in(written)),
    written' = written.union(Set(ref)),
    outbox' = outbox.union(Set(ref)),
    deliveries' = deliveries, acknowledgements' = acknowledgements, asks' = asks, answers' = answers, deviceUnchanged, serverEpoch' = serverEpoch,
    commit(NoCall),
  }

  // Sent again as long as no acknowledgement has arrived.
  action deliver(ref: Mailbox::LetterRef): bool = all {
    ref.in(outbox),
    not(ref.in(deliveries)),
    deliveries' = deliveries.union(Set(ref)),
    acknowledgements' = acknowledgements, asks' = asks, answers' = answers, senderUnchanged, deviceUnchanged, serverEpoch' = serverEpoch,
    commit(NoCall),
  }

  action forgetAcknowledged(ref: Mailbox::LetterRef): bool = all {
    ref.in(acknowledgements),
    deliveries' = deliveries, acknowledgements' = acknowledgements.exclude(Set(ref)),
    outbox' = outbox.exclude(Set(ref)),
    written' = written, asks' = asks, answers' = answers, deviceUnchanged, serverEpoch' = serverEpoch,
    commit(NoCall),
  }

  // ---------- receiving homeserver ----------

  // REQ-22: acknowledged only in the same step that makes the letter durable.
  // REQ-24: a repeated delivery is acknowledged again without storing the letter twice.
  action acceptDelivery(ref: Mailbox::LetterRef): bool = all {
    ref.in(deliveries),
    deliveries' = deliveries.exclude(Set(ref)),
    acknowledgements' = acknowledgements.union(Set(ref)),
    asks' = asks, answers' = answers, senderUnchanged, deviceUnchanged, serverEpoch' = serverEpoch,
    commit(elementIm_homeserver_deviceMailbox(Mailbox::accept({ d: DEVICE, ref: ref }))),
  }

  // REQ-23: the presented position removes what the device has confirmed; any non-empty prefix of the rest may be returned.
  action answerAsk(since: int, cut: int): bool = all {
    since.in(asks),
    val left = Mailbox::unconfirmed(ofDevice.waiting, since)
    val position = if (left == Map()) mail.newest else cut
    all {
      left == Map() or cut.in(left.keys()),
      val batch: Mailbox::Batch = { letters: Mailbox::lettersUpTo(left, position), position: position }
      all {
        asks' = asks.exclude(Set(since)),
        answers' = answers.union(Set(batch)),
        commit(elementIm_homeserver_deviceMailbox(Mailbox::collect({ d: DEVICE, since: since, result: batch }))),
      },
    },
    deliveries' = deliveries, acknowledgements' = acknowledgements, senderUnchanged, deviceUnchanged, serverEpoch' = serverEpoch,
  }

  // ---------- device ----------

  action askForLetters = all {
    asks == Set(), answers == Set(), inHand == Set(), toConfirm == Set(),
    asks' = Set(confirmedUpTo),
    deliveries' = deliveries, acknowledgements' = acknowledgements, answers' = answers, senderUnchanged, deviceUnchanged, serverEpoch' = serverEpoch,
    commit(NoCall),
  }

  action takeAnswer(b: Mailbox::Batch): bool = all {
    b.in(answers),
    answers' = answers.exclude(Set(b)),
    inHand' = inHand.union(Set(b)),
    saved' = saved, confirmedUpTo' = confirmedUpTo, toConfirm' = toConfirm, deviceEpoch' = deviceEpoch,
    deliveries' = deliveries, acknowledgements' = acknowledgements, asks' = asks, senderUnchanged, serverEpoch' = serverEpoch,
    commit(NoCall),
  }

  // The device saves the letters first and only then moves its position.
  action saveLetters(b: Mailbox::Batch): bool = all {
    b.in(inHand),
    inHand' = inHand.exclude(Set(b)),
    saved' = saved.union(b.letters),
    toConfirm' = toConfirm.union(Set(b.position)),
    confirmedUpTo' = confirmedUpTo, deviceEpoch' = deviceEpoch,
    deliveries' = deliveries, acknowledgements' = acknowledgements, asks' = asks, answers' = answers, senderUnchanged, serverEpoch' = serverEpoch,
    commit(NoCall),
  }

  action movePosition(p: int): bool = all {
    p.in(toConfirm),
    toConfirm' = toConfirm.exclude(Set(p)),
    confirmedUpTo' = p,
    saved' = saved, inHand' = inHand, deviceEpoch' = deviceEpoch,
    deliveries' = deliveries, acknowledgements' = acknowledgements, asks' = asks, answers' = answers, senderUnchanged, serverEpoch' = serverEpoch,
    commit(NoCall),
  }

  // ---------- fault environment ----------

  // The homeserver restarts or its connections drop: exchanges end, while its mailbox is durable and it keeps nothing else.
  action loseConnections = all {
    deliveries' = Set(), acknowledgements' = Set(), asks' = Set(), answers' = Set(),
    serverEpoch' = serverEpoch + 1,
    senderUnchanged, deviceUnchanged,
    commit(NoCall),
  }

  // An older request answered after the crash would only confirm what this device has confirmed already.
  action deviceCrash = all {
    deviceEpoch' = deviceEpoch + 1,
    inHand' = Set(), toConfirm' = Set(),
    saved' = saved, confirmedUpTo' = confirmedUpTo,
    asks' = Set(), answers' = Set(), deliveries' = deliveries, acknowledgements' = acknowledgements,
    senderUnchanged, serverEpoch' = serverEpoch,
    commit(NoCall),
  }

  // ---------- participants ----------

  pure val participant_sender = Set("write", "deliver", "forgetAcknowledged")
  pure val participant_homeserver = Set("acceptDelivery", "answerAsk")
  val epoch_homeserver = serverEpoch
  pure val participant_device = Set("askForLetters", "takeAnswer", "saveLetters", "movePosition")
  val epoch_device = deviceEpoch
  pure val participant_faultEnv = Set("loseConnections", "deviceCrash")

  action step = {
    nondet ref = LETTERS.oneOf()
    nondet since = asks.union(Set(-1)).oneOf()
    nondet cut = 1.to(LETTERS.size()).oneOf()
    nondet b = answers.union(inHand).union(Set({ letters: Set(), position: -1 })).oneOf()
    nondet p = toConfirm.union(Set(-1)).oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      write(ref),
      deliver(ref),
      acceptDelivery(ref),
      forgetAcknowledged(ref),
      askForLetters,
      answerAsk(since, cut),
      takeAnswer(b),
      saveLetters(b),
      movePosition(p),
      all { roll == 1, serverEpoch < 2, loseConnections },
      all { roll == 2, deviceEpoch < 2, deviceCrash },
    }
  }

  // ---------- safety on observable state ----------

  def waitingLetters: Set[Mailbox::LetterRef] = ofDevice.waiting.keys().map(p => ofDevice.waiting.get(p))

  // REQ-23: a letter leaves the mailbox only after the device has saved it.
  val acceptedLettersSurvive = ofDevice.recognised.forall(ref => ref.in(saved) or ref.in(waitingLetters))
  // REQ-22: a letter the sender has let go of was accepted.
  val forgottenLettersWereAccepted = written.forall(ref => ref.in(outbox) or ref.in(ofDevice.recognised))
  val safety = acceptedLettersSurvive and forgottenLettersWereAccepted

  // ---------- reachability witnesses ----------

  // REQ-24: the acknowledgement was lost, so a delivery is repeated after the device has saved and confirmed the letter.
  val witnessRepeatAfterConfirmation = deliveries.exists(ref =>
    ref.in(saved) and not(ref.in(waitingLetters)) and ref.in(outbox) and not(ref.in(acknowledgements)))
  pure val maxSteps_witnessRepeatAfterConfirmation = 60
  // Saved before a crash, but offered again because the position had not moved.
  val witnessOfferedAgain = deviceEpoch > 0 and
    answers.exists(b => b.letters.exists(ref => ref.in(saved)))
  val witnessAllConfirmed = LETTERS.subseteq(saved) and waitingLetters == Set() and serverEpoch > 0
  pure val maxSteps_witnessAllConfirmed = 60
  val witnessPartialBatch = answers.exists(b => b.position < mail.newest and b.letters != Set())
}
