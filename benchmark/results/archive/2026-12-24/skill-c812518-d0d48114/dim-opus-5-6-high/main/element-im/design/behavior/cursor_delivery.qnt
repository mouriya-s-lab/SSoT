// @title: Cursor Delivery
// @hazard: A device moves its cursor past a message it never received and the mailbox deletes that message, because a write was unfinished, a reply was lost, or an older cursor was presented again (REQ-9, REQ-12).
// @contracts: elementIM_synapse_changeStream, elementIM_synapse_deviceMailbox
module cursor_delivery {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import stream_position as Stream from "../.gen/contract"
  import elementIM_synapse_changeStream as Numbers from "../.gen/contract"
  import elementIM_synapse_deviceMailbox as Mailbox from "../.gen/contract"

  pure val WRITERS = Set("w1", "w2")
  pure val DEVICE = "phone"
  pure val BODY = "ciphertext"
  pure val MAX_NUMBER = 5
  pure val ORIGIN: Stream::Position = { base: 0, ahead: Map() }

  var stream: Numbers::Numbers
  var mailbox: Mailbox::Mailbox
  // Writer-local handoffs, lost when that writer crashes.
  var toDeposit: Set[Stream::Change]
  var toFinish: Set[Stream::Change]
  // Writers that died and have not come back yet.
  var toRestart: Set[str]
  var epoch: int
  // Letters whose senders were told that they are on their way.
  var posted: Set[Stream::Change]
  // The position the serving process currently relies on; it may lag.
  var reliedOn: Stream::Position
  // Requests carry the cursor the device presents; replies name the request they answer.
  var requests: Set[Stream::Position]
  var toCollect: Set[Stream::Position]
  var replies: Set[(Stream::Position, Mailbox::Parcel)]
  // Device side: received letters and the saved cursor are durable, the live cursor is not.
  var received: Set[int]
  var cursor: Stream::Position
  var savedCursor: Stream::Position
  var lastCall: Call

  // ---------- contract state transition ----------

  pure def streamAfter(s: Numbers::Numbers, call: Call): Numbers::Numbers = match call {
    | elementIM_synapse_changeStream(op) => match op {
        | begin(a) => { writers: s.writers.union(Set(a.w)), unfinished: s.unfinished.put(a.result, a.w), issued: a.result }
        | finish(a) => { ...s, unfinished: s.unfinished.keys().exclude(Set(a.n)).mapBy(n => s.unfinished.get(n)) }
        | restart(a) => { ...s, unfinished: s.unfinished.keys().filter(n => s.unfinished.get(n) != a.w).mapBy(n => s.unfinished.get(n)) }
        | position(_) => s
      }
    | _ => s
  }

  pure def handedTo(s: Mailbox::Mailbox, d: str): Set[Stream::Position] =
    if (d.in(s.handedOut.keys())) s.handedOut.get(d) else Set()

  pure def originOf(s: Mailbox::Mailbox, n: int): Stream::Change = { writer: s.waiting.get(n).writer, number: n }

