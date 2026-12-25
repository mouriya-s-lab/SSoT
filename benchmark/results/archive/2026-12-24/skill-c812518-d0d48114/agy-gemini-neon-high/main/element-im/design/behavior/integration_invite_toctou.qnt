// @title: Integration Manager Invite History-Sharing TOCTOU
// @hazard: Untrusted homeserver flips room history visibility to shared while user confirmation dialog is open (REQ-16), or spoofed frame / wrong room / concurrent close attempts to execute invite (REQ-15).
// @contracts: elementIm_webApp_widgetSecurityBridge
module integration_invite_toctou {
  import contract.* from "../.gen/contract"
  import Vdm as Vdm from "../.gen/contract"
  import elementIm_webApp_widgetSecurityBridge as Bridge from "../.gen/contract"

  // ---------- Domain Constants ----------
  pure val ROOM_1: Bridge::RoomId = "r1"
  pure val ROOM_2: Bridge::RoomId = "r2"
  pure val FRAME_MGR_1: Bridge::FrameId = "frame_mgr_1"
  pure val FRAME_MGR_2: Bridge::FrameId = "frame_mgr_2"
  pure val FRAME_SPOOF: Bridge::FrameId = "frame_spoof"

  // ---------- State Variables ----------
  var lastCall: Call
  var bridge: Bridge::BridgeState

  // Untrusted homeserver controlled room history visibility per room
  var roomHistoryShared: Bridge::RoomId -> bool
  // Cross-frame message channel from external iframes (legitimate or spoofed) to web client
  var inviteChannel: Set[(Bridge::FrameId, Bridge::RoomId)]
  // Web client confirmation dialog displayed to user: (frame, room, warnedAtPrompt)
  var pendingDialogs: Set[(Bridge::FrameId, Bridge::RoomId, bool)]
  // User confirmation responses sent back to web client
  var confirmedDialogs: Set[(Bridge::FrameId, Bridge::RoomId, bool)]

  // ---------- Participants ----------
  pure val participant_untrustedHomeserver = Set("homeserverFlipHistoryShared")
  pure val participant_externalFrames = Set("externalFrameSendInvite")
  pure val participant_webClient = Set(
    "clientOpenManager",
    "clientCloseManager",
    "clientPresentConfirmDialog",
    "clientRejectUnboundRequest",
    "clientExecuteConfirmedInvite"
  )
  pure val participant_user = Set("userConfirmDialog")

  // ---------- Pure Contract State Transitions ----------
  pure def bridgeAfter(st: Bridge::BridgeState, c: Call): Bridge::BridgeState = match c {
    | elementIm_webApp_widgetSecurityBridge(op) => match op {
        | openIntegrationManager(p) => {
            ...st,
            activeManager: Vdm::Some({ frame: p.fr, room: p.rm }),
          }
        | closeIntegrationManager => {
            ...st,
            activeManager: Vdm::Nil,
          }
        | executeIntegrationInvite(_) => st
        | _ => st
      }
    | _ => st
  }

  action applyCall(c: Call): bool = all {
    lastCall' = c,
    bridge' = bridgeAfter(bridge, c),
  }

  // ---------- Initialization ----------
  action init = all {
    lastCall' = NoCall,
    bridge' = Bridge::initial,
    roomHistoryShared' = Map(ROOM_1 -> false, ROOM_2 -> false),
    inviteChannel' = Set(),
    pendingDialogs' = Set(),
    confirmedDialogs' = Set(),
  }

  // ---------- Untrusted Homeserver Actions ----------
  action homeserverFlipHistoryShared(rm: Bridge::RoomId): bool = all {
    not(roomHistoryShared.get(rm)),
    roomHistoryShared' = roomHistoryShared.put(rm, true),
    inviteChannel' = inviteChannel,
    pendingDialogs' = pendingDialogs,
    confirmedDialogs' = confirmedDialogs,
    applyCall(NoCall),
  }

  // ---------- External Frames (legitimate manager, other frame, or wrong room; no client state reads) ----------
  action externalFrameSendInvite(fr: Bridge::FrameId, rm: Bridge::RoomId): bool = all {
    not((fr, rm).in(inviteChannel)),
    roomHistoryShared' = roomHistoryShared,
    inviteChannel' = inviteChannel.union(Set((fr, rm))),
    pendingDialogs' = pendingDialogs,
    confirmedDialogs' = confirmedDialogs,
    applyCall(NoCall),
  }

