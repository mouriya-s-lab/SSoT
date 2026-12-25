import type { Locale } from "../locale";
import { jsDouble as dq, jsSingle as sq } from "./js-literal";
import { uiTerms } from "./ui-terms";

interface CanvasText {
  readonly zoomPrefix: string;
  readonly zoomSuffix: string;
  readonly statusViolation: string;
  readonly statusPartial: string;
  readonly statusFixNeeded: string;
  readonly statusReview: string;
  readonly statusTheory: string;
  readonly statusContract: string;
  readonly statusVerified: string;
  readonly statusPending: string;
  readonly frameUpPrefix: string;
  readonly frameUpFallback: string;
  readonly untrusted: string;
  readonly drillPrefix: string;
  readonly drillSuffix: string;
  readonly drillButton: string;
  readonly drillCue: string;
  readonly homePrefix: string;
  readonly homeButton: string;
  readonly tipHome: string;
  readonly edgeLabelSep: string;
  readonly edgeLower: string;
  readonly stepPrefix: string;
  readonly tipDrill: string;
  readonly tipUp: string;
  readonly patchRemoved: string;
  readonly patchAdded: string;
}

const TEXT: { readonly [L in Locale]: CanvasText } = {
  zh: {
    zoomPrefix: "当前缩放 ",
    zoomSuffix: "%，点击重置为 100%",
    statusViolation: "冲突",
    statusPartial: "部分试过",
    statusFixNeeded: "待修复",
    statusReview: "待检查",
    statusTheory: "共享规则",
    statusContract: "业务规则",
    statusVerified: "通过",
    statusPending: "待推演",
    frameUpPrefix: "返回上一级视图 ",
    frameUpFallback: "上一级",
    untrusted: uiTerms("zh").builtinTags.untrusted.label,
    drillPrefix: "进入 ",
    drillSuffix: " 子视图",
    drillButton: "子视图",
    drillCue: "下层",
    homePrefix: "打开所在视图：",
    homeButton: "所在视图",
    tipHome: "打开所在视图 · ",
    edgeLabelSep: "：",
    edgeLower: uiTerms("zh").common.edgeLower,
    stepPrefix: "步骤 ",
    tipDrill: "进入子视图 · ",
    tipUp: "返回上级 · ",
    patchRemoved: "修改前",
    patchAdded: "修改后",
  },
  en: {
    zoomPrefix: "Zoom ",
    zoomSuffix: "%, click to reset to 100%",
    statusViolation: "Conflict",
    statusPartial: "Partly searched",
    statusFixNeeded: "Fix needed",
    statusReview: "Review",
    statusTheory: "Shared rules",
    statusContract: "Rules",
    statusVerified: "Passed",
    statusPending: "Pending",
    frameUpPrefix: "Back to parent view ",
    frameUpFallback: "Parent",
    untrusted: uiTerms("en").builtinTags.untrusted.label,
    drillPrefix: "Open subview of ",
    drillSuffix: "",
    drillButton: "Subview",
    drillCue: "Inside",
    homePrefix: "Open home view of ",
    homeButton: "Home view",
    tipHome: "Open home view · ",
    edgeLabelSep: ": ",
    edgeLower: uiTerms("en").common.edgeLower,
    stepPrefix: "Step ",
    tipDrill: "Open subview · ",
    tipUp: "Back to parent · ",
    patchRemoved: "Before",
    patchAdded: "After",
  },
};

