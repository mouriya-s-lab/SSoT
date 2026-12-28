// @title: Device Key Change Notice and Query
// @hazard: A client is told a device changed, queries through a lagging reader, and marks the device up to date with a missing or older key.
// @contracts: elementIm_homeserver_deviceDirectory
module keyVisibility {
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import elementIm_homeserver_deviceDirectory as Dir from "../.gen/contract"

  pure val DEVICES = Set("d1", "d2")
  pure val KEYS = Set("k1", "k2")

  var directory: Dir::Directory
  var notices: Set[(Dir::DeviceId, int)]
  var resolved: Set[(Dir::DeviceId, int, Dir::Key)]
  var behind: Set[(Dir::DeviceId, int)]
  var lastCall: Call

  action init = all {
    directory' = Dir::initial,
    notices' = Set(),
    resolved' = Set(),
    behind' = Set(),
    lastCall' = NoCall,
  }

  action uploadKey(d: str, k: str): bool = all {
    directory.log.length() < 3,
    val p = directory.log.length() + 1
    all {
      directory' = { ...directory, log: directory.log.append({ device: d, key: k }) },
      notices' = notices.union(Set((d, p))),
      resolved' = resolved, behind' = behind,
      lastCall' = elementIm_homeserver_deviceDirectory(Dir::upload({ d: d, k: k, result: p })),
    }
  }

  action replicate(upto: int): bool = all {
    directory.visible < upto,
    upto <= directory.log.length(),
    directory' = { ...directory, visible: upto },
    notices' = notices, resolved' = resolved, behind' = behind,
    lastCall' = elementIm_homeserver_deviceDirectory(Dir::advance({ upto: upto })),
  }

  // A notice is consumed only by an answer that carries a key.
  action queryNotice(n: (str, int), i: int): bool = all {
    n.in(notices),
    if (n._2 > directory.visible) all {
      i == 0,
      notices' = notices,
      resolved' = resolved,
      behind' = behind.union(Set(n)),
      lastCall' = elementIm_homeserver_deviceDirectory(
        Dir::query({ d: n._1, since: n._2, result: Dir::Answer_Behind(Dir::Behind_Behind) })),
    } else all {
      i >= n._2,
      i <= directory.visible,
      directory.log[i - 1].device == n._1,
      notices' = notices.exclude(Set(n)),
      resolved' = resolved.union(Set((n._1, n._2, directory.log[i - 1].key))),
      behind' = behind,
      lastCall' = elementIm_homeserver_deviceDirectory(
        Dir::query({ d: n._1, since: n._2, result: Dir::Answer_Fresh({ key: directory.log[i - 1].key }) })),
    },
    directory' = directory,
  }

  pure val participant_uploader = Set("uploadKey")
  pure val participant_replication = Set("replicate")
  pure val participant_client = Set("queryNotice")

  action step = {
    nondet d = DEVICES.oneOf()
    nondet k = KEYS.oneOf()
    nondet upto = 1.to(3).oneOf()
    nondet i = 0.to(3).oneOf()
    nondet n = notices.union(Set(("", 0))).oneOf()
    any { uploadKey(d, k), replicate(upto), queryNotice(n, i) }
  }

  // ---------- safety ----------

  // Every resolved notice carries a key uploaded at or after the noticed change.
  val answeredFreshEnough = resolved.forall(r =>
    1.to(directory.log.length()).exists(j =>
      j >= r._2 and directory.log[j - 1].device == r._1 and directory.log[j - 1].key == r._3))
  // No notice is forgotten without an answer.
  val noNoticeLost = 1.to(directory.log.length()).forall(p =>
    notices.exists(n => n._2 == p) or resolved.exists(r => r._2 == p))
  val safety = answeredFreshEnough and noNoticeLost

  // ---------- reachability witnesses ----------

  val witnessBehindThenFresh = behind.exists(b => resolved.exists(r => r._1 == b._1 and r._2 == b._2))
  // The reader is behind a notice while still showing an older key of the same device.
  val witnessBehindWithOlderKey = behind.exists(b => b._2 > directory.visible and
    1.to(directory.visible).exists(j => directory.log[j - 1].device == b._1))
  pure val maxSteps_witnessBehindWithOlderKey = 30
  val witnessOlderNoticeNewerKey = resolved.exists(r => r._2 == 1 and directory.log.length() > 1 and r._3 != directory.log[0].key)
  pure val maxSteps_witnessOlderNoticeNewerKey = 30
}
