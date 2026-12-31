// @title: Cancellation & Crash Recovery
// @hazard: Order item outcome settled before inventory release (REQ-10), or stale in-flight reserve accepted after release (REQ-6).
// @contracts: checkout_ledger, checkout_inventory
module cancellation {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import checkout_ledger as Ledger from "../.gen/contract"
  import checkout_inventory as Inv from "../.gen/contract"

  pure val ORDERS = Set("o1", "o2")
  pure val ITEM_IDS = Set("i1", "i2", "i3")
  pure val HOLD_IDS = Set("h1", "h2", "h3")

  var ledger: Ledger::Records
  var inv: Inv::Reservations
  var cancelRequests: Set[Ledger::OrderId]
  var cancelling: Ledger::OrderId -> Ledger::Trigger
  var epoch: int
  var inflight: Set[(Ledger::ItemId, Inv::HoldId, int)]
  // Participant-local causal token handoff sets (cleared on Order Service crash).
  var toReserve: Set[Ledger::ItemId]
  var awaiting: Set[(Ledger::ItemId, Inv::HoldId)]
  var toCommit: Set[(Ledger::ItemId, Inv::HoldId)]
  var toSettle: Set[Ledger::ItemId]
  var toReject: Set[Ledger::ItemId]
  var lastCall: Call

  pure def without(m: str -> a, k: str): str -> a = m.keys().exclude(Set(k)).mapBy(j => m.get(j))
  pure def dropPair(s: Set[(str, str)], it: str): Set[(str, str)] = s.filter(p => p._1 != it)

  def orderOf(it: Ledger::ItemId): Ledger::OrderId = ledger.items.get(it)
  def settled(it: Ledger::ItemId): bool = it.in(ledger.outcomes.keys())
  def isCancelling(o: Ledger::OrderId): bool = o.in(cancelling.keys())
  def active(it: Ledger::ItemId): bool = not(isCancelling(orderOf(it)))
  def heldInProcess(it: Ledger::ItemId): bool =
    it.in(toReserve.union(toSettle).union(toReject)) or
    awaiting.exists(p => p._1 == it) or toCommit.exists(p => p._1 == it)
  def awaitsTakeover(o: Ledger::OrderId): bool =
    ledger.items.keys().exists(it => orderOf(it) == o and (
      (not(settled(it)) and not(heldInProcess(it))) or
      (settled(it) and ledger.outcomes.get(it) == Ledger::Outcome_Cancelled)))
  def busyHolds: Set[Inv::HoldId] = inv.held.keys().union(inflight.map(p => p._2))

  // ---------- contract state transition ----------

  pure def ledgerAfter(s: Ledger::Records, call: Call): Ledger::Records = match call {
    | checkout_ledger(op) => match op {
        | writeOrder(a) => { ...s, orders: s.orders.union(Set(a.o)) }
        | writeItem(a) => { ...s, items: s.items.put(a.result, a.o) }
        | writeOutcome(a) => { ...s, outcomes: s.outcomes.put(a.it, a.out) }
        | writeCancel(a) => { ...s, cancels: s.cancels.put(a.o, a.t) }
      }
    | _ => s
  }