export function canvasClientJs(locale: Locale): string {
  const t = TEXT[locale];
  return String.raw`
function createCanvasController(ctx) {
  const SVG_NS = "http:/" + "/www.w3.org/2000/svg";
  const canvasEl = document.getElementById("spatial-canvas");
  const stageEl = document.getElementById("stage");
  const layerTiers = document.getElementById("layer-tiers");
  const layerFrames = document.getElementById("layer-frames");
  const layerEdges = document.getElementById("layer-edges");
  const layerNodes = document.getElementById("layer-nodes");
  const layerLabels = document.getElementById("layer-labels");
  const zoomResetBtn = document.getElementById("zoomReset");
  const rescueToast = document.getElementById("rescue-toast");
  const recenterBtn = document.getElementById("recenterBtn");
  const drillTip = document.getElementById("drill-tip");
  const inspectorEl = document.getElementById("inspector");
  const flowPlayerEl = document.getElementById("flow-player");
  const hudTopEl = document.getElementById("hud-top-bar");

  const views = new Map();
  let activeDiagram = null;
  let activeScene = null;
  let sceneSize = { width: 1000, height: 680 };
  const activePointers = new Map();
  let hoverState = null;
  let gesture = null;
  let touchGesture = null;
  let hadPinch = false;
  let suppressClick = false;
  let suppressClickTimer = 0;
  let animRaf = 0;
  let resizeRaf = 0;
  let ensureRaf = 0;
  let lastFlowFocusKey = "";
  let lastFlowGroupKey = "";

  let nodeById = new Map();
  let frameById = new Map();
  let edgeByIndex = new Map();
  let nodeElById = new Map();
  let frameElById = new Map();
  let edgeGroupByIndex = new Map();
  let edgePillByIndex = new Map();
  let baseEdgeTextByIndex = new Map();

  const patchTagHtml = (patch) => patch === "removed"
    ? '<span class="wb-patch-tag is-removed">${dq(t.patchRemoved)}</span>'
    : patch === "added"
      ? '<span class="wb-patch-tag is-added">${dq(t.patchAdded)}</span>'
      : "";
  const markPatch = (el, patch) => {
    if (patch) el.setAttribute("data-patch", patch);
  };

  const icons = () => window.__ssotIcons || {
    drillDown: "",
    stepUp: "",
    check: "",
    alert: "",
    clock: "",
    actorAvatar: "",
    kind: () => "",
  };

  const reducedMotion = () =>
    Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  function esc(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function armSuppressClick(ms) {
    suppressClick = true;
    if (suppressClickTimer) clearTimeout(suppressClickTimer);
    suppressClickTimer = setTimeout(() => {
      suppressClick = false;
      suppressClickTimer = 0;
    }, ms);
  }

  function hexToSoftBg(color) {
    if (typeof color !== "string") return "var(--wb-accent-soft)";
    const m = /^#([0-9a-fA-F]{6})$/.exec(color.trim());
    if (!m) return "var(--wb-accent-soft)";
    const hex = m[1];
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return "rgba(" + r + "," + g + "," + b + ",0.10)";
  }

  function viewOf(diagramId) {
    return views.get(diagramId) || { x: 40, y: 104, scale: 1, manual: false, userMoved: false };
  }

  function stopAnim() {
    if (animRaf) {
      cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
    if (ensureRaf) {
      cancelAnimationFrame(ensureRaf);
      ensureRaf = 0;
    }
  }

  function hostBottomInset() {
    const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--wb-host-bottom"));
    return Number.isFinite(v) ? v : 0;
  }

  function safePadding() {
    const hostBottom = hostBottomInset();
    const landscape = window.innerHeight <= 540;
    const portrait = !landscape && window.innerWidth <= 768;
    const narrow = !landscape && window.innerWidth <= 860;
    const inspOpen = Boolean(inspectorEl && inspectorEl.classList.contains("open"));
    const flowOpen = Boolean(flowPlayerEl && flowPlayerEl.classList.contains("open"));
    const canvasRect = canvasEl ? canvasEl.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const flowRect = flowOpen ? flowPlayerEl.getBoundingClientRect() : null;
    const hasFlowBox = Boolean(flowRect && flowRect.width > 0 && flowRect.height > 0);
    if (landscape) {
      const flowH = hasFlowBox ? Math.round(flowRect.height + 14) : (flowOpen ? 120 : 0);
      const padTop = 98;
      const padBottom = hostBottom + Math.max(18, flowH);
      const padLeft = 16;
      const padRight = inspOpen ? Math.min(350, Math.round(window.innerWidth * 0.46)) + 16 : 64;
      return { padTop, padBottom, padLeft, padRight };
    }
    if (portrait) {
      const hudBottom = hudTopEl ? Math.round(hudTopEl.getBoundingClientRect().bottom - canvasRect.top) : 56;
      const padTop = Math.max(56, hudBottom + 6);
      const baseBottom = hostBottom + 58;
      let padBottom = baseBottom;
      if (inspOpen) {
        const inspRect = inspectorEl.getBoundingClientRect();
        const inspBottomStyle = parseFloat(getComputedStyle(inspectorEl).bottom);
        const inspBottom = Number.isFinite(inspBottomStyle) ? Math.round(inspBottomStyle) : hostBottom;
        const inspH = inspRect.height > 0 ? Math.round(inspRect.height) : Math.round(Math.min(window.innerHeight * 0.6, Math.max(180, window.innerHeight - 150 - inspBottom)));
        padBottom = Math.max(baseBottom, inspH + inspBottom + 8);
      } else if (flowOpen) {
        const flowH = hasFlowBox ? Math.round(flowRect.height) : 210;
        padBottom = Math.max(padBottom, flowH + hostBottom + 16);
      }
      const padLeft = 16;
      const padRight = inspOpen ? 16 : 64;
      return { padTop, padBottom, padLeft, padRight };
    }
    let padTop = 104;
    const baseBottom = hostBottom ? hostBottom + 28 : 64;
    const padBottom = narrow && inspOpen ? Math.min(window.innerHeight * 0.52, 420) + (hostBottom ? hostBottom + 12 : 24) : baseBottom;
    let padLeft = 36;
    if (hasFlowBox) {
      if (!narrow || (window.innerWidth > 640 && flowRect.width < window.innerWidth * 0.55)) {
        padLeft = Math.max(padLeft, Math.round(flowRect.right - canvasRect.left + 16));
      } else {
        padTop = Math.max(padTop, Math.round(flowRect.bottom - canvasRect.top + 12));
      }
    } else if (!narrow && flowOpen) {
      padLeft = 360;
    }
    const padRight = !narrow && inspOpen ? 396 : 36;
    return { padTop, padBottom, padLeft, padRight };
  }

  function checkRescueToast(v) {
    if (!rescueToast || !canvasEl || !activeDiagram) return;
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const left = v.x;
    const top = v.y;
    const right = v.x + sceneSize.width * v.scale;
    const bottom = v.y + sceneSize.height * v.scale;
    const margin = 28;
    const offscreen = right < margin || left > rect.width - margin || bottom < margin || top > rect.height - margin;
    rescueToast.classList.toggle("visible", offscreen);
  }

  function applyTransform() {
    if (!activeDiagram) return;
    const v = viewOf(activeDiagram.id);
    stageEl.style.transform = "translate(" + v.x + "px," + v.y + "px) scale(" + v.scale + ")";
    const invZoom = Math.min(1.65, Math.max(1, 0.75 / Math.max(0.12, v.scale)));
    stageEl.style.setProperty("--inv-zoom", invZoom.toFixed(3));
    const pct = Math.round(v.scale * 100);
    if (zoomResetBtn) {
      zoomResetBtn.textContent = pct + "%";
      zoomResetBtn.setAttribute("aria-label", "${dq(t.zoomPrefix)}" + pct + "${dq(t.zoomSuffix)}");
    }
    checkRescueToast(v);
  }

  function animateTo(target, manual, userMoved) {
    if (!activeDiagram) return;
    const id = activeDiagram.id;
    stopAnim();
    const start = viewOf(id);
    const nextUserMoved = userMoved === undefined ? Boolean(start.userMoved) : Boolean(userMoved);
    if (reducedMotion() || (Math.abs(start.x - target.x) < 1 && Math.abs(start.y - target.y) < 1 && Math.abs(start.scale - target.scale) < 0.004)) {
      views.set(id, { x: target.x, y: target.y, scale: target.scale, manual, userMoved: nextUserMoved });
      applyTransform();
      return;
    }
    const duration = 260;
    const t0 = performance.now();
    const step = (now) => {
      if (!activeDiagram || activeDiagram.id !== id) return;
      const p = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - p, 3);
      views.set(id, {
        x: start.x + (target.x - start.x) * ease,
        y: start.y + (target.y - start.y) * ease,
        scale: start.scale + (target.scale - start.scale) * ease,
        manual,
        userMoved: nextUserMoved,
      });
      applyTransform();
      if (p < 1) {
        animRaf = requestAnimationFrame(step);
      } else {
        animRaf = 0;
      }
    };
    animRaf = requestAnimationFrame(step);
  }

  function fitBox(box, minScale, maxScale, manual, animate, userMoved = false) {
    if (!activeDiagram || !canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || box.width <= 0 || box.height <= 0) return;
    const pad = safePadding();
    const availW = Math.max(120, rect.width - pad.padLeft - pad.padRight);
    const availH = Math.max(64, rect.height - pad.padTop - pad.padBottom);
    const rawScale = Math.min(availW / box.width, availH / box.height);
    const scale = Math.min(maxScale, Math.max(minScale, rawScale));
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const target = {
      x: Math.round(pad.padLeft + availW / 2 - cx * scale),
      y: Math.round(pad.padTop + availH / 2 - cy * scale),
      scale,
    };
    if (animate) {
      animateTo(target, manual, userMoved);
    } else {
      stopAnim();
      views.set(activeDiagram.id, { ...target, manual, userMoved });
      applyTransform();
    }
  }

  function boxRawFitScale(box) {
    if (!canvasEl || !box || box.width <= 0 || box.height <= 0) return 0;
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return 0;
    const pad = safePadding();
    const availW = Math.max(120, rect.width - pad.padLeft - pad.padRight);
    const availH = Math.max(64, rect.height - pad.padTop - pad.padBottom);
    return Math.min(availW / box.width, availH / box.height);
  }

  function isBoxInSafeViewport(box) {
    if (!activeDiagram || !canvasEl || !box) return true;
    const rect = canvasEl.getBoundingClientRect();
    const pad = safePadding();
    const v = viewOf(activeDiagram.id);
    const left = v.x + box.x * v.scale;
    const top = v.y + box.y * v.scale;
    const right = v.x + (box.x + box.width) * v.scale;
    const bottom = v.y + (box.y + box.height) * v.scale;
    return left >= pad.padLeft && right <= rect.width - pad.padRight && top >= pad.padTop && bottom <= rect.height - pad.padBottom;
  }

  function panBoxIntoSafeViewport(box, flowMinScale) {
    if (!activeDiagram || !canvasEl || !box) return;
    const rect = canvasEl.getBoundingClientRect();
    const pad = safePadding();
    const availW = Math.max(120, rect.width - pad.padLeft - pad.padRight);
    const availH = Math.max(64, rect.height - pad.padTop - pad.padBottom);
    const v = viewOf(activeDiagram.id);
    if (box.width * v.scale <= availW && box.height * v.scale <= availH) {
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      animateTo({
        x: Math.round(pad.padLeft + availW / 2 - cx * v.scale),
        y: Math.round(pad.padTop + availH / 2 - cy * v.scale),
        scale: v.scale,
      }, false, false);
    } else {
      fitBox(box, flowMinScale, 1.0, false, true, false);
    }
  }

  function boundingBoxForNodeIds(ids) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const id of ids) {
      const n = nodeById.get(id) || frameById.get(id);
      if (!n) continue;
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    if (minX === Infinity) return null;
    const margin = 48;
    return {
      x: minX - margin,
      y: minY - margin,
      width: Math.max(240, maxX - minX + margin * 2),
      height: Math.max(140, maxY - minY + margin * 2),
    };
  }

  function primaryMobileFocusBox() {
    if (!activeScene) return null;
    const frames = activeScene.frames || [];
    const nodes = activeScene.nodes || [];
    if (frames.length > 0) {
      let bestFrame = frames[0];
      let bestCount = -1;
      for (const f of frames) {
        let count = 0;
        for (const n of nodes) {
          const cx = n.x + n.width / 2;
          const cy = n.y + n.height / 2;
          if (cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height) count++;
        }
        if (count > bestCount || (count === bestCount && f.width * f.height > bestFrame.width * bestFrame.height)) {
          bestCount = count;
          bestFrame = f;
        }
      }
      const m = 32;
      return {
        x: bestFrame.x - m,
        y: bestFrame.y - m,
        width: bestFrame.width + m * 2,
        height: bestFrame.height + m * 2,
      };
    }
    const coreNodes = nodes.filter((n) => !n.external && n.kind !== "person");
    const picked = (coreNodes.length > 0 ? coreNodes : nodes).slice(0, 6);
    return picked.length > 0 ? boundingBoxForNodeIds(picked.map((n) => n.id)) : null;
  }

  function fitScene(focusSelectionIfAny) {
    if (!activeDiagram) return;
    hideTip();
    const selected = ctx.state && ctx.state.selected;
    if (focusSelectionIfAny && selected && activeScene) {
      if (selected.kind === "node") {
        const focusIds = new Set([selected.id]);
        for (const e of activeScene.edges) {
          if (e.source === selected.id || e.target === selected.id) {
            focusIds.add(e.source);
            focusIds.add(e.target);
          }
        }
        const single = nodeById.get(selected.id);
        const egoBox = boundingBoxForNodeIds([...focusIds]);
        if (single && focusIds.size <= 1) {
          fitBox({ x: single.x - 40, y: single.y - 40, width: single.width + 80, height: single.height + 80 }, 0.6, 1.15, true, true, false);
          return;
        }
        if (egoBox) {
          fitBox(egoBox, 0.45, 1.12, true, true, false);
          return;
        }
      } else if (selected.kind === "edge") {
        const edge = edgeByIndex.get(selected.index);
        if (edge) {
          const box = boundingBoxForNodeIds([edge.source, edge.target]);
          if (box) {
            fitBox(box, 0.45, 1.12, true, true, false);
            return;
          }
        }
      }
    }
    if (!focusSelectionIfAny && window.innerWidth <= 768 && activeScene) {
      const fullBox = { x: 0, y: 0, width: sceneSize.width, height: sceneSize.height };
      const rawFull = boxRawFitScale(fullBox);
      if (rawFull > 0 && rawFull < 0.28) {
        const focusBox = primaryMobileFocusBox();
        if (focusBox) {
          fitBox(focusBox, 0.32, 1.04, false, false, false);
          return;
        }
      }
    }
    fitBox({ x: 0, y: 0, width: sceneSize.width, height: sceneSize.height }, 0.14, 1.04, false, Boolean(focusSelectionIfAny), false);
  }

  function zoomAt(factor, cx, cy) {
    if (!activeDiagram) return;
    hideTip();
    stopAnim();
    const v = viewOf(activeDiagram.id);
    const next = Math.min(3, Math.max(0.12, v.scale * factor));
    const ratio = next / v.scale;
    views.set(activeDiagram.id, {
      x: cx - (cx - v.x) * ratio,
      y: cy - (cy - v.y) * ratio,
      scale: next,
      manual: true,
      userMoved: true,
    });
    applyTransform();
  }

  function zoomCenter(factor) {
    if (!canvasEl) return;
    hideTip();
    const r = canvasEl.getBoundingClientRect();
    zoomAt(factor, r.width / 2, r.height / 2);
  }

  function resetZoom() {
    if (!activeDiagram || !canvasEl) return;
    hideTip();
    const r = canvasEl.getBoundingClientRect();
    const v = viewOf(activeDiagram.id);
    zoomAt(1 / v.scale, r.width / 2, r.height / 2);
  }

  function showTip(text, anchorEl) {
    if (!drillTip || !anchorEl) return;
    drillTip.textContent = text;
    drillTip.style.display = "inline-flex";
    const ar = anchorEl.getBoundingClientRect();
    const tr = drillTip.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - tr.width - 8, ar.left + ar.width / 2 - tr.width / 2));
    let top = ar.top - tr.height - 8;
    if (top < 8) top = ar.bottom + 8;
    drillTip.style.left = Math.round(left) + "px";
    drillTip.style.top = Math.round(top) + "px";
  }

  function hideTip() {
    if (drillTip) drillTip.style.display = "none";
  }

  function clearFlash() {
    for (const el of stageEl.querySelectorAll(".is-anchor-flash")) {
      el.classList.remove("is-anchor-flash");
    }
  }

  function focusElementBox(el) {
    if (!el || !activeDiagram) return;
    clearFlash();
    const nodeId = el.dataset.node || el.dataset.frameId;
    if (nodeId && (nodeById.has(nodeId) || frameById.has(nodeId))) {
      const item = nodeById.get(nodeId) || frameById.get(nodeId);
      fitBox({ x: item.x - 48, y: item.y - 48, width: item.width + 96, height: item.height + 96 }, 0.65, 1.15, true, true);
      el.classList.add("is-anchor-flash");
      setTimeout(() => el.classList.remove("is-anchor-flash"), 2200);
      return;
    }
    if (el.dataset.edge !== undefined) {
      const idx = Number(el.dataset.edge);
      const edge = edgeByIndex.get(idx);
      if (edge) {
        const box = boundingBoxForNodeIds([edge.source, edge.target]);
        if (box) fitBox(box, 0.55, 1.12, true, true);
        el.classList.add("is-anchor-flash");
        setTimeout(() => el.classList.remove("is-anchor-flash"), 2200);
        return;
      }
    }
    const prev = stageEl.style.transform;
    stageEl.style.transform = "none";
    const origin = stageEl.getBoundingClientRect();
    const target = el.getBoundingClientRect();
    stageEl.style.transform = prev;
    if (target.width > 0 || target.height > 0) {
      fitBox({
        x: target.left - origin.left - 48,
        y: target.top - origin.top - 48,
        width: Math.max(180, target.width + 96),
        height: Math.max(100, target.height + 96),
      }, 0.65, 1.15, true, true);
      el.classList.add("is-anchor-flash");
      setTimeout(() => el.classList.remove("is-anchor-flash"), 2200);
    }
  }

  function focusNode(nodeId) {
    if (!nodeId || !activeDiagram) return;
    const direct = nodeElById.get(nodeId) || frameElById.get(nodeId);
    if (direct) {
      focusElementBox(direct);
      return;
    }
    const byFqn = [...nodeById.values()].find((n) => n.elementFqn === nodeId);
    if (byFqn && nodeElById.has(byFqn.id)) {
      focusElementBox(nodeElById.get(byFqn.id));
      return;
    }
    const hitId = activeDiagram.hits && activeDiagram.hits.nodes && activeDiagram.hits.nodes[nodeId];
    if (hitId) {
      const el = document.getElementById(hitId);
      if (el && stageEl.contains(el)) focusElementBox(el);
    }
  }

  function focusSelector(selector) {
    if (!selector || !stageEl) return;
    try {
      const el = stageEl.querySelector(selector);
      if (el) focusElementBox(el);
    } catch {}
  }

  function polylinePathD(points) {
    if (!points || points.length === 0) return "";
    return points.map((p, idx) => (idx === 0 ? "M" : "L") + p.x + " " + p.y).join(" ");
  }

  function buildCylinderSvg(w, h) {
    const ry = 10;
    const pad = 1.5;
    const x0 = pad;
    const x1 = w - pad;
    const rx = (x1 - x0) / 2;
    const cx = w / 2;
    const topY = ry + pad;
    const botY = h - ry - pad;
    const bodyD =
      "M " + x0 + " " + topY +
      " L " + x0 + " " + botY +
      " A " + rx + " " + ry + " 0 0 0 " + x1 + " " + botY +
      " L " + x1 + " " + topY +
      " A " + rx + " " + ry + " 0 0 0 " + x0 + " " + topY + " Z";
    return (
      '<svg class="wb-cylinder-bg" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" aria-hidden="true">' +
        '<path d="' + bodyD + '" fill="var(--cyl-fill, var(--wb-store-body))" stroke="var(--cyl-stroke, var(--wb-store-stroke))" stroke-width="var(--cyl-sw)"/>' +
        '<ellipse cx="' + cx + '" cy="' + topY + '" rx="' + rx + '" ry="' + ry + '" fill="var(--cyl-cap, var(--wb-store-top))" stroke="var(--cyl-stroke, var(--wb-store-stroke))" stroke-width="var(--cyl-sw)"/>' +
      "</svg>"
    );
  }

  function statusBadgeHtml(v, kind) {
    if (!v) return "";
    const ic = icons();
    const hasRealViolation = v.poFailed > 0 || v.wiringViolationCount > 0 || (v.status === "violation" && !v.diagnosticErrorCount);
    if (hasRealViolation) {
      return '<span class="wb-node-status is-violation">' + ic.alert + "<span>${dq(t.statusViolation)}</span></span>";
    }
    if ((v.poPartial || 0) > 0) {
      return '<span class="wb-node-status is-warning">' + ic.alert + "<span>${dq(t.statusPartial)}</span></span>";
    }
    if (v.diagnosticErrorCount > 0) {
      return '<span class="wb-node-status is-warning">' + ic.alert + "<span>${dq(t.statusFixNeeded)}</span></span>";
    }
    if (v.status === "warning" || v.diagnosticWarningCount > 0) {
      return '<span class="wb-node-status is-warning">' + ic.alert + "<span>${dq(t.statusReview)}</span></span>";
    }
    if (kind === "theory" && v.status === "verified") {
      return '<span class="wb-node-status is-verified">' + ic.check + "<span>${dq(t.statusTheory)}</span></span>";
    }
    if (kind === "theory") {
      return '<span class="wb-node-status is-theory"><span>${sq(t.statusTheory)}</span></span>';
    }
    if (v.hasOwnContract && v.status === "verified") {
      return '<span class="wb-node-status is-verified">' + ic.check + "<span>${dq(t.statusContract)}</span></span>";
    }
    if (v.hasOwnContract) {
      return '<span class="wb-node-status is-contract"><span>${sq(t.statusContract)}</span></span>';
    }
    if (v.status === "verified" && v.wiringPassCount > 0) {
      return '<span class="wb-node-status is-verified">' + ic.check + "<span>${dq(t.statusVerified)}</span></span>";
    }
    if (v.status === "pending" && v.wiringModules && v.wiringModules.length > 0) {
      return '<span class="wb-node-status is-pending">' + ic.clock + "<span>${dq(t.statusPending)}</span></span>";
    }
    return "";
  }

  function createArrowMarker(id, fill) {
    const marker = document.createElementNS(SVG_NS, "marker");
    marker.setAttribute("id", id);
    marker.setAttribute("viewBox", "0 0 10 10");
    marker.setAttribute("refX", "8.5");
    marker.setAttribute("refY", "5");
    marker.setAttribute("markerWidth", "8");
    marker.setAttribute("markerHeight", "8");
    marker.setAttribute("orient", "auto-start-reverse");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M 1.5 1.8 L 8.8 5 L 1.5 8.2 z");
    path.setAttribute("fill", fill);
    path.style.fill = fill;
    marker.appendChild(path);
    return marker;
  }

  function mountScene(diagram) {
    stopAnim();
    hideTip();
    activeDiagram = diagram;
    activeScene = diagram && diagram.scene ? diagram.scene : null;
    activePointers.clear();
    gesture = null;
    touchGesture = null;
    hadPinch = false;
    suppressClick = false;
    if (suppressClickTimer) {
      clearTimeout(suppressClickTimer);
      suppressClickTimer = 0;
    }
    canvasEl.classList.remove("panning");
    hoverState = null;
    lastFlowFocusKey = "";
    lastFlowGroupKey = "";

    nodeById = new Map();
    frameById = new Map();
    edgeByIndex = new Map();
    nodeElById = new Map();
    frameElById = new Map();
    edgeGroupByIndex = new Map();
    edgePillByIndex = new Map();
    baseEdgeTextByIndex = new Map();

    layerTiers.innerHTML = "";
    layerFrames.innerHTML = "";
    layerEdges.innerHTML = "";
    layerNodes.innerHTML = "";
    layerLabels.innerHTML = "";
    stageEl.classList.remove("dense-quiet");

    if (!activeScene) {
      return;
    }

    const ic = icons();
    sceneSize = { width: activeScene.width || 960, height: activeScene.height || 640 };
    stageEl.style.width = sceneSize.width + "px";
    stageEl.style.height = sceneSize.height + "px";

    for (const band of activeScene.tierBands || []) {
      const div = document.createElement("div");
      div.className = "wb-tier";
      div.dataset.tier = band.tier;
      div.style.left = band.x + "px";
      div.style.top = band.y + "px";
      div.style.width = band.width + "px";
      div.style.height = band.height + "px";
      div.innerHTML = '<div class="wb-tier-label">' + esc(band.label) + "</div>";
      layerTiers.appendChild(div);
    }

    for (const frame of activeScene.frames || []) {
      frameById.set(frame.id, frame);
      const div = document.createElement("div");
      div.className = "wb-frame" + (frame.untrusted ? " is-untrusted" : "");
      markPatch(div, frame.patch);
      if (frame.hitId) div.id = frame.hitId;
      div.dataset.frameId = frame.id;
      div.dataset.node = frame.id;
      if (frame.external) div.dataset.external = "";
      if (frame.elementFqn) div.dataset.element = frame.elementFqn;
      div.style.left = frame.x + "px";
      div.style.top = frame.y + "px";
      div.style.width = frame.width + "px";
      div.style.height = frame.height + "px";

      if (
        frame.tintIndex !== null &&
        frame.tintIndex !== undefined &&
        !frame.untrusted &&
        frame.patch !== "removed" &&
        frame.patch !== "added"
      ) {
        div.dataset.tint = String(frame.tintIndex % 4);
      }
      const upId = frame.stepUpViewId && ctx.byId && ctx.byId.has(frame.stepUpViewId) ? frame.stepUpViewId : null;
      const upTarget = upId ? ctx.byId.get(upId) : null;
      const upBtnHtml = upId
        ? '<button type="button" class="wb-frame-up" data-step-up="' + esc(upId) + '" aria-label="${sq(t.frameUpPrefix)}' + esc(upTarget ? upTarget.title : upId) + '">' + ic.stepUp + "<span>" + esc(upTarget ? upTarget.title : "${dq(t.frameUpFallback)}") + "</span></button>"
        : "";
      const metaText = frame.technology ? frame.kindLabel + " · " + frame.technology : frame.kindLabel;
      const untrustedHtml = frame.untrusted
        ? '<span class="wb-untrusted-pill">' + ic.alert + "<span>${dq(t.untrusted)}</span></span>"
        : "";
      const extraTagsHtml = (frame.tags || [])
        .filter((tag) => tag !== "untrusted")
        .map((tag) => '<span class="wb-frame-tag">#' + esc(tag) + "</span>")
        .join("");
      const frameDescHtml = frame.kind === "deploymentNode" && frame.description
        ? '<div class="wb-frame-desc">' + esc(frame.description) + "</div>"
        : "";

      const headTop = frame.patch && frame.headerRect ? ' style="top:' + (frame.headerRect.y - frame.y - 2) + 'px"' : "";
      div.innerHTML =
        '<div class="wb-frame-head"' + headTop + '>' +
          upBtnHtml +
          '<button type="button" class="wb-frame-title-btn" data-frame-select="' + esc(frame.id) + '">' + esc(frame.title) + "</button>" +
          (metaText ? '<span class="wb-frame-meta">' + esc(metaText) + "</span>" : "") +
          untrustedHtml +
          extraTagsHtml +
          patchTagHtml(frame.patch) +
          frameDescHtml +
        "</div>";
      layerFrames.appendChild(div);
      frameElById.set(frame.id, div);
    }

    for (const group of activeScene.groups || []) {
      const div = document.createElement("div");
      div.className = "wb-group";
      markPatch(div, group.patch);
      div.dataset.group = group.id;
      div.style.left = group.x + "px";
      div.style.top = group.y + "px";
      div.style.width = group.width + "px";
      div.style.height = group.height + "px";
      div.innerHTML = '<span class="wb-group-label">' + esc(group.name) + "</span>";
      layerFrames.appendChild(div);
    }

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "wb-edges");
    svg.setAttribute("width", String(sceneSize.width));
    svg.setAttribute("height", String(sceneSize.height));
    svg.setAttribute("viewBox", "0 0 " + sceneSize.width + " " + sceneSize.height);
    const defs = document.createElementNS(SVG_NS, "defs");
    defs.appendChild(createArrowMarker("wb-arr-default", "var(--wb-edge-default)"));
    defs.appendChild(createArrowMarker("wb-arr-out", "var(--wb-accent)"));
    defs.appendChild(createArrowMarker("wb-arr-in", "var(--wb-incoming)"));
    defs.appendChild(createArrowMarker("wb-arr-danger", "var(--wb-danger)"));
    defs.appendChild(createArrowMarker("wb-arr-caller", "var(--wb-contract)"));
    defs.appendChild(createArrowMarker("wb-arr-removed", "var(--wb-before)"));
    defs.appendChild(createArrowMarker("wb-arr-added", "var(--wb-after)"));
    svg.appendChild(defs);

    for (const edge of activeScene.edges || []) {
      edgeByIndex.set(edge.index, edge);
      const d = edge.pathD || polylinePathD(edge.points);
      const g = document.createElementNS(SVG_NS, "g");
      g.setAttribute("class", "wb-edge" + (edge.dashed ? " is-dashed" : ""));
      g.setAttribute("data-edge", String(edge.index));
      g.setAttribute("data-source", edge.source);
      g.setAttribute("data-target", edge.target);
      markPatch(g, edge.patch);

      const hit = document.createElementNS(SVG_NS, "path");
      hit.setAttribute("class", "wb-edge-hit");
      hit.setAttribute("d", d);
      hit.setAttribute("data-edge", String(edge.index));

      const vis = document.createElementNS(SVG_NS, "path");
      vis.setAttribute("class", "wb-edge-vis");
      vis.setAttribute("d", d);
      vis.setAttribute("marker-end", edge.patch === "removed" ? "url(#wb-arr-removed)" : edge.patch === "added" ? "url(#wb-arr-added)" : "url(#wb-arr-default)");

      g.appendChild(hit);
      g.appendChild(vis);
      svg.appendChild(g);
      edgeGroupByIndex.set(edge.index, g);
    }
    layerEdges.appendChild(svg);

    for (const node of activeScene.nodes || []) {
      nodeById.set(node.id, node);
      const homeId = homeViewFor(node);
      const card = document.createElement("div");
      card.className = "wb-node";
      markPatch(card, node.patch);
      if (node.hitId) card.id = node.hitId;
      card.dataset.node = node.id;
      card.dataset.kind = node.kind;
      if (node.external) card.dataset.external = "";
      if (node.elementFqn) card.dataset.element = node.elementFqn;
      if (node.drillViewId) card.dataset.drillView = node.drillViewId;
      if (node.primaryOpenId) card.dataset.primaryOpen = node.primaryOpenId;
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.setAttribute("aria-label", node.title + " · " + node.kindLabel);
      card.style.left = node.x + "px";
      card.style.top = node.y + "px";
      card.style.width = node.width + "px";
      card.style.height = node.height + "px";

      const hasDrill = Boolean(node.drillViewId && ctx.byId && ctx.byId.has(node.drillViewId));
      const badgeHtml = statusBadgeHtml(node.verification, node.kind);
      const topRowHtml = (hasDrill || homeId || badgeHtml)
        ? '<div class="wb-node-top">' +
            (hasDrill
              ? '<button type="button" class="wb-node-drill" data-drill-view="' + esc(node.drillViewId) + '" aria-label="${sq(t.drillPrefix)}' + esc(node.title) + '${sq(t.drillSuffix)}">' + ic.drillDown + '<span>${sq(t.drillButton)}</span></button><span class="wb-node-drill-cue" aria-hidden="true">' + ic.drillDown + "<span>${dq(t.drillCue)}</span></span>"
              : homeId
                ? '<button type="button" class="wb-node-drill" data-drill-view="' + esc(homeId) + '" data-drill-node="' + esc(node.elementFqn) + '" aria-label="${sq(t.homePrefix)}' + esc(node.title) + '">' + ic.stepUp + '<span>${sq(t.homeButton)}</span></button><span class="wb-node-drill-cue" aria-hidden="true">' + ic.stepUp + "<span>${dq(t.homeButton)}</span></span>"
                : "<span></span>") +
            badgeHtml +
          "</div>"
        : "";

      const iconHtml = node.iconSvg ? node.iconSvg : ic.kind(node.kind);
      const kindMeta = node.technology ? node.kindLabel + " · " + node.technology : node.kindLabel;
      const actorCapHtml = node.kind === "person"
        ? '<div class="wb-actor-cap" aria-hidden="true">' + ic.actorAvatar + "</div>"
        : "";
      const cylHtml = node.kind === "store" ? buildCylinderSvg(node.width, node.height) : "";

      card.innerHTML =
        patchTagHtml(node.patch) +
        actorCapHtml +
        cylHtml +
        '<div class="wb-node-inner">' +
          topRowHtml +
          '<div class="wb-node-head">' +
            (node.kind === "person" ? "" : '<span class="wb-node-icon" aria-hidden="true">' + iconHtml + "</span>") +
            '<span class="wb-node-title">' + esc(node.title) + "</span>" +
          "</div>" +
          (node.description ? '<div class="wb-node-desc">' + esc(node.description) + "</div>" : "") +
          '<div class="wb-node-kind">' + esc(kindMeta) + "</div>" +
        "</div>";

      layerNodes.appendChild(card);
      nodeElById.set(node.id, card);
    }

    for (const edge of activeScene.edges || []) {
      const pin = edge.labelPin;
      const srcTitle = (nodeById.get(edge.source) || frameById.get(edge.source))?.title || edge.source;
      const tgtTitle = (nodeById.get(edge.target) || frameById.get(edge.target))?.title || edge.target;
      const baseText = edge.label || "";
      baseEdgeTextByIndex.set(edge.index, baseText);

      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "wb-edge-pill" + (baseText ? "" : " is-empty");
      markPatch(pill, edge.patch);
      if (edge.hitId) pill.id = edge.hitId;
      pill.dataset.edge = String(edge.index);
      pill.title = baseText ? (baseText + " (" + srcTitle + " → " + tgtTitle + ")") : (srcTitle + " → " + tgtTitle);
      pill.setAttribute("aria-label", srcTitle + " → " + tgtTitle + (baseText ? "${dq(t.edgeLabelSep)}" + baseText : ""));
      pill.style.left = pin.x + "px";
      pill.style.top = pin.y + "px";
      pill.style.transform = "translate(" + -100 * pin.shareX + "%," + -100 * pin.shareY + "%)";
      if (edge.labelRect) pill.style.maxWidth = edge.labelRect.width + "px";
      pill.innerHTML =
        '<span class="wb-edge-pill-num"></span>' +
        '<span class="wb-edge-pill-text">' + esc(baseText || (srcTitle + " → " + tgtTitle)) + "</span>" +
        (edge.isLowerRefinement ? '<span class="wb-edge-lower">${sq(t.edgeLower)}</span>' : "");
      layerLabels.appendChild(pill);
      edgePillByIndex.set(edge.index, pill);
    }

    if (views.has(diagram.id)) {
      applyTransform();
    } else {
      fitScene(false);
    }
    syncHighlights();
  }

  function homeViewFor(node) {
    if (node.drillViewId || !node.elementFqn || !node.primaryOpenId || !ctx.byId) return null;
    const dest = ctx.byId.get(node.primaryOpenId);
    return dest && dest.kind === "view" ? dest.id : null;
  }

  function openNode(node) {
    const isHome = homeViewFor(node) !== null;
    const dest = [node.drillViewId, node.primaryOpenId].find((id) => id && ctx.byId && ctx.byId.has(id));
    if (!dest) return false;
    ctx.go(dest, isHome ? node.elementFqn : null, "push", isHome);
    return true;
  }

  function resolveVisibleNodeIds(fqn, contractName) {
    const wb = ctx.wb;
    let targetFqn = fqn || null;
    if (!targetFqn && contractName && wb && wb.contracts && wb.contracts[contractName]) {
      targetFqn = wb.contracts[contractName].elementFqn || null;
    }
    if (!targetFqn) return [];
    const directMatches = [];
    for (const node of nodeById.values()) {
      if (node.elementFqn === targetFqn || node.id === targetFqn) {
        directMatches.push(node.id);
      }
    }
    if (directMatches.length > 0) return directMatches;

    if (wb && wb.elements) {
      let cur = wb.elements[targetFqn] ? wb.elements[targetFqn].parent : null;
      const seen = new Set([targetFqn]);
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        const matches = [];
        for (const node of nodeById.values()) {
          if (node.elementFqn === cur || node.id === cur) {
            matches.push(node.id);
          }
        }
        if (matches.length > 0) return matches;
        cur = wb.elements[cur] ? wb.elements[cur].parent : null;
      }
    }
    return [];
  }

  function findMatchingEdges(fromIds, toIds) {
    if (!activeScene || fromIds.length === 0 || toIds.length === 0) return [];
    const fromSet = new Set(fromIds);
    const toSet = new Set(toIds);
    const exact = [];
    const reverse = [];
    for (const e of activeScene.edges) {
      if (e.source === e.target) continue;
      if (fromSet.has(e.source) && toSet.has(e.target)) exact.push(e.index);
      else if (toSet.has(e.source) && fromSet.has(e.target)) reverse.push(e.index);
    }
    return exact.length > 0 ? exact : reverse;
  }

  function collectFlowSteps(wiring, traceKey) {
    if (!wiring) return { steps: [], isViolationTrace: false };
    const trace = traceKey && wiring.traces && wiring.traces[traceKey] ? wiring.traces[traceKey] : null;
    if (trace && Array.isArray(trace.rows)) {
      const steps = trace.rows
        .filter((r) => r.kind !== "initial" && r.kind !== "folded")
        .map((r, idx) => {
          const fromIds = resolveVisibleNodeIds(r.actorElementFqn, null);
          const toIds = [];
          if (r.call) {
            for (const id of resolveVisibleNodeIds(r.call.elementFqn, r.call.contract)) toIds.push(id);
          }
          for (const m of r.sentMessages || []) {
            for (const id of resolveVisibleNodeIds(m.toElementFqn, null)) toIds.push(id);
          }
          for (const m of r.recvMessages || []) {
            for (const id of resolveVisibleNodeIds(m.fromElementFqn, null)) fromIds.push(id);
          }
          for (const rs of r.restarts || []) {
            for (const id of resolveVisibleNodeIds(rs.elementFqn, null)) fromIds.push(id);
          }
          const isCrash = r.kind === "restart" || (r.restarts && r.restarts.length > 0) || Boolean(r.isFinal && trace.kind === "violation");
          return {
            num: r.displaySeq != null ? String(r.displaySeq) : String(idx + 1),
            title: r.actionTitle || (r.call ? r.call.operationTitle : "") || "${dq(t.stepPrefix)}" + (idx + 1),
            fromIds: [...new Set(fromIds)],
            toIds: [...new Set(toIds)],
            isCrash,
          };
        });
      return { steps, isViolationTrace: trace.kind === "violation" };
    }

    const staticSteps = [];
    for (const track of wiring.tracks || []) {
      for (const s of track.steps || []) staticSteps.push(s);
    }
    for (const s of wiring.crashSteps || []) staticSteps.push(s);
    return {
      isViolationTrace: false,
      steps: staticSteps.map((s, idx) => {
        const fromIds = resolveVisibleNodeIds(s.actorElementFqn, null);
        const toIds = [];
        for (const c of s.calls || []) {
          for (const id of resolveVisibleNodeIds(c.elementFqn, c.contract)) toIds.push(id);
        }
        return {
          num: String(idx + 1),
          title: s.title || "${dq(t.stepPrefix)}" + (idx + 1),
          fromIds: [...new Set(fromIds)],
          toIds: [...new Set(toIds)],
          isCrash: Boolean(s.isCrash),
        };
      }),
    };
  }

  function setEdgeMarker(g, markerId) {
    const vis = g.querySelector(".wb-edge-vis");
    if (vis) vis.setAttribute("marker-end", "url(#" + markerId + ")");
  }

  function resetAllVisualClasses() {
    stageEl.classList.remove("dense-quiet");
    for (const el of nodeElById.values()) {
      el.classList.remove(
        "is-selected",
        "is-ghost",
        "is-flow-active",
        "is-flow-target",
        "is-flow-crash",
        "is-flow-ghost",
        "is-lens-dim",
        "lens-verified",
        "lens-violation",
        "lens-warning",
        "lens-pending",
        "lens-tag-hit"
      );
      el.style.removeProperty("--lens-color");
      el.style.removeProperty("--lens-bg");
      const badge = el.querySelector(".wb-node-step-badge");
      if (badge) badge.remove();
    }
    for (const el of frameElById.values()) {
      el.classList.remove("is-selected");
    }
    for (const [idx, g] of edgeGroupByIndex.entries()) {
      g.classList.remove(
        "is-out",
        "is-in",
        "is-selected",
        "is-hover",
        "is-ghost",
        "is-flow-active",
        "is-flow-crash",
        "is-flow-step",
        "is-flow-caller",
        "is-flow-ghost",
        "is-lens-dim"
      );
      const patched = g.getAttribute("data-patch");
      setEdgeMarker(g, patched === "removed" ? "wb-arr-removed" : patched === "added" ? "wb-arr-added" : "wb-arr-default");
      const pill = edgePillByIndex.get(idx);
      if (pill) {
        pill.classList.remove(
          "is-out",
          "is-in",
          "is-selected",
          "is-hover",
          "is-ghost",
          "is-quiet",
          "is-flow-active",
          "is-flow-crash",
          "is-flow-num",
          "is-flow-ghost",
          "is-lens-dim"
        );
        const textEl = pill.querySelector(".wb-edge-pill-text");
        const numEl = pill.querySelector(".wb-edge-pill-num");
        const base = baseEdgeTextByIndex.get(idx) || "";
        if (textEl) {
          const edge = edgeByIndex.get(idx);
          const srcTitle = edge ? ((nodeById.get(edge.source) || frameById.get(edge.source))?.title || edge.source) : "";
          const tgtTitle = edge ? ((nodeById.get(edge.target) || frameById.get(edge.target))?.title || edge.target) : "";
          textEl.textContent = base || (srcTitle + " → " + tgtTitle);
        }
        if (numEl) numEl.textContent = "";
      }
    }
  }

  function applyLenses(lens) {
    if (!activeScene || !lens) return;
    const hasVerify = Boolean(lens.verification);
    const filterEntry = lens.filterId
      ? (activeScene.legend || []).find((x) => x.id === lens.filterId) || null
      : null;
    const hitSet = filterEntry ? new Set(filterEntry.nodeIds || []) : null;
    const softBg = filterEntry ? hexToSoftBg(filterEntry.color) : null;

    const matchedIds = new Set();
    for (const node of activeScene.nodes) {
      const el = nodeElById.get(node.id);
      if (!el) continue;
      const st = node.verification ? node.verification.status : "none";
      const verifyMatch = st !== "none";
      if (hasVerify) {
        if (st === "verified") el.classList.add("lens-verified");
        else if (st === "violation") el.classList.add("lens-violation");
        else if (st === "warning") el.classList.add("lens-warning");
        else if (st === "pending") el.classList.add("lens-pending");
      }
      const filterMatch = hitSet ? hitSet.has(node.id) : true;
      if (hitSet && filterMatch) {
        el.classList.add("lens-tag-hit");
        el.style.setProperty("--lens-color", filterEntry.color);
        el.style.setProperty("--lens-bg", softBg);
      }
      let isMatch = true;
      if (hitSet && hasVerify) {
        isMatch = filterMatch && verifyMatch;
      } else if (hitSet) {
        isMatch = filterMatch;
      } else if (hasVerify) {
        isMatch = verifyMatch;
      }
      if (isMatch) matchedIds.add(node.id);
    }

    if (lens.focusOnly && (hasVerify || hitSet)) {
      const effectiveMatched = matchedIds.size > 0 ? matchedIds : (hitSet || new Set());
      for (const node of activeScene.nodes) {
        if (!effectiveMatched.has(node.id)) {
          const el = nodeElById.get(node.id);
          if (el) el.classList.add("is-lens-dim");
        }
      }
      for (const e of activeScene.edges) {
        if (!effectiveMatched.has(e.source) && !effectiveMatched.has(e.target)) {
          const g = edgeGroupByIndex.get(e.index);
          const pill = edgePillByIndex.get(e.index);
          if (g) g.classList.add("is-lens-dim");
          if (pill) pill.classList.add("is-lens-dim");
        }
      }
    }
  }

  function syncHighlights() {
    if (!activeScene) return;
    resetAllVisualClasses();

    const state = ctx.state || {};
    const lens = state.lens || { verification: false, filterId: null, focusOnly: false, edgeLabels: "auto" };
    const edgeMode = lens.edgeLabels || "auto";
    const quietAtRest = edgeMode === "hover" || (edgeMode === "auto" && Boolean(activeScene.denseEdges));

    applyLenses(lens);

    const flow = state.flow;
    if (flow && flow.wiringModule && ctx.wb && ctx.wb.wirings && ctx.wb.wirings[flow.wiringModule]) {
      const wiring = ctx.wb.wirings[flow.wiringModule];
      const { steps } = collectFlowSteps(wiring, flow.traceKey);
      if (steps.length > 0) {
        const idx = Math.max(0, Math.min(steps.length - 1, flow.stepIndex || 0));
        const activeStep = steps[idx];
        const participantNodes = new Set();
        const edgeStepNums = new Map();

        for (const fqn of wiring.participatingFqns || []) {
          for (const id of resolveVisibleNodeIds(fqn, null)) participantNodes.add(id);
        }

        for (let i = 0; i < steps.length; i++) {
          const st = steps[i];
          for (const id of st.fromIds) participantNodes.add(id);
          for (const id of st.toIds) participantNodes.add(id);
          const matched = findMatchingEdges(st.fromIds, st.toIds);
          for (const edgeIdx of matched) {
            const list = edgeStepNums.get(edgeIdx) || [];
            if (!list.includes(st.num)) list.push(st.num);
            edgeStepNums.set(edgeIdx, list);
          }
        }

        const activeFromSet = new Set(activeStep.fromIds);
        const activeToSet = new Set(activeStep.toIds);
        const activeEdgeSet = new Set(findMatchingEdges(activeStep.fromIds, activeStep.toIds));
        const onlyTargets = activeFromSet.size === 0 && activeToSet.size > 0;
        const emptyEndpoints = activeFromSet.size === 0 && activeToSet.size === 0;
        const callerEdgeSet = new Set();
        if (onlyTargets) {
          for (const edge of activeScene.edges) {
            if (activeToSet.has(edge.target) && edge.source !== edge.target) {
              callerEdgeSet.add(edge.index);
            }
          }
        }

        for (const node of activeScene.nodes) {
          const el = nodeElById.get(node.id);
          if (!el) continue;
          if (emptyEndpoints) {
            if (participantNodes.has(node.id)) {
              el.classList.add(activeStep.isCrash ? "is-flow-crash" : "is-flow-active");
            } else {
              el.classList.add("is-flow-ghost");
            }
          } else if (activeFromSet.has(node.id)) {
            el.classList.add(activeStep.isCrash ? "is-flow-crash" : "is-flow-active");
          } else if (activeToSet.has(node.id)) {
            el.classList.add(activeStep.isCrash ? "is-flow-crash" : "is-flow-target");
            if (onlyTargets) {
              const badge = document.createElement("span");
              badge.className = "wb-node-step-badge";
              badge.textContent = "#" + activeStep.num;
              el.appendChild(badge);
            }
          } else if (!participantNodes.has(node.id)) {
            el.classList.add("is-flow-ghost");
          }
        }

        for (const edge of activeScene.edges) {
          const g = edgeGroupByIndex.get(edge.index);
          const pill = edgePillByIndex.get(edge.index);
          if (!g || !pill) continue;
          if (activeEdgeSet.has(edge.index)) {
            g.classList.add(activeStep.isCrash ? "is-flow-crash" : "is-flow-active");
            setEdgeMarker(g, activeStep.isCrash ? "wb-arr-danger" : "wb-arr-out");
            pill.classList.add(activeStep.isCrash ? "is-flow-crash" : "is-flow-active");
            const textEl = pill.querySelector(".wb-edge-pill-text");
            if (textEl) textEl.textContent = activeStep.num + ". " + activeStep.title;
          } else if (callerEdgeSet.has(edge.index)) {
            g.classList.add("is-flow-caller");
            setEdgeMarker(g, "wb-arr-caller");
            pill.classList.add("is-flow-ghost");
            if (quietAtRest) pill.classList.add("is-quiet");
          } else if (edgeStepNums.has(edge.index)) {
            g.classList.add("is-flow-step");
            pill.classList.add("is-flow-num");
            const numEl = pill.querySelector(".wb-edge-pill-num");
            if (numEl) numEl.textContent = edgeStepNums.get(edge.index).join(", ") + ".";
          } else {
            g.classList.add("is-flow-ghost");
            pill.classList.add("is-flow-ghost");
            if (quietAtRest) pill.classList.add("is-quiet");
          }
        }

        if (state.selected) {
          if (state.selected.kind === "node") {
            const sn = nodeElById.get(state.selected.id);
            const sf = frameElById.get(state.selected.id);
            if (sn) sn.classList.add("is-selected");
            if (sf) sf.classList.add("is-selected");
          } else if (state.selected.kind === "edge") {
            const sg = edgeGroupByIndex.get(state.selected.index);
            const sp = edgePillByIndex.get(state.selected.index);
            if (sg) {
              sg.classList.remove("is-flow-ghost");
              sg.classList.add("is-selected");
            }
            if (sp) {
              sp.classList.remove("is-flow-ghost", "is-quiet");
              sp.classList.add("is-selected");
            }
          }
        }

        if (hoverState && hoverState.kind === "edge") {
          const hg = edgeGroupByIndex.get(hoverState.index);
          const hp = edgePillByIndex.get(hoverState.index);
          if (hg) {
            hg.classList.remove("is-flow-ghost");
            hg.classList.add("is-hover");
          }
          if (hp) {
            hp.classList.remove("is-flow-ghost", "is-quiet");
            hp.classList.add("is-hover");
          }
        }

        const flowGroupKey = activeDiagram.id + "|" + flow.wiringModule + "|" + (flow.traceKey || "");
        const flowFocusKey = flowGroupKey + "|" + idx;
        const flowMinScale = window.innerWidth <= 860 ? 0.28 : 0.45;
        const flowReadableThreshold = window.innerWidth <= 860 ? 0.35 : 0.65;
        const stepIds = [...new Set([...activeStep.fromIds, ...activeStep.toIds])];
        const fallbackIds = [...participantNodes];
        const v = viewOf(activeDiagram.id);
        if (flowGroupKey !== lastFlowGroupKey) {
          lastFlowGroupKey = flowGroupKey;
          lastFlowFocusKey = flowFocusKey;
          const allBox = boundingBoxForNodeIds(fallbackIds);
          if (allBox && boxRawFitScale(allBox) >= flowReadableThreshold) {
            fitBox(allBox, flowMinScale, 1.0, false, true, false);
          } else {
            const stepBox = boundingBoxForNodeIds(stepIds.length > 0 ? stepIds : fallbackIds);
            if (stepBox) fitBox(stepBox, flowMinScale, 1.0, false, true, false);
          }
        } else if (flowFocusKey !== lastFlowFocusKey) {
          lastFlowFocusKey = flowFocusKey;
          if (!v.userMoved) {
            const stepBox = boundingBoxForNodeIds(stepIds.length > 0 ? stepIds : fallbackIds);
            if (stepBox && !isBoxInSafeViewport(stepBox)) {
              panBoxIntoSafeViewport(stepBox, flowMinScale);
            }
          }
        }
        return;
      }
    }
    lastFlowFocusKey = "";
    lastFlowGroupKey = "";

    const selected = state.selected;
    if (selected && selected.kind === "node") {
      const selId = selected.id;
      const selNodeEl = nodeElById.get(selId);
      const selFrameEl = frameElById.get(selId);
      if (selNodeEl) selNodeEl.classList.add("is-selected");
      if (selFrameEl) selFrameEl.classList.add("is-selected");

      const relatedNodes = new Set([selId]);
      const outEdges = new Set();
      const inEdges = new Set();
      for (const e of activeScene.edges) {
        if (e.source === selId) {
          outEdges.add(e.index);
          relatedNodes.add(e.target);
        } else if (e.target === selId) {
          inEdges.add(e.index);
          relatedNodes.add(e.source);
        }
      }

      if (selNodeEl) {
        for (const node of activeScene.nodes) {
          if (!relatedNodes.has(node.id)) {
            const el = nodeElById.get(node.id);
            if (el) el.classList.add("is-ghost");
          }
        }
        for (const e of activeScene.edges) {
          const g = edgeGroupByIndex.get(e.index);
          const pill = edgePillByIndex.get(e.index);
          if (!g || !pill) continue;
          if (outEdges.has(e.index)) {
            g.classList.add("is-out");
            pill.classList.add("is-out");
            setEdgeMarker(g, "wb-arr-out");
          } else if (inEdges.has(e.index)) {
            g.classList.add("is-in");
            pill.classList.add("is-in");
            setEdgeMarker(g, "wb-arr-in");
          } else {
            g.classList.add("is-ghost");
            pill.classList.add("is-ghost");
            if (quietAtRest) pill.classList.add("is-quiet");
          }
        }
      } else if (quietAtRest) {
        stageEl.classList.add("dense-quiet");
        for (const e of activeScene.edges) {
          const pill = edgePillByIndex.get(e.index);
          if (pill) pill.classList.add("is-quiet");
        }
      }
      if (hoverState && hoverState.kind === "edge") {
        const hg = edgeGroupByIndex.get(hoverState.index);
        const hp = edgePillByIndex.get(hoverState.index);
        if (hg) {
          hg.classList.remove("is-ghost");
          hg.classList.add("is-hover");
          setEdgeMarker(hg, "wb-arr-out");
        }
        if (hp) {
          hp.classList.remove("is-ghost", "is-quiet");
          hp.classList.add("is-hover");
        }
      }
      return;
    }

    if (selected && selected.kind === "edge") {
      const edge = edgeByIndex.get(selected.index);
      if (edge) {
        const endpoints = new Set([edge.source, edge.target]);
        for (const node of activeScene.nodes) {
          if (!endpoints.has(node.id)) {
            const el = nodeElById.get(node.id);
            if (el) el.classList.add("is-ghost");
          }
        }
        for (const e of activeScene.edges) {
          const g = edgeGroupByIndex.get(e.index);
          const pill = edgePillByIndex.get(e.index);
          if (!g || !pill) continue;
          if (e.index === edge.index) {
            g.classList.add("is-selected");
            pill.classList.add("is-selected");
            setEdgeMarker(g, "wb-arr-out");
          } else {
            g.classList.add("is-ghost");
            pill.classList.add("is-ghost");
            if (quietAtRest) pill.classList.add("is-quiet");
          }
        }
        if (hoverState && hoverState.kind === "edge") {
          const hg = edgeGroupByIndex.get(hoverState.index);
          const hp = edgePillByIndex.get(hoverState.index);
          if (hg) {
            hg.classList.remove("is-ghost");
            hg.classList.add("is-hover");
            setEdgeMarker(hg, "wb-arr-out");
          }
          if (hp) {
            hp.classList.remove("is-ghost", "is-quiet");
            hp.classList.add("is-hover");
          }
        }
        return;
      }
    }

    if (quietAtRest) {
      stageEl.classList.add("dense-quiet");
    }

    const hoveredEdge = hoverState && hoverState.kind === "edge" ? hoverState.index : null;
    const hoveredNode = hoverState && hoverState.kind === "node" ? hoverState.id : null;

    for (const e of activeScene.edges) {
      const g = edgeGroupByIndex.get(e.index);
      const pill = edgePillByIndex.get(e.index);
      if (!g || !pill) continue;
      if (hoveredEdge === e.index) {
        g.classList.add("is-hover");
        pill.classList.add("is-hover");
        setEdgeMarker(g, "wb-arr-out");
      } else if (hoveredNode && e.source === hoveredNode) {
        g.classList.add("is-out");
        pill.classList.add("is-out");
        setEdgeMarker(g, "wb-arr-out");
      } else if (hoveredNode && e.target === hoveredNode) {
        g.classList.add("is-in");
        pill.classList.add("is-in");
        setEdgeMarker(g, "wb-arr-in");
      } else if (quietAtRest) {
        pill.classList.add("is-quiet");
      }
    }
  }

  canvasEl.addEventListener("wheel", (e) => {
    if (!activeDiagram) return;
    e.preventDefault();
    hideTip();
    stopAnim();
    const r = canvasEl.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) {
      zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    } else {
      const v = viewOf(activeDiagram.id);
      views.set(activeDiagram.id, { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY, manual: true, userMoved: true });
      applyTransform();
    }
  }, { passive: false });

  function findTouch(list, id, fallback) {
    for (let i = 0; i < list.length; i++) {
      if (list[i].identifier === id) return list[i];
    }
    return fallback;
  }

  function startTouchPinch(touches) {
    const a = touches[0];
    const b = touches[1];
    if (!a || !b) return;
    hadPinch = true;
    hideTip();
    canvasEl.classList.add("panning");
    touchGesture = {
      kind: "pinch",
      idA: a.identifier,
      idB: b.identifier,
      prevDist: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
      prevMidX: (a.clientX + b.clientX) / 2,
      prevMidY: (a.clientY + b.clientY) / 2,
    };
  }

  canvasEl.addEventListener("touchstart", (e) => {
    if (!activeDiagram) return;
    if (e.touches.length >= 2) {
      e.preventDefault();
      stopAnim();
      startTouchPinch(e.touches);
      return;
    }
    if (e.touches.length === 1) {
      const tgt = e.target && e.target.closest ? e.target : null;
      if (tgt && tgt.closest(".wb-node-drill, .wb-frame-up, .wb-frame-title-btn")) return;
      stopAnim();
      hadPinch = false;
      suppressClick = false;
      if (suppressClickTimer) {
        clearTimeout(suppressClickTimer);
        suppressClickTimer = 0;
      }
      const t = e.touches[0];
      touchGesture = {
        kind: "pan",
        id: t.identifier,
        startX: t.clientX,
        startY: t.clientY,
        prevX: t.clientX,
        prevY: t.clientY,
        moved: false,
      };
    }
  }, { passive: false });

  canvasEl.addEventListener("touchmove", (e) => {
    if (!activeDiagram) return;
    if (!touchGesture && e.touches.length < 2) return;
    e.preventDefault();
    if (e.touches.length >= 2) {
      if (!touchGesture || touchGesture.kind !== "pinch") {
        startTouchPinch(e.touches);
        return;
      }
      let a = findTouch(e.touches, touchGesture.idA, e.touches[0]);
      let b = findTouch(e.touches, touchGesture.idB, e.touches[1]);
      if (!a || !b || a === b) {
        a = e.touches[0];
        b = e.touches[1];
      }
      if (!a || !b) return;
      const currDist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
      const midX = (a.clientX + b.clientX) / 2;
      const midY = (a.clientY + b.clientY) / 2;
      const dx = midX - touchGesture.prevMidX;
      const dy = midY - touchGesture.prevMidY;
      if (dx !== 0 || dy !== 0) {
        const v = viewOf(activeDiagram.id);
        views.set(activeDiagram.id, { ...v, x: v.x + dx, y: v.y + dy, manual: true, userMoved: true });
        applyTransform();
      }
      if (touchGesture.prevDist > 1 && currDist > 1) {
        const rect = canvasEl.getBoundingClientRect();
        const factor = currDist / touchGesture.prevDist;
        if (Math.abs(factor - 1) > 0.0005) {
          zoomAt(factor, midX - rect.left, midY - rect.top);
        }
      }
      touchGesture.prevDist = currDist;
      touchGesture.prevMidX = midX;
      touchGesture.prevMidY = midY;
      return;
    }
    if (touchGesture && touchGesture.kind === "pan" && e.touches.length === 1) {
      const t = findTouch(e.touches, touchGesture.id, e.touches[0]);
      if (!t) return;
      if (!touchGesture.moved && Math.hypot(t.clientX - touchGesture.startX, t.clientY - touchGesture.startY) >= 4) {
        touchGesture.moved = true;
        canvasEl.classList.add("panning");
        hideTip();
      }
      if (touchGesture.moved) {
        const dx = t.clientX - touchGesture.prevX;
        const dy = t.clientY - touchGesture.prevY;
        touchGesture.prevX = t.clientX;
        touchGesture.prevY = t.clientY;
        if (dx !== 0 || dy !== 0) {
          const v = viewOf(activeDiagram.id);
          views.set(activeDiagram.id, { ...v, x: v.x + dx, y: v.y + dy, manual: true, userMoved: true });
          applyTransform();
        }
      }
    }
  }, { passive: false });

  function endTouch(e) {
    if (!touchGesture && !hadPinch) return;
    if (!activeDiagram) {
      touchGesture = null;
      hadPinch = false;
      canvasEl.classList.remove("panning");
      return;
    }
    const rem = e.touches;
    if (rem.length >= 2) {
      startTouchPinch(rem);
      return;
    }
    if (rem.length === 1) {
      const t = rem[0];
      touchGesture = {
        kind: "pan",
        id: t.identifier,
        startX: t.clientX,
        startY: t.clientY,
        prevX: t.clientX,
        prevY: t.clientY,
        moved: true,
      };
      return;
    }
    const shouldSuppress = hadPinch || Boolean(touchGesture && touchGesture.kind === "pan" && touchGesture.moved);
    touchGesture = null;
    hadPinch = false;
    canvasEl.classList.remove("panning");
    if (shouldSuppress) {
      armSuppressClick(350);
    }
  }

  canvasEl.addEventListener("touchend", endTouch, { passive: false });
  canvasEl.addEventListener("touchcancel", endTouch, { passive: false });

  const preventGesture = (e) => {
    e.preventDefault();
  };
  canvasEl.addEventListener("gesturestart", preventGesture, { passive: false });
  canvasEl.addEventListener("gesturechange", preventGesture, { passive: false });
  canvasEl.addEventListener("gestureend", preventGesture, { passive: false });

  canvasEl.addEventListener("pointerdown", (e) => {
    if (!activeDiagram || e.pointerType === "touch") return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const tgt = e.target && e.target.closest ? e.target : null;
    if (tgt && tgt.closest(".wb-node-drill, .wb-frame-up, .wb-frame-title-btn")) return;
    stopAnim();
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture = {
      kind: "pan",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      startView: { ...viewOf(activeDiagram.id) },
    };
  });

  window.addEventListener("pointermove", (e) => {
    if (!activeDiagram || e.pointerType === "touch") return;
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture && gesture.kind === "pan" && gesture.pointerId === e.pointerId) {
      const dx = e.clientX - gesture.startX;
      const dy = e.clientY - gesture.startY;
      if (!gesture.moved && Math.hypot(dx, dy) >= 4) {
        gesture.moved = true;
        canvasEl.classList.add("panning");
        hideTip();
        try { canvasEl.setPointerCapture(gesture.pointerId); } catch {}
      }
      if (gesture.moved) {
        views.set(activeDiagram.id, { ...gesture.startView, x: gesture.startView.x + dx, y: gesture.startView.y + dy, manual: true, userMoved: true });
        applyTransform();
      }
    }
  });

  canvasEl.addEventListener("pointermove", (e) => {
    if (!activeDiagram || e.pointerType === "touch" || activePointers.size > 0) return;

    const drillBtn = e.target.closest(".wb-node-drill[data-drill-view]");
    if (drillBtn) {
      const targetId = drillBtn.dataset.drillView;
      const dest = ctx.byId && ctx.byId.get(targetId);
      showTip((drillBtn.dataset.drillNode ? "${dq(t.tipHome)}" : "${dq(t.tipDrill)}") + (dest ? dest.title : targetId), drillBtn);
      return;
    }
    const upBtn = e.target.closest(".wb-frame-up[data-step-up]");
    if (upBtn) {
      const targetId = upBtn.dataset.stepUp;
      const dest = ctx.byId && ctx.byId.get(targetId);
      showTip("${dq(t.tipUp)}" + (dest ? dest.title : targetId), upBtn);
      return;
    }
    hideTip();

    const edgeEl = e.target.closest("[data-edge]");
    if (edgeEl) {
      const idx = Number(edgeEl.dataset.edge);
      if (!hoverState || hoverState.kind !== "edge" || hoverState.index !== idx) {
        hoverState = { kind: "edge", index: idx };
        syncHighlights();
      }
      return;
    }
    const nodeEl = e.target.closest(".wb-node[data-node]");
    if (nodeEl) {
      const id = nodeEl.dataset.node;
      if (!hoverState || hoverState.kind !== "node" || hoverState.id !== id) {
        hoverState = { kind: "node", id };
        syncHighlights();
      }
      return;
    }
    if (hoverState !== null) {
      hoverState = null;
      syncHighlights();
    }
  });

  function endPointer(e) {
    if (!e || e.pointerType === "touch" || !activePointers.has(e.pointerId)) return;
    activePointers.delete(e.pointerId);
    try {
      if (canvasEl.hasPointerCapture && canvasEl.hasPointerCapture(e.pointerId)) {
        canvasEl.releasePointerCapture(e.pointerId);
      }
    } catch {}
    const shouldSuppress = Boolean(gesture && gesture.kind === "pan" && gesture.moved);
    if (activePointers.size === 0) {
      gesture = null;
      canvasEl.classList.remove("panning");
      if (shouldSuppress) {
        armSuppressClick(0);
      }
    }
  }

  canvasEl.addEventListener("pointerup", endPointer);
  canvasEl.addEventListener("pointercancel", endPointer);
  canvasEl.addEventListener("lostpointercapture", endPointer);
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);

  canvasEl.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "touch") return;
    hideTip();
    if (hoverState !== null) {
      hoverState = null;
      syncHighlights();
    }
  });

  canvasEl.addEventListener("click", (e) => {
    if (suppressClick || hadPinch || !activeDiagram) return;

    const drillBtn = e.target.closest(".wb-node-drill[data-drill-view]");
    if (drillBtn) {
      e.stopPropagation();
      const targetId = drillBtn.dataset.drillView;
      if (targetId && ctx.byId && ctx.byId.has(targetId)) {
        ctx.go(targetId, drillBtn.dataset.drillNode || null, "push", Boolean(drillBtn.dataset.drillNode));
      }
      return;
    }

    const upBtn = e.target.closest(".wb-frame-up[data-step-up]");
    if (upBtn) {
      e.stopPropagation();
      const targetId = upBtn.dataset.stepUp;
      if (targetId && ctx.byId && ctx.byId.has(targetId)) {
        ctx.go(targetId, null, "push");
      }
      return;
    }

    const frameBtn = e.target.closest(".wb-frame-title-btn[data-frame-select]");
    if (frameBtn) {
      e.stopPropagation();
      ctx.selectNode(frameBtn.dataset.frameSelect, true, false);
      return;
    }

    const edgeEl = e.target.closest("[data-edge]");
    if (edgeEl) {
      e.stopPropagation();
      ctx.selectEdge(Number(edgeEl.dataset.edge), true);
      return;
    }

    const nodeEl = e.target.closest(".wb-node[data-node]");
    if (nodeEl) {
      e.stopPropagation();
      ctx.selectNode(nodeEl.dataset.node, true, false);
      return;
    }

    ctx.clearSelection();
  });

  canvasEl.addEventListener("dblclick", (e) => {
    if (suppressClick || hadPinch) return;
    const nodeEl = e.target.closest(".wb-node[data-node]");
    if (!nodeEl || !activeDiagram) return;
    e.stopPropagation();
    const node = nodeById.get(nodeEl.dataset.node);
    if (node) openNode(node);
  });

  stageEl.addEventListener("keydown", (e) => {
    const nodeEl = e.target.closest(".wb-node[data-node]");
    if (!nodeEl) return;
    const node = nodeById.get(nodeEl.dataset.node);
    if (!node) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (!openNode(node)) ctx.selectNode(node.id, true, false);
    } else if (e.key === " ") {
      e.preventDefault();
      ctx.selectNode(node.id, true, false);
    }
  });

  if (recenterBtn) {
    recenterBtn.addEventListener("click", () => {
      fitScene(false);
    });
  }

  function resetFlowCamera() {
    lastFlowFocusKey = "";
    lastFlowGroupKey = "";
    if (activeDiagram) {
      const v = viewOf(activeDiagram.id);
      views.set(activeDiagram.id, { ...v, userMoved: false });
    }
  }

  function onResize() {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      if (!activeDiagram) return;
      const v = viewOf(activeDiagram.id);
      if (ctx.state && ctx.state.flow && !v.userMoved) {
        lastFlowFocusKey = "";
        lastFlowGroupKey = "";
        syncHighlights();
      } else if (!v.manual) {
        fitScene(false);
      } else {
        checkRescueToast(v);
      }
    });
  }

  function ensureNodeInSafeViewport(nodeId) {
    if (!activeDiagram || !nodeId) return;
    if (ensureRaf) {
      cancelAnimationFrame(ensureRaf);
      ensureRaf = 0;
    }
    const targetDiagramId = activeDiagram.id;
    ensureRaf = requestAnimationFrame(() => {
      ensureRaf = 0;
      if (!activeDiagram || activeDiagram.id !== targetDiagramId || !canvasEl) return;
      const item = nodeById.get(nodeId) || frameById.get(nodeId);
      if (!item) return;
      const portrait = window.innerHeight > 540 && window.innerWidth <= 768;
      const inspOpen = Boolean(inspectorEl && inspectorEl.classList.contains("open"));
      if (portrait && inspOpen && nodeById.has(nodeId)) {
        const rect = canvasEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const hostBottom = hostBottomInset();
        const hudBottom = hudTopEl ? Math.max(0, hudTopEl.getBoundingClientRect().bottom - rect.top) : 56;
        const inspRect = inspectorEl.getBoundingClientRect();
        const inspBottomStyle = parseFloat(getComputedStyle(inspectorEl).bottom);
        const inspBottom = Number.isFinite(inspBottomStyle) ? inspBottomStyle : hostBottom;
        const inspH = inspRect.height > 0 ? inspRect.height : Math.min(window.innerHeight * 0.6, Math.max(180, window.innerHeight - 150 - inspBottom));
        const inspectorTop = Math.max(hudBottom + 56, rect.height - inspBottom - inspH);
        const bandTop = hudBottom + 6;
        const bandBottom = Math.max(bandTop + 44, inspectorTop - 6);
        const bandH = bandBottom - bandTop;
        const availW = Math.max(120, rect.width - 32);
        const extraTop = item.kind === "person" ? 20 : 0;
        const boxW = Math.max(1, item.width);
        const boxH = Math.max(1, item.height + extraTop);
        const v = viewOf(activeDiagram.id);
        let scale = v.scale;
        if (boxW * scale > availW || boxH * scale > bandH) {
          scale = Math.min(scale, Math.max(0.28, Math.min(availW / boxW, bandH / boxH) * 0.94));
        }
        const cx = item.x + item.width / 2;
        const cy = (item.y - extraTop) + boxH / 2;
        animateTo({
          x: Math.round(rect.width / 2 - cx * scale),
          y: Math.round(bandTop + bandH / 2 - cy * scale),
          scale,
        }, true, false);
        return;
      }
      const box = { x: item.x - 16, y: item.y - 16, width: item.width + 32, height: item.height + 32 };
      if (!isBoxInSafeViewport(box)) {
        panBoxIntoSafeViewport(box, window.innerWidth <= 768 ? 0.32 : 0.45);
      }
    });
  }

  return {
    mountScene,
    fitScene,
    zoomCenter,
    resetZoom,
    focusNode,
    focusSelector,
    ensureNodeInSafeViewport,
    syncHighlights,
    resetFlowCamera,
    onResize,
  };
}
`;
}