  pure def mailboxAfter(s: Mailbox::Mailbox, call: Call): Mailbox::Mailbox = match call {
    | elementIM_synapse_deviceMailbox(op) => match op {
        | deposit(a) => { ...s, waiting: s.waiting.put(a.c.number, { writer: a.c.writer, recipient: a.d, body: a.body }) }
        | collect(a) => match a.result {
            | Collect_Result_Parcel(x) => { ...s, handedOut: s.handedOut.put(a.d, handedTo(s, a.d).union(Set(x.upto))) }
            | Collect_Result_Unknown(_) => s
          }
        | confirm(a) =>
            if (a.result == Mailbox::Confirmation_UnknownPosition) s
            else { ...s, waiting: s.waiting.keys()
              .filter(n => s.waiting.get(n).recipient != a.d or not(Stream::covers(a.p, originOf(s, n))))
              .mapBy(n => s.waiting.get(n)) }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    stream' = streamAfter(stream, call),
    mailbox' = mailboxAfter(mailbox, call),
  }

  action processesUnchanged = all { toRestart' = toRestart, epoch' = epoch }
  action writersUnchanged = all { toDeposit' = toDeposit, toFinish' = toFinish, posted' = posted, processesUnchanged }
  action serverUnchanged = all { reliedOn' = reliedOn, toCollect' = toCollect }
  action trafficUnchanged = all { requests' = requests, replies' = replies }
  action deviceUnchanged = all { received' = received, cursor' = cursor, savedCursor' = savedCursor }

  action init = all {
    stream' = Numbers::initial, mailbox' = Mailbox::initial,
    toDeposit' = Set(), toFinish' = Set(), posted' = Set(), toRestart' = Set(), epoch' = 0,
    reliedOn' = ORIGIN, toCollect' = Set(),
    requests' = Set(), replies' = Set(),
    received' = Set(), cursor' = ORIGIN, savedCursor' = ORIGIN,
    lastCall' = NoCall,
  }

  // ---------- writers ----------

  action beginWrite(w: str): bool = all {
    stream.issued < MAX_NUMBER,
    not(w.in(toRestart)),
    val n = stream.issued + 1
    all {
      toDeposit' = toDeposit.union(Set({ writer: w, number: n })), toFinish' = toFinish, posted' = posted, processesUnchanged,
      serverUnchanged, trafficUnchanged, deviceUnchanged,
      commit(elementIM_synapse_changeStream(Numbers::begin({ w: w, result: n }))),
    }
  }

  action putLetter(c: Stream::Change): bool = all {
    c.in(toDeposit),
    toDeposit' = toDeposit.exclude(Set(c)), toFinish' = toFinish.union(Set(c)), posted' = posted.union(Set(c)),
    processesUnchanged,
    serverUnchanged, trafficUnchanged, deviceUnchanged,
    commit(elementIM_synapse_deviceMailbox(Mailbox::deposit({ c: c, d: DEVICE, body: BODY }))),
  }

  // REQ-10: giving up finishes the number without any letter.
  action giveUp(c: Stream::Change): bool = all {
    c.in(toDeposit),
    toDeposit' = toDeposit.exclude(Set(c)), toFinish' = toFinish, posted' = posted, processesUnchanged,
    serverUnchanged, trafficUnchanged, deviceUnchanged,
    commit(elementIM_synapse_changeStream(Numbers::finish({ n: c.number }))),
  }

  action finishWrite(c: Stream::Change): bool = all {
    c.in(toFinish),
    toFinish' = toFinish.exclude(Set(c)), toDeposit' = toDeposit, posted' = posted, processesUnchanged,
    serverUnchanged, trafficUnchanged, deviceUnchanged,
    commit(elementIM_synapse_changeStream(Numbers::finish({ n: c.number }))),
  }

  // Back again, the writer first declares that nothing it had begun continues.
  action comeBack(w: str): bool = all {
    w.in(toRestart),
    toRestart' = toRestart.exclude(Set(w)), epoch' = epoch,
    toDeposit' = toDeposit, toFinish' = toFinish, posted' = posted,
    serverUnchanged, trafficUnchanged, deviceUnchanged,
    commit(elementIM_synapse_changeStream(Numbers::restart({ w: w }))),
  }

  // ---------- crash environment ----------

  // Whatever the writer had not deposited yet will never appear.
  action crashWriter(w: str): bool = all {
    not(w.in(toRestart)),
    toRestart' = toRestart.union(Set(w)), epoch' = epoch + 1,
    toDeposit' = toDeposit.filter(c => c.writer != w), toFinish' = toFinish.filter(c => c.writer != w), posted' = posted,
    serverUnchanged, trafficUnchanged, deviceUnchanged,
    commit(NoCall),
  }

  // ---------- serving process ----------

  // REQ-9: learn how far to rely on the stream, writer by writer or only as the one number shared by all.
  action learnPosition(perWriter: bool): bool = {
    val p = Numbers::published(stream.writers, stream.unfinished, stream.issued)
    val taken: Stream::Position = if (perWriter) p else { base: p.base, ahead: Map() }
    all {
      taken != reliedOn,
      Stream::notAfter(reliedOn, taken),
      reliedOn' = taken, toCollect' = toCollect,
      writersUnchanged, trafficUnchanged, deviceUnchanged,
      commit(elementIM_synapse_changeStream(Numbers::position({ result: p }))),
    }
  }

  // Presenting a cursor is the device's proof of receipt.
  action noteCursor(start: Stream::Position): bool = all {
    start.in(requests),
    requests' = requests.exclude(Set(start)), replies' = replies,
    toCollect' = toCollect.union(Set(start)), reliedOn' = reliedOn,
    writersUnchanged, deviceUnchanged,
    val res = if (Mailbox::wasHandedOut(mailbox.handedOut, DEVICE, start)) Mailbox::Confirmation_Cleared
              else Mailbox::Confirmation_UnknownPosition
    commit(elementIM_synapse_deviceMailbox(Mailbox::confirm({ d: DEVICE, p: start, result: res }))),
  }

  // REQ-12: hand over everything due up to some position no later than the one relied on.
  // Every cursor of this device came from here, so the mailbox knows it.
  action answer(start: Stream::Position, whole: bool): bool = {
    val upto = if (whole or not(start.base < reliedOn.base)) reliedOn
               else { base: start.base + 1, ahead: Map() }
    val letters = mailbox.waiting.keys()
      .filter(n => mailbox.waiting.get(n).recipient == DEVICE and Stream::within(start, upto, originOf(mailbox, n)))
      .mapBy(n => mailbox.waiting.get(n))
    all {
      start.in(toCollect),
      Stream::notAfter(start, reliedOn),
      Stream::notAfter(start, upto),
      Stream::notAfter(upto, reliedOn),
      letters.keys() != Set() or upto == reliedOn,
      toCollect' = toCollect.exclude(Set(start)), reliedOn' = reliedOn,
      requests' = requests, replies' = replies.union(Set((start, { letters: letters, upto: upto }))),
      writersUnchanged, deviceUnchanged,
      commit(elementIM_synapse_deviceMailbox(
        Mailbox::collect({ d: DEVICE, start: start, upto: reliedOn,
          result: Mailbox::Collect_Result_Parcel({ letters: letters, upto: upto }) }))),
    }
  }

  // ---------- device ----------

  // The device does not know what became of earlier requests; it simply asks again from where it is.
  action askForNews = all {
    requests' = requests.union(Set(cursor)), replies' = replies,
    writersUnchanged, serverUnchanged, deviceUnchanged,
    commit(NoCall),
  }

  // Letters are stored before the new cursor is ever presented; answers to earlier questions are ignored.
  action takeReply(r: (Stream::Position, Mailbox::Parcel)): bool = all {
    r.in(replies),
    replies' = replies.exclude(Set(r)), requests' = requests,
    received' = if (r._1 == cursor) received.union(r._2.letters.keys()) else received,
    cursor' = if (r._1 == cursor) r._2.upto else cursor,
    savedCursor' = savedCursor,
    writersUnchanged, serverUnchanged,
    commit(NoCall),
  }

  action saveCursor = all {
    savedCursor != cursor,
    savedCursor' = cursor, cursor' = cursor, received' = received,
    writersUnchanged, serverUnchanged, trafficUnchanged,
    commit(NoCall),
  }

  // The page is reloaded and resumes from the last cursor it had saved.
  action reload = all {
    savedCursor != cursor,
    cursor' = savedCursor, savedCursor' = savedCursor, received' = received,
    writersUnchanged, serverUnchanged, trafficUnchanged,
    commit(NoCall),
  }

  action loseReply(r: (Stream::Position, Mailbox::Parcel)): bool = all {
    r.in(replies),
    replies' = replies.exclude(Set(r)), requests' = requests,
    writersUnchanged, serverUnchanged, deviceUnchanged,
    commit(NoCall),
  }

  // ---------- participants ----------

  pure val participant_writers = Set("beginWrite", "putLetter", "giveUp", "finishWrite", "comeBack")
  val epoch_writers = epoch
  pure val participant_servingProcess = Set("learnPosition", "noteCursor", "answer")
  pure val participant_device = Set("askForNews", "takeReply", "saveCursor", "reload")
  pure val participant_faultyNetwork = Set("loseReply")
  pure val participant_crashEnv = Set("crashWriter")

  action step = {
    nondet w = WRITERS.oneOf()
    nondet flag = Set(true, false).oneOf()
    nondet roll = 1.to(8).oneOf()
    nondet deposit = toDeposit.union(Set({ writer: "", number: 0 })).oneOf()
    nondet done = toFinish.union(Set({ writer: "", number: 0 })).oneOf()
    nondet asked = requests.union(Set({ base: -1, ahead: Map() })).oneOf()
    nondet due = toCollect.union(Set({ base: -1, ahead: Map() })).oneOf()
    nondet reply = replies.union(Set((ORIGIN, { letters: Map(), upto: { base: -1, ahead: Map() } }))).oneOf()
    any {
      beginWrite(w), putLetter(deposit), finishWrite(done),
      learnPosition(flag), noteCursor(asked), answer(due, flag),
      askForNews, takeReply(reply), saveCursor,
      all { roll <= 2, giveUp(deposit) },
      comeBack(w),
      all { roll == 3, epoch < 2, crashWriter(w) },
      all { roll == 4, loseReply(reply) },
      all { roll == 5, reload },
    }
  }

  // ---------- safety on observable state ----------

  // Every letter whose sender was reassured is still waiting or has been received.
  val noLetterLost = posted.forall(c => c.number.in(mailbox.waiting.keys()) or c.number.in(received))
  // REQ-9, REQ-12: a cursor covers only letters the device really has.
  val cursorIsHonest = posted.forall(c => Stream::covers(cursor, c) implies c.number.in(received))
  val safety = noLetterLost and cursorIsHonest

  // ---------- reachability witnesses ----------

  // REQ-12: a faster writer's letter is received while a slower writer's smaller number is still unfinished.
  val witnessOvertaking = posted.exists(c => c.number.in(received) and
    stream.unfinished.keys().exists(n => n < c.number and stream.unfinished.get(n) != c.writer))
  pure val maxSteps_witnessOvertaking = 60
  // A letter was handed over in vain, because the reply was lost or came too late, and it is still there to be collected.
  val witnessLostReplyRecoverable = replies == Set() and posted.exists(c =>
    c.number.in(mailbox.waiting.keys()) and not(c.number.in(received)) and
    handedTo(mailbox, DEVICE).exists(p => Stream::covers(p, c)))
  pure val maxSteps_witnessLostReplyRecoverable = 60
  // The mailbox already deleted a letter, and the device resumes from a cursor older than that letter.
  val witnessOldCursorAfterDeletion = posted.exists(c => not(c.number.in(mailbox.waiting.keys())) and not(Stream::covers(cursor, c)))
  pure val maxSteps_witnessOldCursorAfterDeletion = 80
  // REQ-10: the position moves past a number that was given up.
  val witnessGivenUpNumberPassed = 1.to(stream.issued).exists(n =>
    not(n.in(stream.unfinished.keys())) and posted.forall(c => c.number != n) and n <= reliedOn.base)
  pure val maxSteps_witnessGivenUpNumberPassed = 40
}