  pure def inventoryAfter(s: Inv::Reservations, call: Call): Inv::Reservations = match call {
    | checkout_inventory(op) => match op {
        | reserve(a) => match a.result {
            | Reserve_Result_HoldId(h) => { ...s, held: s.held.put(h, a.it) }
            | Reserve_Result_Rejected(_) => s
          }
        | commitHold(a) => { ...s, released: s.released.union(Set(a.it)),
            held: s.held.keys().filter(h => s.held.get(h) != a.it).mapBy(h => s.held.get(h)) }
        | release(a) => { ...s, released: s.released.union(Set(a.it)),
            held: s.held.keys().filter(h => s.held.get(h) != a.it).mapBy(h => s.held.get(h)) }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    ledger' = ledgerAfter(ledger, call),
    inv' = inventoryAfter(inv, call),
  }

  action processWiresUnchanged = all {
    toReserve' = toReserve, awaiting' = awaiting, toCommit' = toCommit, toSettle' = toSettle, toReject' = toReject,
  }

  action init = all {
    ledger' = Ledger::initial,
    inv' = Inv::initial,
    cancelRequests' = Set(),
    cancelling' = Map(),
    epoch' = 0,
    inflight' = Set(),
    toReserve' = Set(), awaiting' = Set(), toCommit' = Set(), toSettle' = Set(), toReject' = Set(),
    lastCall' = NoCall,
  }

  // ---------- buyer actions ----------

  action placeOrder(o: Ledger::OrderId): bool = all {
    not(o.in(ledger.orders)),
    cancelRequests' = cancelRequests, cancelling' = cancelling, epoch' = epoch, inflight' = inflight, processWiresUnchanged,
    commit(checkout_ledger(Ledger::writeOrder({ o: o }))),
  }

  action requestCancel(o: Ledger::OrderId): bool = all {
    o.in(ledger.orders),
    not(o.in(cancelRequests)),
    cancelRequests' = cancelRequests.union(Set(o)),
    cancelling' = cancelling, epoch' = epoch, inflight' = inflight, processWiresUnchanged,
    commit(NoCall),
  }

  // ---------- fulfillment ----------

  // REQ-9, REQ-13: no new item is registered once cancellation of the order has begun or must be taken over after restart.
  action startItem(o: Ledger::OrderId, it: Ledger::ItemId): bool = all {
    o.in(ledger.orders),
    not(o.in(ledger.cancels.keys())),
    not(isCancelling(o)),
    not(awaitsTakeover(o)),
    not(it.in(ledger.items.keys())),
    toReserve' = toReserve.union(Set(it)),
    awaiting' = awaiting, toCommit' = toCommit, toSettle' = toSettle, toReject' = toReject,
    cancelRequests' = cancelRequests, cancelling' = cancelling, epoch' = epoch, inflight' = inflight,
    commit(checkout_ledger(Ledger::writeItem({ o: o, result: it }))),
  }

  action sendReserve(it: Ledger::ItemId, h: Inv::HoldId): bool = all {
    it.in(toReserve),
    active(it),
    not(h.in(busyHolds)),
    toReserve' = toReserve.exclude(Set(it)),
    awaiting' = awaiting.union(Set((it, h))),
    inflight' = inflight.union(Set((it, h, epoch))),
    toCommit' = toCommit, toSettle' = toSettle, toReject' = toReject,
    cancelRequests' = cancelRequests, cancelling' = cancelling, epoch' = epoch,
    commit(NoCall),
  }

  // REQ-7: commitHold consumes the hold and closes the release window of its item.
  action fulfillCommit(it: Ledger::ItemId, h: Inv::HoldId): bool = all {
    (it, h).in(toCommit),
    active(it),
    toCommit' = toCommit.exclude(Set((it, h))),
    toSettle' = toSettle.union(Set(it)),
    toReserve' = toReserve, awaiting' = awaiting, toReject' = toReject,
    cancelRequests' = cancelRequests, cancelling' = cancelling, epoch' = epoch, inflight' = inflight,
    commit(checkout_inventory(Inv::commitHold({ it: it, h: h }))),
  }

  // REQ-10: Fulfilled is written only after commitHold.
  action fulfillSettle(it: Ledger::ItemId): bool = all {
    it.in(toSettle),
    active(it),
    toSettle' = toSettle.exclude(Set(it)),
    toReserve' = toReserve, awaiting' = awaiting, toCommit' = toCommit, toReject' = toReject,
    cancelRequests' = cancelRequests, cancelling' = cancelling, epoch' = epoch, inflight' = inflight,
    commit(checkout_ledger(Ledger::writeOutcome({ it: it, out: Ledger::Outcome_Fulfilled }))),
  }

  // ---------- asynchronous inventory reply ----------

  // REQ-6: return Rejected once released; otherwise inventory may still reject (out of stock).
  action answerReserve(it: Ledger::ItemId, h: Inv::HoldId, e: int, accept: bool): bool = all {
    (it, h, e).in(inflight),
    val res = if (it.in(inv.released) or not(accept)) Inv::Reserve_Result_Rejected(Inv::Rejected_Rejected)
              else Inv::Reserve_Result_HoldId(h)
    val waiting = e == epoch and (it, h).in(awaiting)
    all {
      inflight' = inflight.exclude(Set((it, h, e))),
      awaiting' = if (waiting) awaiting.exclude(Set((it, h))) else awaiting,
      toCommit' = if (waiting and res == Inv::Reserve_Result_HoldId(h)) toCommit.union(Set((it, h))) else toCommit,
      toReject' = if (waiting and res != Inv::Reserve_Result_HoldId(h)) toReject.union(Set(it)) else toReject,
      toReserve' = toReserve, toSettle' = toSettle,
      cancelRequests' = cancelRequests, cancelling' = cancelling, epoch' = epoch,
      commit(checkout_inventory(Inv::reserve({ it: it, h: h, result: res }))),
    }
  }

  // ---------- cancellation and crash recovery ----------

  action beginCancel(o: Ledger::OrderId): bool = all {
    o.in(cancelRequests),
    not(isCancelling(o)),
    not(o.in(ledger.cancels.keys())),
    not(awaitsTakeover(o)),
    cancelling' = cancelling.put(o, "BuyerCancel"),
    cancelRequests' = cancelRequests.exclude(Set(o)),
    epoch' = epoch, inflight' = inflight, processWiresUnchanged,
    commit(NoCall),
  }

  action cancelOutOfStock(it: Ledger::ItemId): bool = all {
    it.in(toReject),
    active(it),
    toReject' = toReject.exclude(Set(it)),
    cancelling' = cancelling.put(orderOf(it), "OutOfStock"),
    toReserve' = toReserve, awaiting' = awaiting, toCommit' = toCommit, toSettle' = toSettle,
    cancelRequests' = cancelRequests, epoch' = epoch, inflight' = inflight,
    commit(NoCall),
  }

  // REQ-12: after restart, an unanchored order with an orphaned unsettled item or a Cancelled item enters cancellation only as ServiceLost.
  action serviceLost(o: Ledger::OrderId): bool = all {
    o.in(ledger.orders),
    not(isCancelling(o)),
    not(o.in(ledger.cancels.keys())),
    awaitsTakeover(o),
    cancelling' = cancelling.put(o, "ServiceLost"),
    cancelRequests' = cancelRequests, epoch' = epoch, inflight' = inflight, processWiresUnchanged,
    commit(NoCall),
  }

  action dropFromProcess(it: Ledger::ItemId): bool = all {
    toReserve' = toReserve.exclude(Set(it)),
    awaiting' = dropPair(awaiting, it),
    toCommit' = dropPair(toCommit, it),
    toSettle' = toSettle.exclude(Set(it)),
    toReject' = toReject.exclude(Set(it)),
  }

  // REQ-10: cancellation releases inventory before any Cancelled outcome is written.
  action cancelRelease(it: Ledger::ItemId): bool = all {
    it.in(ledger.items.keys()),
    isCancelling(orderOf(it)),
    not(settled(it)),
    not(it.in(inv.released)),
    dropFromProcess(it),
    cancelRequests' = cancelRequests, cancelling' = cancelling, epoch' = epoch, inflight' = inflight,
    commit(checkout_inventory(Inv::release({ it: it }))),
  }

  action cancelSettle(it: Ledger::ItemId): bool = all {
    it.in(ledger.items.keys()),
    isCancelling(orderOf(it)),
    not(settled(it)),
    it.in(inv.released),
    dropFromProcess(it),
    cancelRequests' = cancelRequests, cancelling' = cancelling, epoch' = epoch, inflight' = inflight,
    commit(checkout_ledger(Ledger::writeOutcome({ it: it, out: Ledger::Outcome_Cancelled }))),
  }

  // REQ-11: the cancel anchor is written only after every item of the order is settled.
  action cancelAnchor(o: Ledger::OrderId): bool = all {
    isCancelling(o),
    ledger.items.keys().forall(it => orderOf(it) == o implies settled(it)),
    cancelling' = without(cancelling, o),
    cancelRequests' = cancelRequests, epoch' = epoch, inflight' = inflight, processWiresUnchanged,
    commit(checkout_ledger(Ledger::writeCancel({ o: o, t: cancelling.get(o) }))),
  }

  // ---------- crash environment ----------

  action crash = all {
    epoch' = epoch + 1,
    cancelling' = Map(),
    toReserve' = Set(), awaiting' = Set(), toCommit' = Set(), toSettle' = Set(), toReject' = Set(),
    cancelRequests' = cancelRequests, inflight' = inflight,
    commit(NoCall),
  }

  // ---------- participants ----------

  // @element: buyer
  pure val participant_buyer = Set("placeOrder", "requestCancel")
  // @element: checkout.service
  pure val participant_orderService = Set("startItem", "sendReserve", "fulfillCommit", "fulfillSettle",
    "beginCancel", "cancelOutOfStock", "serviceLost", "cancelRelease", "cancelSettle", "cancelAnchor")
  val epoch_orderService = epoch
  // @environment
  pure val participant_network = Set("answerReserve")
  // @environment
  pure val participant_crashEnv = Set("crash")

  action step = {
    nondet o = ORDERS.oneOf()
    nondet it = ITEM_IDS.oneOf()
    nondet h = HOLD_IDS.oneOf()
    nondet accept = Set(true, false).oneOf()
    nondet req = inflight.union(Set(("", "", -1))).oneOf()
    nondet roll = 1.to(8).oneOf()
    any {
      placeOrder(o), startItem(o, it),
      sendReserve(it, h), fulfillCommit(it, h), fulfillSettle(it),
      answerReserve(req._1, req._2, req._3, accept),
      beginCancel(o), cancelOutOfStock(it), serviceLost(o), cancelRelease(it), cancelSettle(it), cancelAnchor(o),
      all { roll == 1, requestCancel(o) },
      all { roll == 2, epoch < 2, crash },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-10: no unreleased inventory hold remains once an item outcome is settled.
  val noHoldAfterOutcome = inv.held.keys().forall(h => not(settled(inv.held.get(h))))
  // REQ-10: every settled item has already closed its inventory release window.
  val outcomeAfterRelease = ledger.outcomes.keys().forall(it => it.in(inv.released))
  val safety = noHoldAfterOutcome and outcomeAfterRelease

  // ---------- reachability witnesses ----------

  val witnessFulfilled = ledger.outcomes.keys().exists(it => ledger.outcomes.get(it) == Ledger::Outcome_Fulfilled)
  val witnessBuyerCancel = ledger.cancels.keys().exists(o => ledger.cancels.get(o) == "BuyerCancel" and
    ledger.outcomes.keys().exists(it => orderOf(it) == o and ledger.outcomes.get(it) == Ledger::Outcome_Cancelled))
  pure val maxSteps_witnessBuyerCancel = 40
  val witnessServiceLostCancel = ledger.cancels.keys().exists(o => ledger.cancels.get(o) == "ServiceLost")
  pure val maxSteps_witnessServiceLostCancel = 40
  // REQ-6: stale in-flight reserve from a prior epoch arrives after item release.
  val witnessLateReserveAfterRelease = inflight.exists(p => p._3 < epoch and p._1.in(inv.released))
  pure val maxSteps_witnessLateReserveAfterRelease = 40
  // REQ-12: crash after every item is settled, at least one as Cancelled, but before the cancel anchor is written.
  val witnessCrashBeforeAnchor = ORDERS.exists(o => o.in(ledger.orders) and not(o.in(ledger.cancels.keys())) and not(isCancelling(o)) and
    ledger.items.keys().exists(it => orderOf(it) == o and settled(it) and ledger.outcomes.get(it) == Ledger::Outcome_Cancelled) and
    ledger.items.keys().forall(it => orderOf(it) == o implies settled(it)))
  pure val maxSteps_witnessCrashBeforeAnchor = 40
}
