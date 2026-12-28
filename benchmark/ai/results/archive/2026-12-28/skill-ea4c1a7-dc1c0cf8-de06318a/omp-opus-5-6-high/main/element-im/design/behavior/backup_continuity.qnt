// @title: Backup Replacement & Recovery
// @hazard: After the operator or another device replaces the backup, or a crash interrupts a replacement of the backup or of the recovery key, message keys go into a backup the user cannot open, or the account counts as healthy on this device although no recovery key the user still keeps opens the present secrets.
// @contracts: elementIm_homeserver_backupVault, elementIm_client_recovery
module backup_continuity {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import elementIm_homeserver_backupVault as Vault from "../.gen/contract"
  import elementIm_client_recovery as Recovery from "../.gen/contract"

  pure val ME = "myIdentity"
  pure val OWN_LOCKS = Set("lock1", "lock2", "lock3")
  pure val FOREIGN_LOCK = "otherDeviceLock"
  pure val OPERATOR_LOCK = "operatorLock"
  // Recovery keys offered here while none is set up, those offered later to change a working one, and the one another device set up.
  pure val FIRST_KEYS = Set("first", "retry")
  pure val CHANGED_KEYS = Set("changed", "changedRetry")
  pure val THEIR_KEY = "theirs"
  pure val PAPER_KEYS = FIRST_KEYS.union(CHANGED_KEYS).union(Set(THEIR_KEY))
  pure val COPY = { verified: true, firstReadable: 0, forwards: 0 }

  // A request to seal names the box it means to replace.
  type SealRequest = { sealed: Vault::Sealed, replaced: Vault::RecoveryBox, fresh: bool }

  var vault: Vault::Vault
  // Requests on their way to the homeserver; a crash of the device does not stop them.
  var sealRequests: Set[SealRequest]
  var safe: Recovery::Safekeeping
  // Recovery keys the user has written down and still keeps.
  var paper: Set[Vault::RecoveryKey]
  // Backup keys this user has generated so far on this device.
  var generated: Set[Vault::BackupLock]
  // Backup secrets kept by another device of the same user.
  var elsewhere: Set[Vault::BackupLock]
  // Whether another confirmed device is at hand to confirm this one; fixed for a run.
  var otherDeviceAtHand: bool
  // Working memory of this device, lost in a crash.
  var seen: Set[Vault::Shown]
  var toCreate: Set[Vault::BackupLock]
  var onScreen: Set[Vault::RecoveryKey]
  // fresh marks a key the user has just written down, as opposed to the present one used again.
  var toSeal: Set[{ key: Vault::RecoveryKey, fresh: bool }]
  var awaited: Set[SealRequest]
  var finished: Set[Vault::RecoveryKey]
  var epoch: int
  var lastCall: Call

  // ---------- contract state transition ----------

  pure def vaultAfter(s: Vault::Vault, call: Call): Vault::Vault = match call {
    | elementIm_homeserver_backupVault(op) => match op {
        | createVersion(a) => { ...s, latest: a.result, versions: s.versions.put(a.result, { offer: a.o, copies: Map() }) }
        | upload(a) => if (a.v.in(s.versions.keys()) and a.v == s.latest) {
              val b = s.versions.get(a.v)
              { ...s, versions: s.versions.put(a.v, { ...b, copies: b.copies.put(a.m, Vault::kept(b.copies, a.m, a.offered)) }) }
            } else s
        | show(_) => s
        | fetch(_) => s
        | deleteVersion(a) => { ...s, versions: s.versions.keys().exclude(Set(a.v)).mapBy(v => s.versions.get(v)) }
        | sealSecrets(a) => if (s.recoveryBox == a.replaced) { ...s, recoveryBox: Vault::RecoveryBox_Sealed(a.s) } else s
      }
    | _ => s
  }

