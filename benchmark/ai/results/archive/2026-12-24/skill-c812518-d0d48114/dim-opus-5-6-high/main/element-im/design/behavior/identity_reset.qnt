// @title: Identity Reset
// @hazard: Resetting the encryption identity stops half way (declined, crashed or repeated) and leaves the account without the recovery it had, or leaves this device trusting an identity nobody published (REQ-14).
// @contracts: elementIM_synapse_accountKeys
module identity_reset {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import elementIM_synapse_accountKeys as Vault from "../.gen/contract"

  pure val FIRST = "firstIdentity"
  pure val FOREIGN = "foreignIdentity"
  pure val FRESH = Set("identity1", "identity2", "identity3", "identity4")
  pure val CONSENTS = Set("consent1", "consent2", "consent3", "consent4")
  pure val OLD_BACKUP = "backup0"
  pure val NEW_BACKUPS = Set("backup1", "backup2", "backup3", "backup4")

  var vault: Vault::Vault
  // What the account held when an earlier login had finished setting it up.
  var inherited: Set[Vault::Contents]
  // Setup by the earlier login, carried from step to step.
  var toBackUp: Set[str]
  var toRecover: Set[Opt[str]]
  // Identities other people have been shown.
  var publicised: Set[str]
  // Reset attempts of this device, all in memory: chosen, waiting for the owner, published but not yet adopted.
  var drafts: Set[str]
  var awaitingOwner: Set[str]
  var toAdopt: Set[str]
  // Consents the owner gave through the authentication page, each for the identity shown there,
  // and the identities whose publication the owner refused.
  var granted: Set[(str, str)]
  var declined: Set[str]
  // The latest look at the vault that still awaits a decision.
  var seen: Set[Vault::Contents]
  // Durable on this device.
  var trusted: Opt[str]
  var epoch: int
  var lastCall: Call

  // ---------- contract state transition ----------