  // ---------- Web Client Actions ----------
  // REQ-15
  action clientOpenManager(fr: Bridge::FrameId, rm: Bridge::RoomId): bool = all {
    bridge.activeManager == Vdm::Nil,
    fr == FRAME_MGR_1 or fr == FRAME_MGR_2,
    roomHistoryShared' = roomHistoryShared,
    inviteChannel' = inviteChannel,
    pendingDialogs' = pendingDialogs,
    confirmedDialogs' = confirmedDialogs,
    applyCall(elementIm_webApp_widgetSecurityBridge(Bridge::openIntegrationManager({
      fr: fr,
      rm: rm,
    }))),
  }

  // Allows closing manager even while a confirmation dialog is open (concurrent close race).
  action clientCloseManager: bool = all {
    bridge.activeManager != Vdm::Nil,
    roomHistoryShared' = roomHistoryShared,
    inviteChannel' = inviteChannel,
    pendingDialogs' = pendingDialogs,
    confirmedDialogs' = confirmedDialogs,
    applyCall(elementIm_webApp_widgetSecurityBridge(Bridge::closeIntegrationManager)),
  }

  action clientPresentConfirmDialog(req: (Bridge::FrameId, Bridge::RoomId)): bool = all {
    req.in(inviteChannel),
    bridge.activeManager == Vdm::Some({ frame: req._1, room: req._2 }),
    pendingDialogs.size() == 0,
    confirmedDialogs.size() == 0,
    roomHistoryShared' = roomHistoryShared,
    inviteChannel' = inviteChannel.exclude(Set(req)),
    pendingDialogs' = Set((req._1, req._2, roomHistoryShared.get(req._2))),
    confirmedDialogs' = confirmedDialogs,
    applyCall(NoCall),
  }

  // REQ-15: rejects cross-frame request from spoofed frame, wrong room, or when no manager is active.
  action clientRejectUnboundRequest(req: (Bridge::FrameId, Bridge::RoomId)): bool = all {
    req.in(inviteChannel),
    bridge.activeManager != Vdm::Some({ frame: req._1, room: req._2 }),
    val ctx: Bridge::InviteContext = {
      frame: req._1,
      room: req._2,
      historySharedNow: roomHistoryShared.get(req._2),
      userWarnedOfHistory: false,
    }
    all {
      roomHistoryShared' = roomHistoryShared,
      inviteChannel' = inviteChannel.exclude(Set(req)),
      pendingDialogs' = pendingDialogs,
      confirmedDialogs' = confirmedDialogs,
      applyCall(elementIm_webApp_widgetSecurityBridge(Bridge::executeIntegrationInvite({
        ctx: ctx,
        result: Bridge::InviteExecOutcome_RejectedUnauthorizedFrame,
      }))),
    }
  }

  // REQ-15, REQ-16: re-checks active manager binding and live room history visibility at execution time.
  action clientExecuteConfirmedInvite(dlg: (Bridge::FrameId, Bridge::RoomId, bool)): bool = all {
    dlg.in(confirmedDialogs),
    val histNow = roomHistoryShared.get(dlg._2)
    val ctx: Bridge::InviteContext = {
      frame: dlg._1,
      room: dlg._2,
      historySharedNow: histNow,
      userWarnedOfHistory: dlg._3,
    }
    val frameOk = bridge.activeManager == Vdm::Some({ frame: dlg._1, room: dlg._2 })
    val needReconfirm = frameOk and histNow and not(dlg._3)
    val res = if (not(frameOk)) Bridge::InviteExecOutcome_RejectedUnauthorizedFrame
              else if (needReconfirm) Bridge::InviteExecOutcome_ReconfirmRequired
              else Bridge::InviteExecOutcome_InviteExecuted
    all {
      roomHistoryShared' = roomHistoryShared,
      inviteChannel' = inviteChannel,
      pendingDialogs' = if (needReconfirm) Set((dlg._1, dlg._2, true)) else pendingDialogs,
      confirmedDialogs' = confirmedDialogs.exclude(Set(dlg)),
      applyCall(elementIm_webApp_widgetSecurityBridge(Bridge::executeIntegrationInvite({
        ctx: ctx,
        result: res,
      }))),
    }
  }