  pure def safeAfter(s: Recovery::Safekeeping, call: Call): Recovery::Safekeeping = match call {
    | elementIm_client_recovery(op) => match op {
        | holdIdentity(a) => { own: { ...s.own, identities: Set(a.i) } }
        | holdLock(a) => { own: { ...s.own, locks: Set(a.k) } }
        | openSealed(a) => if (a.k.in(Vault::openers(a.a.vault.recoveryBox))) { own: Recovery::restored(s.own, a.a) } else s
        | _ => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    vault' = vaultAfter(vault, call),
    safe' = safeAfter(safe, call),
  }

  action init = {
    nondet atHand = Set(true, false).oneOf()
    all {
      vault' = Vault::initial,
      safe' = Recovery::initial,
      paper' = Set(), generated' = Set(), elsewhere' = Set(), otherDeviceAtHand' = atHand,
      seen' = Set(), toCreate' = Set(), onScreen' = Set(), toSeal' = Set(), awaited' = Set(), finished' = Set(),
      sealRequests' = Set(),
      epoch' = 0,
      lastCall' = NoCall,
    }
  }

  def shownNow: Vault::Shown =
    { version: vault.latest, offered: Vault::offers(vault.versions, vault.latest), recoveryBox: vault.recoveryBox }
  def accountWith(v: Vault::Shown): Recovery::Account =
    { identity: ME, confirmedElsewhere: if (otherDeviceAtHand) Set("otherDevice") else Set(), vault: v }
  def health(v: Vault::Shown): Recovery::Health = Recovery::assess(safe.own, accountWith(v))

  action nothingElse = all { paper' = paper, generated' = generated, elsewhere' = elsewhere, otherDeviceAtHand' = otherDeviceAtHand, epoch' = epoch }
  action sealingUnchanged = all { sealRequests' = sealRequests, awaited' = awaited }
  action proceduresUnchanged = all { toCreate' = toCreate, onScreen' = onScreen, toSeal' = toSeal, finished' = finished, sealingUnchanged }

  // ---------- this device ----------

  action confirmDevice = all {
    otherDeviceAtHand,
    not(ME.in(safe.own.identities)),
    seen' = seen, proceduresUnchanged, nothingElse,
    commit(elementIm_client_recovery(Recovery::holdIdentity({ i: ME }))),
  }

  action look = all {
    seen' = Set(shownNow),
    proceduresUnchanged, nothingElse,
    commit(elementIm_homeserver_backupVault(Vault::show({ result: shownNow }))),
  }

  // The device tells the user which repair the account needs.
  action reportHealth(v: Vault::Shown): bool = all {
    v.in(seen),
    seen' = seen, proceduresUnchanged, nothingElse,
    commit(elementIm_client_recovery(Recovery::checkHealth({ a: accountWith(v), result: health(v) }))),
  }

  // The secret is on this device before the homeserver learns of the new backup, so that a crash in between does not call for yet another replacement.
  action draftBackup(lock: Vault::BackupLock, v: Vault::Shown): bool = all {
    v.in(seen),
    toCreate == Set(), toSeal == Set(), awaited == Set(),
    health(v).in(Set(Recovery::Health_TurnOnBackup, Recovery::Health_ReplaceBackup)),
    not(lock.in(generated)),
    generated' = generated.union(Set(lock)),
    toCreate' = Set(lock),
    seen' = Set(), onScreen' = onScreen, toSeal' = toSeal, finished' = finished, sealingUnchanged,
    paper' = paper, elsewhere' = elsewhere, otherDeviceAtHand' = otherDeviceAtHand, epoch' = epoch,
    commit(elementIm_client_recovery(Recovery::holdLock({ k: lock }))),
  }

  action createBackup(lock: Vault::BackupLock): bool = all {
    lock.in(toCreate),
    toCreate' = Set(),
    seen' = Set(), onScreen' = onScreen, toSeal' = toSeal, finished' = finished, sealingUnchanged, nothingElse,
    commit(elementIm_homeserver_backupVault(Vault::createVersion({ o: { lock: lock, signers: Set(ME) }, result: vault.latest + 1 }))),
  }

  // REQ-33: a refused upload tells the device that its view is outdated.
  action uploadKey(v: Vault::Shown): bool = all {
    v.in(seen),
    Recovery::uploadable(safe.own, v),
    val accepted = v.version == vault.latest and v.version.in(vault.versions.keys())
    all {
      seen' = if (accepted) seen else Set(),
      commit(elementIm_homeserver_backupVault(Vault::upload({ v: v.version, m: "messageKey", offered: COPY,
        result: if (accepted) Vault::Upload_Result_Stored else Vault::Upload_Result_NotWritable }))),
    },
    proceduresUnchanged, nothingElse,
  }

  // REQ-38: a new recovery key is shown first; nothing changes until the user has it.
  action showRecoveryKey(k: Vault::RecoveryKey, v: Vault::Shown): bool = all {
    v.in(seen),
    toCreate == Set(), onScreen == Set(), toSeal == Set(), awaited == Set(), finished == Set(),
    (k.in(FIRST_KEYS) and health(v) == Recovery::Health_SetUpRecovery) or
      (k.in(CHANGED_KEYS) and health(v) == Recovery::Health_Healthy),
    not(k.in(paper)),
    onScreen' = Set(k),
    seen' = seen, toCreate' = toCreate, toSeal' = toSeal, finished' = finished, sealingUnchanged, nothingElse,
    commit(NoCall),
  }

  // Sealing again under the present recovery key adds the secrets it does not hold yet.
  action enterKeyToReseal(k: Vault::RecoveryKey, v: Vault::Shown): bool = all {
    v.in(seen),
    k.in(paper),
    health(v) == Recovery::Health_SealAgain,
    k.in(Vault::openers(v.recoveryBox)),
    toSeal == Set(), onScreen == Set(), awaited == Set(),
    toSeal' = Set({ key: k, fresh: false }),
    seen' = seen, toCreate' = toCreate, onScreen' = onScreen, finished' = finished, nothingElse,
    sealingUnchanged,
    commit(NoCall),
  }

  // Sends the secrets held here, to replace the box this device last saw.
  action seal(t: { key: Vault::RecoveryKey, fresh: bool }, v: Vault::Shown): bool = all {
    t.in(toSeal),
    v.in(seen),
    toCreate == Set(),
    val request: SealRequest = { sealed: { opener: t.key, identities: safe.own.identities, locks: safe.own.locks }, replaced: v.recoveryBox, fresh: t.fresh }
    all {
      sealRequests' = sealRequests.union(Set(request)),
      awaited' = Set(request),
    },
    toSeal' = Set(),
    seen' = seen, toCreate' = toCreate, onScreen' = onScreen, finished' = finished, nothingElse,
    commit(NoCall),
  }

  // ---------- homeserver ----------

  // A device still waiting for the answer reports a new recovery key as finished only if the secrets are now sealed under it.
  action handleSealRequest(q: SealRequest): bool = all {
    q.in(sealRequests),
    val current = vault.recoveryBox == q.replaced
    all {
      finished' = if (current and q.fresh and q.in(awaited)) Set(q.sealed.opener) else finished,
      commit(elementIm_homeserver_backupVault(Vault::sealSecrets({ s: q.sealed, replaced: q.replaced,
        result: if (current) Vault::SealSecrets_Result_Stored else Vault::SealSecrets_Result_Outdated }))),
    },
    seen' = if (q.in(awaited)) Set() else seen,
    sealRequests' = sealRequests.exclude(Set(q)), awaited' = awaited.exclude(Set(q)),
    toCreate' = toCreate, onScreen' = onScreen, toSeal' = toSeal, nothingElse,
  }

  // ---------- this device: restoring ----------

  // REQ-42: the written-down recovery key brings the sealed secrets back.
  // Restoring waits for an unfinished replacement, so that the secret about to become current stays on this device.
  action enterKeyToRestore(k: Vault::RecoveryKey, v: Vault::Shown): bool = all {
    v.in(seen),
    toCreate == Set(),
    k.in(paper),
    v.recoveryBox != Vault::RecoveryBox_NotSetUp,
    health(v).in(Set(Recovery::Health_EnterRecoveryKey, Recovery::Health_ConfirmDevice)),
    seen' = seen, proceduresUnchanged, nothingElse,
    commit(elementIm_client_recovery(Recovery::openSealed({ k: k, a: accountWith(v),
      result: if (not(k.in(Vault::openers(v.recoveryBox)))) Recovery::Opening_WrongKey
        else if (ME.in(Vault::sealedIdentities(v.recoveryBox))) Recovery::Opening_Restored
        else Recovery::Opening_IdentityNotSealed }))),
  }

  // ---------- user ----------

  action writeDownKey(k: Vault::RecoveryKey): bool = all {
    k.in(onScreen),
    paper' = paper.union(Set(k)),
    onScreen' = Set(),
    toSeal' = Set({ key: k, fresh: true }),
    generated' = generated, elsewhere' = elsewhere, otherDeviceAtHand' = otherDeviceAtHand, epoch' = epoch,
    seen' = seen, toCreate' = toCreate, finished' = finished, sealingUnchanged,
    commit(NoCall),
  }

  // REQ-38: the user throws older keys away once told that the new one is in place, and not before.
  action discardOlderKeys(k: Vault::RecoveryKey): bool = all {
    k.in(finished),
    paper' = Set(k),
    finished' = Set(),
    generated' = generated, elsewhere' = elsewhere, otherDeviceAtHand' = otherDeviceAtHand, epoch' = epoch,
    seen' = seen, toCreate' = toCreate, onScreen' = onScreen, toSeal' = toSeal,
    sealingUnchanged,
    commit(NoCall),
  }

  // ---------- other parties acting on the homeserver ----------

  action otherDeviceReplaces = all {
    not(FOREIGN_LOCK.in(elsewhere)),
    elsewhere' = elsewhere.union(Set(FOREIGN_LOCK)),
    paper' = paper, generated' = generated, otherDeviceAtHand' = otherDeviceAtHand, epoch' = epoch, seen' = seen, proceduresUnchanged,
    commit(elementIm_homeserver_backupVault(Vault::createVersion({ o: { lock: FOREIGN_LOCK, signers: Set(ME) }, result: vault.latest + 1 }))),
  }

  // The other device may go offline between replacing the backup and sealing its secret.
  action otherDeviceSeals(k: Vault::RecoveryKey): bool = all {
    FOREIGN_LOCK.in(elsewhere),
    k.in(paper),
    k.in(Vault::openers(vault.recoveryBox)),
    Vault::sealedLocks(vault.recoveryBox) != Set(FOREIGN_LOCK),
    Vault::offers(vault.versions, vault.latest).exists(o => o.lock == FOREIGN_LOCK),
    seen' = seen, proceduresUnchanged, nothingElse,
    commit(elementIm_homeserver_backupVault(Vault::sealSecrets({ s: { opener: k, identities: Set(ME), locks: Set(FOREIGN_LOCK) },
      replaced: vault.recoveryBox, result: Vault::SealSecrets_Result_Stored }))),
  }

  // The other device may also be the one that sets up recovery.
  action otherDeviceSetsUpRecovery = all {
    FOREIGN_LOCK.in(elsewhere),
    vault.recoveryBox == Vault::RecoveryBox_NotSetUp,
    Vault::offers(vault.versions, vault.latest).exists(o => o.lock == FOREIGN_LOCK),
    paper' = paper.union(Set(THEIR_KEY)),
    generated' = generated, elsewhere' = elsewhere, otherDeviceAtHand' = otherDeviceAtHand, epoch' = epoch, seen' = seen, proceduresUnchanged,
    commit(elementIm_homeserver_backupVault(Vault::sealSecrets({ s: { opener: THEIR_KEY, identities: Set(ME), locks: Set(FOREIGN_LOCK) },
      replaced: vault.recoveryBox, result: Vault::SealSecrets_Result_Stored }))),
  }

  action operatorPlantsBackup = all {
    not(vault.versions.keys().exists(n => vault.versions.get(n).offer.lock == OPERATOR_LOCK)),
    seen' = seen, proceduresUnchanged, nothingElse,
    commit(elementIm_homeserver_backupVault(Vault::createVersion({ o: { lock: OPERATOR_LOCK, signers: Set("operatorIdentity") }, result: vault.latest + 1 }))),
  }

  // The operator cannot sign for the user, but it can present an offer the user signed earlier as a new version.
  action operatorReplaysOffer(n: int): bool = all {
    n.in(vault.versions.keys()),
    n != vault.latest,
    vault.latest < 8,
    seen' = seen, proceduresUnchanged, nothingElse,
    commit(elementIm_homeserver_backupVault(Vault::createVersion({ o: vault.versions.get(n).offer, result: vault.latest + 1 }))),
  }

  // Deleting the newest backup never makes an older one writable again.
  action operatorDeletesBackup = all {
    vault.latest.in(vault.versions.keys()),
    seen' = seen, proceduresUnchanged, nothingElse,
    commit(elementIm_homeserver_backupVault(Vault::deleteVersion({ v: vault.latest }))),
  }

  // A crash matters only while a procedure is unfinished; otherwise it only costs another look.
  // Requests to seal stay under way. A backup created late has the effect of a replayed offer whose secret is missing here.
  action crash = all {
    toCreate != Set() or onScreen != Set() or toSeal != Set() or awaited != Set() or finished != Set(),
    epoch' = epoch + 1,
    seen' = Set(), toCreate' = Set(), onScreen' = Set(), toSeal' = Set(), awaited' = Set(), finished' = Set(), sealRequests' = sealRequests,
    paper' = paper, generated' = generated, elsewhere' = elsewhere, otherDeviceAtHand' = otherDeviceAtHand,
    commit(NoCall),
  }

  // ---------- participants ----------

  pure val participant_thisDevice = Set("confirmDevice", "look", "reportHealth", "draftBackup", "createBackup", "uploadKey", "showRecoveryKey",
    "enterKeyToReseal", "seal", "enterKeyToRestore")
  pure val participant_homeserver = Set("handleSealRequest")
  val epoch_thisDevice = epoch
  pure val participant_user = Set("writeDownKey", "discardOlderKeys")
  pure val participant_otherDevice = Set("otherDeviceReplaces", "otherDeviceSeals", "otherDeviceSetsUpRecovery")
  pure val participant_operator = Set("operatorPlantsBackup", "operatorReplaysOffer", "operatorDeletesBackup")
  pure val participant_crashEnv = Set("crash")

  action step = {
    nondet lock = OWN_LOCKS.oneOf()
    nondet k = PAPER_KEYS.oneOf()
    nondet v = seen.union(Set({ ...shownNow, version: -1 })).oneOf()
    nondet t = toSeal.union(Set({ key: "", fresh: false })).oneOf()
    nondet q = sealRequests.union(Set({ sealed: { opener: "", identities: Set(), locks: Set() }, replaced: Vault::RecoveryBox_NotSetUp, fresh: false })).oneOf()
    nondet n = vault.versions.keys().union(Set(-1)).oneOf()
    nondet roll = 1.to(16).oneOf()
    any {
      confirmDevice,
      all { roll <= 8, look },
      draftBackup(lock, v),
      createBackup(lock),
      uploadKey(v),
      showRecoveryKey(k, v),
      writeDownKey(k),
      enterKeyToReseal(k, v),
      seal(t, v),
      all { roll <= 8, handleSealRequest(q) },
      discardOlderKeys(k),
      enterKeyToRestore(k, v),
      all { roll == 9, reportHealth(v) },
      all { roll == 15, otherDeviceSetsUpRecovery },
      all { roll == 10, otherDeviceReplaces },
      all { roll <= 4, otherDeviceSeals(k) },
      all { roll == 11, operatorPlantsBackup },
      all { roll == 12, operatorDeletesBackup },
      all { roll == 13, epoch < 2, crash },
      all { roll == 14, operatorReplaysOffer(n) },
    }
  }

  // ---------- safety on observable state ----------

  // Nothing is ever uploaded for the operator to open.
  val operatorBackupStaysEmpty = vault.versions.keys().forall(n =>
    vault.versions.get(n).offer.lock == OPERATOR_LOCK implies vault.versions.get(n).copies == Map())
  // Keys in the current backup can be opened by a device of the user or by the recovery key.
  val currentBackupStaysReadable = vault.versions.keys().forall(n =>
    (n == vault.latest and vault.versions.get(n).copies != Map()) implies
      vault.versions.get(n).offer.lock.in(safe.own.locks.union(elsewhere).union(Vault::sealedLocks(vault.recoveryBox))))
  // REQ-38, REQ-42: whenever the account as it is now counts as healthy, a recovery key the user still keeps opens the identity and the backup in use.
  val healthyMeansRecoverable = health(shownNow) == Recovery::Health_Healthy implies all {
    Vault::openers(vault.recoveryBox).exists(k => k.in(paper)),
    Vault::sealedIdentities(vault.recoveryBox) == Set(ME),
    shownNow.offered.forall(o => o.lock.in(Vault::sealedLocks(vault.recoveryBox))),
  }
  val safety = operatorBackupStaysEmpty and currentBackupStaysReadable and healthyMeansRecoverable

  // ---------- reachability witnesses ----------

  val healthy = health(shownNow) == Recovery::Health_Healthy
  val currentLocks = shownNow.offered.map(o => o.lock)
  val everOffered = vault.versions.keys().map(n => vault.versions.get(n).offer.lock)
  val nothingDeleted = vault.versions.keys().size() == vault.latest
  // Keys generated for a backup that a crash kept from ever being created.
  val interrupted = generated.exclude(everOffered).exclude(toCreate) != Set() and nothingDeleted

  // After a crash interrupted the creation of a backup, one made here was replaced by another, and sealing again under the present recovery key made the device healthy.
  val witnessHealthyAfterInterruption = healthy and interrupted and finished == Set() and match lastCall {
    | elementIm_homeserver_backupVault(op) => match op { | sealSecrets(x) => x.s.locks.subseteq(generated) | _ => false }
    | _ => false
  }
  pure val maxSteps_witnessHealthyAfterInterruption = 100
  // The other device has sealed the secret of its backup under the recovery key that was set up here.
  val witnessForeignSecretSealed = safe.own.locks != Set(FOREIGN_LOCK) and match lastCall {
    | elementIm_homeserver_backupVault(op) => match op { | sealSecrets(x) => x.s.locks == Set(FOREIGN_LOCK) and x.s.opener != THEIR_KEY | _ => false }
    | _ => false
  }
  pure val maxSteps_witnessForeignSecretSealed = 80
  // REQ-38: a request sent before a crash arrives after another recovery key was set up, and is refused.
  val witnessLateSealRefused = match lastCall {
    | elementIm_homeserver_backupVault(op) => match op { | sealSecrets(x) => x.result == Vault::SealSecrets_Result_Outdated and healthy | _ => false }
    | _ => false
  }
  pure val maxSteps_witnessLateSealRefused = 100
  // REQ-42: with no other device at hand, the recovery key confirmed this one.
  val witnessConfirmedByRecoveryKey = not(otherDeviceAtHand) and ME.in(safe.own.identities)
  pure val maxSteps_witnessConfirmedByRecoveryKey = 60
  // REQ-38: the change of a working recovery key was interrupted before sealing, and the older key the user still keeps is the one that opens.
  val witnessKeyChangeInterrupted = healthy and epoch > 0 and toSeal == Set() and paper.exists(k => k.in(CHANGED_KEYS)) and
    Vault::openers(vault.recoveryBox).subseteq(FIRST_KEYS)
  pure val maxSteps_witnessKeyChangeInterrupted = 80
  // REQ-42: the secret of a backup made by another device arrives through the recovery key.
  val witnessForeignBackupRestored = safe.own.locks == Set(FOREIGN_LOCK) and currentLocks == Set(FOREIGN_LOCK)
  pure val maxSteps_witnessForeignBackupRestored = 80
  // The backup was replaced by a planted one while this device still holds an outdated view.
  val witnessPlantedUnderOutdatedView = currentLocks == Set(OPERATOR_LOCK) and seen.exists(v => v.version < vault.latest and v.version > 0)
  pure val maxSteps_witnessPlantedUnderOutdatedView = 60
  // An old backup whose secret this device no longer holds is presented anew under a genuine signature.
  val witnessReplayedOffer = nothingDeleted and seen.contains(shownNow) and
    currentLocks.exists(l => l.in(generated) and not(l.in(safe.own.locks)))
  pure val maxSteps_witnessReplayedOffer = 80
  // REQ-38: the changed recovery key has replaced the older one, which the user has thrown away.
  val witnessRecoveryKeyChanged = healthy and Vault::openers(vault.recoveryBox).subseteq(CHANGED_KEYS) and paper == Vault::openers(vault.recoveryBox)
  pure val maxSteps_witnessRecoveryKeyChanged = 80
  // REQ-33: keys were uploaded into the backup that replaced an earlier, also filled one.
  val witnessUploadAfterReplacement = vault.versions.keys().filter(n => vault.versions.get(n).copies != Map()).size() >= 2
  pure val maxSteps_witnessUploadAfterReplacement = 60
}
