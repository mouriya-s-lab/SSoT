// @title: Backup Replacement across Devices
// @hazard: A device stops between replacing the backup and storing its sealed key, or two devices replace it at once, and the active backup can no longer be opened with the recovery key or by any own device (REQ-25).
// @contracts: elementIm_homeserver_keyVault, elementIm_webApp_keyRecovery
module recovery_rotation {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import key_custody as Custody from "../.gen/contract"
  import elementIm_homeserver_keyVault as Vault from "../.gen/contract"
  import elementIm_webApp_keyRecovery as Recovery from "../.gen/contract"

  pure val DEVICES = Set("phone", "laptop")
  pure val LABELS = Set("k1", "k2", "k3")

  // The vault survives everything; keys held by a device are kept on it and survive a restart.
  var vault: Vault::Vault
  var devices: Recovery::Devices
  // Steps a running device still intends to take; lost when it stops.
  var toCreate: Set[(Recovery::OwnDevice, Custody::BackupLabel)]
  var toStore: Set[(Recovery::OwnDevice, Custody::BackupLabel)]
  var crashes: int
  var lastCall: Call

  def heldBy(d: Recovery::OwnDevice): Set[Custody::BackupLabel] =
    if (d.in(devices.custody.keys())) devices.custody.get(d).held else Set()
  def isActive(label: Custody::BackupLabel): bool =
    match Vault::activeIn(vault.backups, vault.newest) { | Some(b) => vault.backups.get(b) == label | Nil => false }
  // Whether the recovery key alone would open the active backup.
  def recoverable: bool = match vault.envelope {
    | Some(e) => LABELS.exists(l => isActive(l) and Custody::opens(e, l))
    | Nil => false
  }

  // ---------- contract state transition ----------

  pure def vaultAfter(s: Vault::Vault, call: Call): Vault::Vault = match call {
    | elementIm_homeserver_keyVault(op) => match op {
        | createBackup(a) => { ...s, backups: s.backups.put(a.result, a.label), newest: a.result }
        | storeEnvelope(a) => { ...s, envelope: Some(a.e) }
        | _ => s
      }
    | _ => s
  }

  pure def devicesAfter(s: Recovery::Devices, call: Call): Recovery::Devices = match call {
    | elementIm_webApp_keyRecovery(op) => match op {
        | keepKey(a) => { custody: s.custody.put(a.d,
            if (a.d.in(s.custody.keys())) { ...s.custody.get(a.d), held: s.custody.get(a.d).held.union(Set(a.label)) }
            else { held: Set(a.label), recognised: Nil }) }
        | _ => s
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    vault' = vaultAfter(vault, call),
    devices' = devicesAfter(devices, call),
  }

  action init = all {
    vault' = Vault::initial, devices' = Recovery::initial,
    toCreate' = Set(), toStore' = Set(), crashes' = 0,
    lastCall' = NoCall,
  }

  // ---------- own device replacing the backup ----------

  // REQ-25: the new key is kept on the device before any backup depends on it.
  action beginRotation(d: Recovery::OwnDevice, label: Custody::BackupLabel): bool = all {
    DEVICES.forall(x => not(label.in(heldBy(x)))),
    toCreate.union(toStore).forall(x => x._1 != d),
    toCreate' = toCreate.union(Set((d, label))),
    commit(elementIm_webApp_keyRecovery(Recovery::keepKey({ d: d, label: label }))),
    toStore' = toStore, crashes' = crashes,
  }

  action createActive(d: Recovery::OwnDevice, label: Custody::BackupLabel): bool = all {
    (d, label).in(toCreate),
    toCreate' = toCreate.exclude(Set((d, label))),
    toStore' = toStore.union(Set((d, label))),
    commit(elementIm_homeserver_keyVault(Vault::createBackup({ label: label, result: vault.newest + 1 }))),
    crashes' = crashes,
  }

  action storeSealed(d: Recovery::OwnDevice, label: Custody::BackupLabel): bool = all {
    (d, label).in(toStore),
    toStore' = toStore.exclude(Set((d, label))),
    commit(elementIm_homeserver_keyVault(Vault::storeEnvelope({ e: Custody::seal(label) }))),
    toCreate' = toCreate, crashes' = crashes,
  }

  // ---------- faults ----------

  action stopDevice(d: Recovery::OwnDevice): bool = all {
    crashes < 2,
    crashes' = crashes + 1,
    toCreate' = toCreate.filter(x => x._1 != d),
    toStore' = toStore.filter(x => x._1 != d),
    commit(NoCall),
  }

  // ---------- participants ----------

  pure val participant_ownDevice = Set("beginRotation", "createActive", "storeSealed")
  val epoch_ownDevice = crashes
  pure val participant_crashEnv = Set("stopDevice")

  action step = {
    nondet d = DEVICES.oneOf()
    nondet label = LABELS.oneOf()
    nondet create = toCreate.union(Set(("", ""))).oneOf()
    nondet store = toStore.union(Set(("", ""))).oneOf()
    nondet roll = 1.to(4).oneOf()
    any {
      beginRotation(d, label), createActive(create._1, create._2), storeSealed(store._1, store._2),
      all { roll == 1, stopDevice(d) },
    }
  }

  // ---------- safety on observable state ----------

  // REQ-25: the active backup is never out of reach of both the recovery key and every own device.
  val safety = LABELS.forall(l => isActive(l) implies (recoverable or DEVICES.exists(d => l.in(heldBy(d)))))

  // ---------- reachability witnesses ----------

  // A finished replacement: the recovery key opens a backup that took over from an earlier one.
  val witnessReplaced = recoverable and vault.newest > 1 and toStore == Set()
  // One device replaced the backup again but stopped before storing: the sealed key still opens only the earlier backup.
  val witnessStoppedBeforeStoring = DEVICES.exists(d => heldBy(d) == Set()) and toStore == Set() and
    vault.envelope != Nil and not(recoverable)
  // Two devices are replacing the backup at the same time.
  val witnessRacingRotations = toStore.map(x => x._1).size() == 2
  // Both devices finished without any stop, yet stored their sealed keys in the opposite order.
  val witnessStoredInOppositeOrder = crashes == 0 and toCreate == Set() and toStore == Set() and
    vault.newest > 1 and not(recoverable)
}