  pure def vaultAfter(s: Vault::Vault, call: Call): Vault::Vault = match call {
    | elementIM_synapse_accountKeys(op) => match op {
        | consent(a) => { ...s, consents: s.consents.put(a.c, a.i) }
        | publishIdentity(a) =>
            if (a.result == Vault::Publication_ConsentRequired) s
            else { ...s, identity: Some(a.i), consents: match a.c {
              | Some(c) => s.consents.keys().exclude(Set(c)).mapBy(k => s.consents.get(k))
              | Nil => s.consents
            } }
        | storeBackup(a) => if (a.result == Vault::Storage_Stored) { ...s, backup: Some(a.b) } else s
        | removeBackup(_) => { ...s, backup: Nil }
        | storeRecovery(a) => { ...s, recovery: Some(a.r) }
        | removeRecovery(_) => { ...s, recovery: Nil }
        | inspect(_) => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all { lastCall' = call, vault' = vaultAfter(vault, call) }

  action setupUnchanged = all { inherited' = inherited, toBackUp' = toBackUp, toRecover' = toRecover }
  action attemptUnchanged = all { drafts' = drafts, awaitingOwner' = awaitingOwner, toAdopt' = toAdopt }
  action ownerUnchanged = all { granted' = granted, declined' = declined }
  action deviceUnchanged = all { trusted' = trusted, epoch' = epoch }

  action init = all {
    vault' = Vault::initial,
    inherited' = Set(), toBackUp' = Set(), toRecover' = Set(), publicised' = Set(),
    drafts' = Set(), awaitingOwner' = Set(), toAdopt' = Set(),
    granted' = Set(), declined' = Set(),
    seen' = Set(), trusted' = Nil, epoch' = 0,
    lastCall' = NoCall,
  }

  // ---------- the earlier login ----------

  action firstPublish = all {
    vault.identity == Nil,
    toBackUp' = Set(FIRST), toRecover' = toRecover, inherited' = inherited,
    publicised' = publicised.union(Set(FIRST)),
    attemptUnchanged, ownerUnchanged, deviceUnchanged, seen' = seen,
    commit(elementIM_synapse_accountKeys(
      Vault::publishIdentity({ i: FIRST, c: Nil, result: Vault::Publication_Published }))),
  }

  // The backup may carry the signature of an identity that is no longer current.
  action firstBackup(i: str): bool = all {
    i.in(toBackUp),
    nondet signer = Set(FIRST, FOREIGN).oneOf()
    nondet opensIt = Set(true, false).oneOf()
    all {
      toBackUp' = toBackUp.exclude(Set(i)),
      toRecover' = Set(if (opensIt) Some(OLD_BACKUP) else Nil), inherited' = inherited,
      publicised' = publicised, attemptUnchanged, ownerUnchanged, deviceUnchanged, seen' = seen,
      commit(elementIM_synapse_accountKeys(
        Vault::storeBackup({ b: { id: OLD_BACKUP, signer: signer }, result: Vault::Storage_Stored }))),
    }
  }

  action firstRecovery(opens: Opt[str]): bool = all {
    opens.in(toRecover),
    toRecover' = toRecover.exclude(Set(opens)), toBackUp' = toBackUp,
    val r: Vault::Recovery = { identity: FIRST, opens: opens }
    all {
      inherited' = Set({ identity: vault.identity, backup: vault.backup, recovery: Some(r) }),
      publicised' = publicised, attemptUnchanged, ownerUnchanged, deviceUnchanged, seen' = seen,
      commit(elementIM_synapse_accountKeys(Vault::storeRecovery({ r: r }))),
    }
  }

  // ---------- account owner ----------

  action giveConsent(i: str): bool = all {
    i.in(awaitingOwner),
    granted.forall(g => g._2 != i),
    nondet c = CONSENTS.exclude(vault.consents.keys()).oneOf()
    all {
      granted' = granted.union(Set((c, i))), declined' = declined,
      setupUnchanged, publicised' = publicised, attemptUnchanged, deviceUnchanged, seen' = seen,
      commit(elementIM_synapse_accountKeys(Vault::consent({ c: c, i: i }))),
    }
  }

  // The owner refuses, possibly after having agreed a moment ago.
  action decline(i: str): bool = all {
    i.in(awaitingOwner),
    awaitingOwner' = awaitingOwner.exclude(Set(i)), drafts' = drafts, toAdopt' = toAdopt,
    granted' = granted.filter(g => g._2 != i), declined' = declined.union(Set(i)),
    setupUnchanged, publicised' = publicised, deviceUnchanged, seen' = seen,
    commit(NoCall),
  }

  // ---------- this device: resetting ----------

  // Each attempt makes a brand-new identity.
  action startReset(i: str): bool = all {
    vault.recovery != Nil or trusted != Nil,
    drafts == Set(),
    not(i.in(publicised.union(awaitingOwner).union(declined))),
    drafts' = Set(i), awaitingOwner' = awaitingOwner, toAdopt' = toAdopt,
    setupUnchanged, publicised' = publicised, ownerUnchanged, deviceUnchanged, seen' = seen,
    commit(NoCall),
  }

  action tryPublish(i: str): bool = all {
    i.in(drafts),
    drafts' = drafts.exclude(Set(i)), awaitingOwner' = awaitingOwner.union(Set(i)), toAdopt' = toAdopt,
    setupUnchanged, publicised' = publicised, ownerUnchanged, deviceUnchanged, seen' = seen,
    commit(elementIM_synapse_accountKeys(
      Vault::publishIdentity({ i: i, c: Nil, result: Vault::Publication_ConsentRequired }))),
  }

  action publishWithConsent(i: str, c: str): bool = all {
    i.in(awaitingOwner),
    (c, i).in(granted),
    awaitingOwner' = awaitingOwner.exclude(Set(i)), toAdopt' = Set(i), drafts' = drafts,
    granted' = granted.exclude(Set((c, i))), declined' = declined,
    publicised' = publicised.union(Set(i)), seen' = Set(),
    setupUnchanged, deviceUnchanged,
    commit(elementIM_synapse_accountKeys(
      Vault::publishIdentity({ i: i, c: Some(c), result: Vault::Publication_Published }))),
  }

  // REQ-14: a new identity counts on this device only once it has been published.
  action adopt(i: str): bool = all {
    i.in(toAdopt),
    toAdopt' = toAdopt.exclude(Set(i)), drafts' = drafts, awaitingOwner' = awaitingOwner,
    trusted' = Some(i), epoch' = epoch,
    setupUnchanged, publicised' = publicised, ownerUnchanged, seen' = seen,
    commit(NoCall),
  }

  // ---------- this device: putting the vault in order ----------

  // After every step and every restart the device looks again instead of remembering where it was.
  action look = all {
    vault.identity != Nil,
    seen == Set(),
    seen' = Set({ identity: vault.identity, backup: vault.backup, recovery: vault.recovery }),
    setupUnchanged, publicised' = publicised, attemptUnchanged, ownerUnchanged, deviceUnchanged,
    commit(elementIM_synapse_accountKeys(
      Vault::inspect({ result: { identity: vault.identity, backup: vault.backup, recovery: vault.recovery } }))),
  }

  pure def restores(r: Opt[Vault::Recovery], i: Opt[str]): bool = match r {
    | Some(x) => Some(x.identity) == i
    | Nil => false
  }
  pure def opens(r: Opt[Vault::Recovery], id: str): bool = match r {
    | Some(x) => x.opens == Some(id)
    | Nil => false
  }
  pure def signedBy(b: Opt[Vault::Backup], i: Opt[str]): bool = match b {
    | Some(x) => Some(x.signer) == i
    | Nil => false
  }

  action deviceStepUnchanged = all {
    setupUnchanged, publicised' = publicised, attemptUnchanged, ownerUnchanged, epoch' = epoch,
  }

  // A new login regains the identity with the recovery key.
  action regainIdentity(s: Vault::Contents): bool = all {
    s.in(seen),
    toAdopt == Set(),
    trusted != s.identity,
    restores(s.recovery, s.identity),
    trusted' = s.identity, seen' = Set(), deviceStepUnchanged,
    commit(NoCall),
  }

  // REQ-14: recovery material goes only when it restores an identity that has been replaced.
  action retireRecovery(s: Vault::Contents): bool = all {
    s.in(seen),
    trusted == s.identity,
    s.recovery != Nil and not(restores(s.recovery, s.identity)),
    trusted' = trusted, seen' = Set(), deviceStepUnchanged,
    commit(elementIM_synapse_accountKeys(Vault::removeRecovery)),
  }

  // REQ-14: a backup goes only when neither the current identity vouches for it nor any recovery material opens it.
  action retireBackup(s: Vault::Contents, b: Vault::Backup): bool = all {
    s.in(seen),
    s.backup == Some(b),
    trusted == s.identity,
    not(signedBy(s.backup, s.identity)) and not(opens(s.recovery, b.id)),
    s.recovery == Nil or restores(s.recovery, s.identity),
    trusted' = trusted, seen' = Set(), deviceStepUnchanged,
    commit(elementIM_synapse_accountKeys(Vault::removeBackup({ id: b.id }))),
  }

  action renewBackup(s: Vault::Contents): bool = all {
    s.in(seen),
    s.backup == Nil,
    s.recovery == Nil or restores(s.recovery, s.identity),
    trusted == s.identity,
    nondet id = NEW_BACKUPS.oneOf()
    match s.identity {
      | Some(i) => commit(elementIM_synapse_accountKeys(Vault::storeBackup({ b: { id: id, signer: i }, result: Vault::Storage_Stored })))
      | Nil => all { false, commit(NoCall) }
    },
    trusted' = trusted, seen' = Set(), deviceStepUnchanged,
  }

  action renewRecovery(s: Vault::Contents, b: Vault::Backup): bool = all {
    s.in(seen),
    s.backup == Some(b),
    trusted == s.identity,
    signedBy(s.backup, s.identity) and not(opens(s.recovery, b.id)),
    s.recovery == Nil or restores(s.recovery, s.identity),
    trusted' = trusted, seen' = Set(), deviceStepUnchanged,
    commit(elementIM_synapse_accountKeys(Vault::storeRecovery({ r: { identity: b.signer, opens: Some(b.id) } }))),
  }

  // ---------- crash environment ----------

  // The tab is closed: everything not durable is gone, consents already given to the homeserver are not.
  action closeTab = all {
    epoch' = epoch + 1, trusted' = trusted,
    drafts' = Set(), awaitingOwner' = Set(), toAdopt' = Set(), seen' = Set(),
    granted' = Set(), declined' = declined,
    setupUnchanged, publicised' = publicised,
    commit(NoCall),
  }

  // ---------- participants ----------

  pure val participant_earlierLogin = Set("firstPublish", "firstBackup", "firstRecovery")
  pure val participant_accountOwner = Set("giveConsent", "decline")
  pure val participant_thisDevice = Set("startReset", "tryPublish", "publishWithConsent", "adopt", "look",
    "regainIdentity", "retireRecovery", "retireBackup", "renewBackup", "renewRecovery")
  val epoch_thisDevice = epoch
  pure val participant_crashEnv = Set("closeTab")

  pure val NOTHING: Vault::Contents = { identity: Nil, backup: Nil, recovery: Nil }

  action step = {
    nondet i = FRESH.oneOf()
    nondet g = granted.union(Set(("", ""))).oneOf()
    nondet opened = toRecover.union(Set(Nil)).oneOf()
    nondet s = seen.union(Set(NOTHING)).oneOf()
    val b: Vault::Backup = match s.backup { | Some(x) => x | Nil => { id: "", signer: "" } }
    nondet roll = 1.to(8).oneOf()
    any {
      firstPublish, firstBackup(FIRST), firstRecovery(opened),
      all { roll <= 3, startReset(i) },
      tryPublish(i), giveConsent(i), publishWithConsent(g._2, g._1), adopt(i),
      look, regainIdentity(s), retireRecovery(s), retireBackup(s, b), renewBackup(s), renewRecovery(s, b),
      all { roll == 4, decline(i) },
      all { roll == 5 or toAdopt != Set(), epoch < 2, closeTab },
    }
  }

  // ---------- safety on observable state ----------

  def holdsReplacement: bool = trusted != Nil and trusted != Some(FIRST)

  // REQ-14: recovery material never points at a backup that is gone.
  val recoveryStillOpens = match vault.recovery {
    | Some(r) => match r.opens {
        | Some(id) => match vault.backup { | Some(b) => b.id == id | Nil => false }
        | Nil => true
      }
    | Nil => true
  }
  // REQ-14: until this device holds a replacement, whatever could be recovered before can still be recovered.
  // This covers declining, closing the tab at any point, and repairs under an unchanged identity.
  val nothingLostBeforeReplacement = holdsReplacement or inherited.forall(c =>
    restores(vault.recovery, c.identity) and
    match c.backup {
      | Some(b) => opens(c.recovery, b.id) implies (vault.backup == c.backup and opens(vault.recovery, b.id))
      | Nil => true
    })
  // The account never carries an identity whose publication its owner declined.
  val declinedStaysDeclined = match vault.identity { | Some(i) => not(i.in(declined)) | Nil => true }
  // This device never trusts an identity that was abandoned before publication.
  val onlyPublishedTrusted = match trusted { | Some(i) => i.in(publicised) | Nil => true }
  val safety = recoveryStillOpens and nothingLostBeforeReplacement and declinedStaysDeclined and onlyPublishedTrusted

  // ---------- reachability witnesses ----------

  def inOrder: bool = trusted == vault.identity and signedBy(vault.backup, vault.identity) and
    restores(vault.recovery, vault.identity) and recoveryStillOpens
  def isReset: bool = vault.identity != Nil and vault.identity != Some(FIRST)

  val witnessResetCompleted = isReset and inOrder
  pure val maxSteps_witnessResetCompleted = 60
  // The tab closed between publication and adoption, so nobody holds the published identity.
  val witnessOrphanedIdentity = isReset and epoch > 0 and toAdopt == Set() and trusted != vault.identity and
    not(restores(vault.recovery, vault.identity))
  pure val maxSteps_witnessOrphanedIdentity = 35
  // Even from there a further reset goes through: an identity was published in between that this device never held.
  val witnessPublishedAfterOrphan = publicised.size() == 3 and epoch > 0 and
    toAdopt.exists(i => publicised.exclude(Set(FIRST, i)).forall(j => trusted != Some(j)))
  pure val maxSteps_witnessPublishedAfterOrphan = 80
  // The owner declined and everything is as it was.
  val witnessDeclinedUnharmed = declined != Set() and awaitingOwner == Set() and vault.identity == Some(FIRST) and
    restores(vault.recovery, Some(FIRST)) and opens(vault.recovery, OLD_BACKUP)
  pure val maxSteps_witnessDeclinedUnharmed = 40
  // A backup without the current signature is kept because the recovery material still opens it.
  val witnessForeignBackupKept = trusted == Some(FIRST) and vault.identity == Some(FIRST) and
    vault.backup == Some({ id: OLD_BACKUP, signer: FOREIGN }) and opens(vault.recovery, OLD_BACKUP)
  pure val maxSteps_witnessForeignBackupKept = 30
  // A backup that nothing opens any more is replaced under an unchanged identity.
  val witnessDeadBackupReplaced = vault.identity == Some(FIRST) and signedBy(vault.backup, Some(FIRST)) and
    not(opens(vault.recovery, OLD_BACKUP)) and inOrder and not(vault.backup == Some({ id: OLD_BACKUP, signer: FIRST }))
  pure val maxSteps_witnessDeadBackupReplaced = 60
}
