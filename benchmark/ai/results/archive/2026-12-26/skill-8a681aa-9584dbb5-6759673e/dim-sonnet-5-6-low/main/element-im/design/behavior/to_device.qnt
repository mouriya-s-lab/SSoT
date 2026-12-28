// @title: Device-Addressed Message Delivery
// @hazard: A message is removed before its device holds it (REQ-13), or a redelivery after removal queues it again (REQ-23).
// @contracts: im_homeserver_keys
// REQ-13
// REQ-23
module to_device {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import im_homeserver_keys as Keys from "../.gen/contract"

  pure val DEVICE = "d1"
  pure val MESSAGES = Set("m1", "m2")

  var mail: Keys::Keys
  // Messages the sending server may deliver again at any time.
  var wire: Set[Keys::MessageId]
  var queuedOnce: Set[Keys::MessageId]
  // Sync responses in flight to the device.
  var replies: Set[Keys::Batch]
  // Device-local knowledge: what it holds and the position it presents next.
  var received: Set[Keys::MessageId]
  var cursor: int
  var lost: Set[Keys::MessageId]
  // History seen from outside: messages that have left the server, and redeliveries of them.
  var removed: Set[Keys::MessageId]
  var redelivered: Set[Keys::MessageId]
  var lastCall: Call

  def inboxMessages: Set[Keys::MessageId] = mail.inbox.keys().map(k => mail.inbox.get(k).message)

  // ---------- contract state transition ----------

  pure def keysAfter(s: Keys::Keys, call: Call): Keys::Keys = match call {
    | im_homeserver_keys(op) => match op {
        | queueMessage(a) => {
            val entry = { device: a.d, message: a.m }
            if (entry.in(s.seen)) s
            else { ...s, position: s.position + 1, inbox: s.inbox.put(s.position + 1, entry), seen: s.seen.union(Set(entry)) }
          }
        | syncDevice(a) => {
            val kept = s.inbox.keys().filter(k => s.inbox.get(k).device != a.d or k > a.acked)
            { ...s, inbox: kept.mapBy(k => s.inbox.get(k)) }
          }
        | _ => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    mail' = keysAfter(mail, call),
  }

  action init = all {
    mail' = Keys::initial,
    wire' = Set(), queuedOnce' = Set(), replies' = Set(), received' = Set(), cursor' = 0, lost' = Set(),
    removed' = Set(), redelivered' = Set(),
    lastCall' = NoCall,
  }

  // ---------- sending server ----------

  action send(m: Keys::MessageId): bool = all {
    wire' = wire.union(Set(m)),
    queuedOnce' = queuedOnce, replies' = replies, received' = received, cursor' = cursor, lost' = lost,
    removed' = removed, redelivered' = redelivered,
    commit(NoCall),
  }

  action deliver(m: Keys::MessageId): bool = all {
    m.in(wire),
    queuedOnce' = queuedOnce.union(Set(m)),
    redelivered' = if (m.in(removed)) redelivered.union(Set(m)) else redelivered,
    wire' = wire, replies' = replies, received' = received, cursor' = cursor, lost' = lost, removed' = removed,
    commit(im_homeserver_keys(Keys::queueMessage({ d: DEVICE, m: m }))),
  }

  // ---------- recipient device ----------

  action requestSync = {
    val kept = mail.inbox.keys().filter(k => mail.inbox.get(k).device != DEVICE or k > cursor)
    val batch = {
      messages: kept.filter(k => mail.inbox.get(k).device == DEVICE).map(k => mail.inbox.get(k).message),
      upto: mail.position,
    }
    val left = mail.inbox.keys().exclude(kept).map(k => mail.inbox.get(k).message)
    all {
      replies.size() == 0,
      replies' = Set(batch),
      removed' = removed.union(left), redelivered' = redelivered,
      wire' = wire, queuedOnce' = queuedOnce, received' = received, cursor' = cursor, lost' = lost,
      commit(im_homeserver_keys(Keys::syncDevice({ d: DEVICE, acked: cursor, result: batch }))),
    }
  }

  action takeReply: bool = all {
    replies.size() > 0,
    nondet b = replies.oneOf()
    all {
      received' = received.union(b.messages),
      cursor' = b.upto,
      replies' = replies.exclude(Set(b)),
    },
    wire' = wire, queuedOnce' = queuedOnce, lost' = lost, removed' = removed, redelivered' = redelivered,
    commit(NoCall),
  }

  // ---------- lossy network ----------

  action loseReply: bool = all {
    replies.size() > 0,
    lost' = lost.union(replies.map(b => b.messages).flatten()),
    replies' = Set(),
    wire' = wire, queuedOnce' = queuedOnce, received' = received, cursor' = cursor, removed' = removed, redelivered' = redelivered,
    commit(NoCall),
  }

  pure val participant_sendingServer = Set("send", "deliver")
  pure val participant_recipientDevice = Set("requestSync", "takeReply")
  pure val participant_network = Set("loseReply")

  action step = {
    nondet m = MESSAGES.oneOf()
    any { send(m), deliver(m), requestSync, takeReply, loseReply }
  }

  // ---------- safety and witnesses ----------

  // REQ-13: every queued message is either held by the device or still on the server.
  val noLoss = queuedOnce.subseteq(received.union(inboxMessages))
  // REQ-23: a message that left the server is not queued again by a redelivery.
  val neverQueuedAgain = removed.intersect(inboxMessages) == Set()
  val safety = noLoss and neverQueuedAgain

  val witnessRecoveredAfterLoss = lost.size() > 0 and lost.subseteq(received)
  val witnessRedeliveredAfterRemoval = redelivered.size() > 0
  pure val maxSteps_witnessRedeliveredAfterRemoval = 40
}