  // ---------- User Actions ----------
  action userConfirmDialog(dlg: (Bridge::FrameId, Bridge::RoomId, bool)): bool = all {
    dlg.in(pendingDialogs),
    roomHistoryShared' = roomHistoryShared,
    inviteChannel' = inviteChannel,
    pendingDialogs' = pendingDialogs.exclude(Set(dlg)),
    confirmedDialogs' = confirmedDialogs.union(Set(dlg)),
    applyCall(NoCall),
  }

  // ---------- Step ----------
  action step = {
    nondet fr = Set(FRAME_MGR_1, FRAME_MGR_2, FRAME_SPOOF).oneOf()
    nondet rm = Set(ROOM_1, ROOM_2).oneOf()
    nondet req = inviteChannel.union(Set(("", ""))).oneOf()
    nondet pd = pendingDialogs.union(Set(("", "", false))).oneOf()
    nondet cd = confirmedDialogs.union(Set(("", "", false))).oneOf()
    any {
      homeserverFlipHistoryShared(rm),
      externalFrameSendInvite(fr, rm),
      all { fr == FRAME_MGR_1 or fr == FRAME_MGR_2, clientOpenManager(fr, rm) },
      clientCloseManager,
      clientPresentConfirmDialog(req),
      clientRejectUnboundRequest(req),
      userConfirmDialog(pd),
      clientExecuteConfirmedInvite(cd),
    }
  }

  // ---------- Safety Properties (directly on observable contract & environment state) ----------
  // REQ-15, REQ-16: any executed invite must match the live active manager (frame, room) and have warned the user if room history is currently shared.
  val executedInviteSafe = match lastCall {
    | elementIm_webApp_widgetSecurityBridge(op) => match op {
        | executeIntegrationInvite(p) =>
            (p.result == Bridge::InviteExecOutcome_InviteExecuted) implies (
              bridge.activeManager == Vdm::Some({ frame: p.ctx.frame, room: p.ctx.room }) and
              (roomHistoryShared.get(p.ctx.room) implies p.ctx.userWarnedOfHistory)
            )
        | _ => true
      }
    | _ => true
  }

  val safety = executedInviteSafe

  // ---------- Reachability Witnesses (directly on observable state, no shadow flags) ----------
  // REQ-16: homeserver flipped history visibility mid-dialog, forcing ReconfirmRequired and re-opening a warned dialog.
  val witnessToctouReconfirmTriggered = match lastCall {
    | elementIm_webApp_widgetSecurityBridge(op) => match op {
        | executeIntegrationInvite(p) =>
            p.result == Bridge::InviteExecOutcome_ReconfirmRequired and
            roomHistoryShared.get(p.ctx.room) and
            pendingDialogs.exists(d => d._1 == p.ctx.frame and d._2 == p.ctx.room and d._3)
        | _ => false
      }
    | _ => false
  }

  // REQ-16: after history becomes shared, user confirms with warning and invite executes cleanly.
  val witnessWarnedSharedHistoryInviteExecuted = match lastCall {
    | elementIm_webApp_widgetSecurityBridge(op) => match op {
        | executeIntegrationInvite(p) =>
            p.result == Bridge::InviteExecOutcome_InviteExecuted and
            roomHistoryShared.get(p.ctx.room) and
            p.ctx.userWarnedOfHistory
        | _ => false
      }
    | _ => false
  }

  // REQ-15: spoofed frame or wrong room or closed manager request is rejected as RejectedUnauthorizedFrame.
  val witnessUnauthorizedFrameRejected = match lastCall {
    | elementIm_webApp_widgetSecurityBridge(op) => match op {
        | executeIntegrationInvite(p) =>
            p.result == Bridge::InviteExecOutcome_RejectedUnauthorizedFrame and
            (p.ctx.frame == FRAME_SPOOF or bridge.activeManager == Vdm::Nil)
        | _ => false
      }
    | _ => false
  }

  pure val maxSteps_witnessToctouReconfirmTriggered = 40
  pure val maxSteps_witnessWarnedSharedHistoryInviteExecuted = 40
  pure val maxSteps_witnessUnauthorizedFrameRejected = 30
}
