// motion-schema.js — 「真课件 v3 / format: 3」纯代码动画分镜单一事实来源
// 职责：
// 1. 定义 DeepSeek-V4.1-Flash 的瘦身版教学编排 Prompt（大纲 + 逐幕分镜）
// 2. 强白名单校验、FlowGraph 坐标防重叠自动布局、CodeTrace 行号钳制、套话过滤
// 3. 零依赖 MP3 精确时长解析 + Edge-TTS WebVTT 词/短语级时间戳解析
"use strict";

const MOTION_FPS = 30;
const MOTION_WIDTH = 1920;
const MOTION_HEIGHT = 1080;

const MOTION_TEMPLATES = ["title-hero", "flow-graph", "code-trace", "compare-cards", "formula-derive"];
const TONES = ["primary", "secondary", "success", "warn", "danger", "neutral"];
const TRANSITIONS = ["fade", "slide", "zoom"];

const GREETING_RE =
  /^(今天(?:我们|大家)?(?:来|一起|就)?(?:学习|了解|认识|走进|探讨|聊|讲|看|开启|开始)|(?:同学们好|大家好|各位(?:同学|观众|朋友|老师)|欢迎(?:大家)?(?:来到|收看|观看|走进|收听)|(?:让我们|让我们一起)(?:来)?(?:学习|了解|认识|走进|开始|进入|探讨)|(?:我们|现在)?开始(?:上课|今天的课|吧)?|(?:这节|本节|本节课|今天的课)(?:我们|大家)?(?:要)?(?:学习|讲|了解|来|进入)|上节课|上一节课|上一节|上次课)[，,。!！:：\s]|^[，,。!！]\s*)/i;

function resolveMotionTheme(style) {
  const s = String(style || "").trim();
  if (s === "fresh-edu" || s === "教学清新" || s === "商务蓝" || s === "活泼多彩") return "fresh-edu";
  if (s === "minimal-white" || s === "极简白") return "minimal-white";
  return "dark-tech";
}

function clamp(n, min, max, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

function cleanStr(v, maxLen = 120) {
  if (v == null) return "";
  return String(v).replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function cleanTone(v, fallback = "primary") {
  const s = String(v || "").trim();
  return TONES.includes(s) ? s : fallback;
}

function estimateBeatFrames(text, fps = MOTION_FPS) {
  const len = String(text || "").replace(/\s+/g, "").length;
  // 中文口播约 4.2 字/秒 + 0.45 秒句间呼吸停顿
  const sec = Math.max(2.6, Math.min(12, len / 4.2 + 0.45));
  return Math.round(sec * fps);
}

function durationMsToFrames(durationMs, fps = MOTION_FPS, padFrames = 12) {
  const ms = Number(durationMs);
  if (!Number.isFinite(ms) || ms <= 0) return 90;
  return Math.max(45, Math.ceil((ms / 1000) * fps) + padFrames);
}

// ── 归一化各模板 props（防白屏、防越界、防遮挡）──

function normalizeTitleHeroProps(raw, sceneTitle) {
  const p = raw && typeof raw === "object" ? raw : {};
  const rawTags = Array.isArray(p.tags) ? p.tags : [];
  const tags = rawTags
    .slice(0, 3)
    .map((t, i) => {
      if (typeof t === "string") {
        return { label: cleanStr(t, 24) || `要点 ${i + 1}`, detail: "", accent: ["primary", "secondary", "success"][i % 3] };
      }
      return {
        label: cleanStr(t?.label || t?.title, 26) || `核心要点 ${i + 1}`,
        detail: cleanStr(t?.detail || t?.desc || t?.sub, 48),
        accent: cleanTone(t?.accent || t?.tone, ["primary", "secondary", "success"][i % 3]),
      };
    })
    .filter((t) => t.label);
  if (!tags.length) {
    tags.push(
      { label: "核心概念", detail: "抓住本质定义与使用场景", accent: "primary" },
      { label: "关键机制", detail: "逐步拆解内部运行流程", accent: "secondary" },
      { label: "实践要点", detail: "规避常见误区与性能陷阱", accent: "success" },
    );
  }
  return {
    badge: cleanStr(p.badge, 40) || "AI ANIMATED LESSON",
    mode: p.mode === "summary" ? "summary" : "intro",
    headline: cleanStr(p.headline, 36) || cleanStr(sceneTitle, 36) || "核心知识精讲",
    subheadline: cleanStr(p.subheadline, 90) || cleanStr(sceneTitle, 90),
    tags,
    footerHint: cleanStr(p.footerHint, 60),
  };
}

function autoLayoutFlowNodes(nodes) {
  const count = nodes.length;
  // 2 节点：经典双端交互（如 Client <-> Server）
  if (count === 2) {
    return nodes.map((n, i) => ({
      ...n,
      x: i === 0 ? 370 : 1550,
      y: 475,
      width: clamp(n.width, 320, 420, 390),
      height: clamp(n.height, 180, 240, 215),
    }));
  }
  // 3 节点：三步横向流水线
  if (count === 3) {
    const xs = [350, 960, 1570];
    return nodes.map((n, i) => ({
      ...n,
      x: xs[i],
      y: 475,
      width: clamp(n.width, 310, 390, 360),
      height: clamp(n.height, 155, 200, 175),
    }));
  }
  // 4 节点：若节点 0 偏向顶层分叉，则 1 上 3 下；否则 2x2 均衡矩阵
  if (count === 4) {
    const hasTopBranch = nodes[0] && Number(nodes[0].y) > 0 && Number(nodes[0].y) < 360;
    if (hasTopBranch) {
      const coords = [
        [960, 275, 450, 140],
        [440, 625, 380, 155],
        [960, 625, 340, 155],
        [1480, 625, 380, 155],
      ];
      return nodes.map((n, i) => ({
        ...n,
        x: coords[i][0],
        y: coords[i][1],
        width: coords[i][2],
        height: coords[i][3],
      }));
    }
    const grid = [
      [500, 330],
      [1420, 330],
      [500, 635],
      [1420, 635],
    ];
    return nodes.map((n, i) => ({
      ...n,
      x: grid[i][0],
      y: grid[i][1],
      width: 390,
      height: 155,
    }));
  }
  // 5 节点：上 3 下 2 错落布局
  const five = [
    [360, 320],
    [960, 320],
    [1560, 320],
    [620, 635],
    [1300, 635],
  ];
  return nodes.slice(0, 5).map((n, i) => ({
    ...n,
    x: five[i][0],
    y: five[i][1],
    width: 350,
    height: 150,
  }));
}

function hasNodeCollision(nodes) {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const minDx = ((a.width || 340) + (b.width || 340)) / 2 + 40;
      const minDy = ((a.height || 160) + (b.height || 160)) / 2 + 30;
      if (Math.abs(a.x - b.x) < minDx && Math.abs(a.y - b.y) < minDy) return true;
    }
  }
  return false;
}

function normalizeFlowGraphProps(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  const rawNodes = Array.isArray(p.nodes) ? p.nodes.slice(0, 5) : [];
  let nodes = rawNodes.map((n, i) => ({
    id: cleanStr(n?.id, 32) || `n${i + 1}`,
    label: cleanStr(n?.label, 28) || `节点 ${i + 1}`,
    sub: cleanStr(n?.sub, 44),
    x: Number(n?.x),
    y: Number(n?.y),
    width: clamp(n?.width, 280, 460, 360),
    height: clamp(n?.height, 130, 230, 165),
    tone: cleanTone(n?.tone, ["primary", "secondary", "success", "warn"][i % 4]),
    initialBadge: cleanStr(n?.initialBadge, 20),
  }));
  if (nodes.length < 2) {
    nodes = [
      { id: "n1", label: "输入阶段", sub: "接收请求与初始状态", x: 370, y: 475, width: 380, height: 190, tone: "primary", initialBadge: "STEP 1" },
      { id: "n2", label: "核心处理", sub: "执行关键机制与转换", x: 1550, y: 475, width: 380, height: 190, tone: "success", initialBadge: "STEP 2" },
    ];
  }
  const needsAutoLayout =
    nodes.some((n) => !Number.isFinite(n.x) || !Number.isFinite(n.y) || n.x < 220 || n.x > 1700 || n.y < 220 || n.y > 760) ||
    hasNodeCollision(nodes);
  if (needsAutoLayout) {
    nodes = autoLayoutFlowNodes(nodes);
  }
  const nodeIds = new Set(nodes.map((n) => n.id));
  const rawEdges = Array.isArray(p.edges) ? p.edges.slice(0, 6) : [];
  const edges = rawEdges
    .map((e, i) => ({
      id: cleanStr(e?.id, 32) || `e${i + 1}`,
      from: cleanStr(e?.from, 32),
      to: cleanStr(e?.to, 32),
      label: cleanStr(e?.label, 42) || `步骤 ${i + 1}`,
      subLabel: cleanStr(e?.subLabel, 48),
      curveOffset: Number.isFinite(Number(e?.curveOffset)) ? clamp(e.curveOffset, -180, 180, 0) : null,
      tone: cleanTone(e?.tone, ["primary", "secondary", "success", "warn"][i % 4]),
    }))
    .filter((e) => nodeIds.has(e.from) && nodeIds.has(e.to) && e.from !== e.to);

  if (!edges.length && nodes.length >= 2) {
    for (let i = 0; i < nodes.length - 1; i++) {
      edges.push({
        id: `e${i + 1}`,
        from: nodes[i].id,
        to: nodes[i + 1].id,
        label: `步骤 ${i + 1}`,
        subLabel: "",
        curveOffset: 0,
        tone: ["primary", "secondary", "success"][i % 3],
      });
    }
  }

  // 对同一对节点间的平行边自动分配错开偏移量，避免文字标签重叠
  const pairGroups = new Map();
  edges.forEach((e) => {
    const key = [e.from, e.to].sort().join("::");
    if (!pairGroups.has(key)) pairGroups.set(key, []);
    pairGroups.get(key).push(e);
  });
  for (const group of pairGroups.values()) {
    if (group.length > 1) {
      const span = 130;
      group.forEach((e, idx) => {
        if (e.curveOffset === null || group.every((x) => x.curveOffset === 0)) {
          e.curveOffset = Math.round((idx - (group.length - 1) / 2) * span);
        }
      });
    } else if (group[0].curveOffset === null) {
      group[0].curveOffset = 0;
    }
  }

  return {
    canvasHint: cleanStr(p.canvasHint, 64),
    nodes,
    edges,
  };
}

function normalizeCodeTraceProps(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  const rawCode = typeof p.code === "string" ? p.code.replace(/\r\n/g, "\n").trim() : "";
  let lines = rawCode ? rawCode.split("\n").slice(0, 12) : [
    "def solve(data):",
    "    # 核心逻辑演示",
    "    result = []",
    "    for item in data:",
    "        result.append(item)",
    "    return result",
  ];
  lines = lines.map((line) => line.slice(0, 68));
  return {
    language: cleanStr(p.language, 20) || "python",
    filename: cleanStr(p.filename, 36) || "demo.py",
    panelTitle: cleanStr(p.panelTitle, 36) || "实时执行状态监控",
    code: lines.join("\n"),
    _lineCount: lines.length,
  };
}

function normalizeCompareCardsProps(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  const rawCards = Array.isArray(p.cards) ? p.cards.slice(0, 3) : [];
  const cards = rawCards.map((c, i) => ({
    tag: cleanStr(c?.tag, 18) || `维度 ${i + 1}`,
    title: cleanStr(c?.title, 28) || `方案 ${i + 1}`,
    metric: cleanStr(c?.metric, 24),
    tone: cleanTone(c?.tone, ["primary", "success", "warn"][i % 3]),
    points: (Array.isArray(c?.points) ? c.points : [c?.points])
      .map((pt) => cleanStr(pt, 52))
      .filter(Boolean)
      .slice(0, 3),
  }));
  if (cards.length < 2) {
    cards.push(
      { tag: "常规方案", title: "基础思路", metric: "易实现", tone: "primary", points: ["逻辑直观，便于理解核心流程", "在小规模数据下开销可控"] },
      { tag: "优化方案", title: "进阶优化", metric: "更高效", tone: "success", points: ["针对瓶颈场景减少重复计算", "工程实战中稳定性与吞吐更优"] },
    );
  }
  const rawBars = Array.isArray(p.bars) ? p.bars.slice(0, 4) : [];
  const bars = rawBars
    .map((b, i) => {
      const maxValue = clamp(b?.maxValue, 1, 10000, 100);
      const value = clamp(b?.value, 1, maxValue, Math.round(maxValue * 0.6));
      return {
        label: cleanStr(b?.label, 34) || `指标 ${i + 1}`,
        value,
        maxValue,
        displayValue: cleanStr(b?.displayValue, 26) || String(value),
        tone: cleanTone(b?.tone, ["primary", "success", "warn", "danger"][i % 4]),
      };
    })
    .filter((b) => b.label);

  return {
    cards,
    chartTitle: cleanStr(p.chartTitle, 44) || "核心指标量化对比",
    bars,
    verdict: cleanStr(p.verdict, 68),
  };
}

function cleanLatex(v, maxLen = 180) {
  if (v == null) return "";
  return String(v)
    .replace(/\r?\n/g, " ")
    .replace(/^\$\$|\$\$$/g, "")
    .replace(/^\$|\$$/g, "")
    .trim()
    .slice(0, maxLen);
}

function normalizeFormulaDeriveProps(raw, sceneTitle) {
  const p = raw && typeof raw === "object" ? raw : {};
  const rawSteps = Array.isArray(p.steps) ? p.steps.slice(0, 4) : [];
  const steps = rawSteps
    .map((s, i) => ({
      id: cleanStr(s?.id, 28) || `step-${i + 1}`,
      label: cleanStr(s?.label, 28) || `推导 0${i + 1}`,
      latex: cleanLatex(s?.latex || s?.formula, 180),
      note: cleanStr(s?.note || s?.desc, 42),
      tone: cleanTone(s?.tone, ["primary", "secondary", "success", "warn"][i % 4]),
    }))
    .filter((s) => s.latex);

  if (!steps.length) {
    steps.push(
      { id: "step-1", label: "核心定义", latex: "f(x) = \\sum_{i=1}^{n} w_i x_i + b", note: "线性加权组合", tone: "primary" },
      { id: "step-2", label: "归一化输出", latex: "p_i = \\frac{e^{z_i}}{\\sum_{j=1}^{n} e^{z_j}}", note: "映射为概率分布", tone: "success" },
    );
  }

  const rawSyms = Array.isArray(p.symbols) ? p.symbols.slice(0, 4) : [];
  const symbols = rawSyms
    .map((sy, i) => ({
      sym: cleanLatex(sy?.sym || sy?.symbol, 48) || `x_${i + 1}`,
      name: cleanStr(sy?.name || sy?.label, 22) || `符号 ${i + 1}`,
      meaning: cleanStr(sy?.meaning || sy?.desc, 48) || "关键计算项",
      tone: cleanTone(sy?.tone, ["primary", "secondary", "success", "warn"][i % 4]),
    }))
    .filter((sy) => sy.sym);

  let matrix = null;
  if (p.matrix && typeof p.matrix === "object" && Array.isArray(p.matrix.values) && p.matrix.values.length >= 2) {
    const rows = p.matrix.values.slice(0, 4);
    const colCount = Math.min(4, Math.max(2, ...(rows.map((r) => (Array.isArray(r) ? r.length : 0)))));
    const values = rows.map((r) =>
      Array.from({ length: colCount }, (_, ci) => {
        const n = Number(Array.isArray(r) ? r[ci] : 0);
        return Number.isFinite(n) ? Number(n.toFixed(3)) : 0;
      }),
    );
    const rowLabels = Array.from({ length: values.length }, (_, ri) =>
      cleanStr(p.matrix.rowLabels?.[ri], 12) || `R${ri + 1}`,
    );
    const colLabels = Array.from({ length: colCount }, (_, ci) =>
      cleanStr(p.matrix.colLabels?.[ci], 12) || `C${ci + 1}`,
    );
    matrix = {
      title: cleanStr(p.matrix.title, 36) || "数值权重矩阵",
      rowLabels,
      colLabels,
      values,
      caption: cleanStr(p.matrix.caption, 38),
    };
  }

  return {
    subtitle: cleanStr(p.subtitle, 56) || cleanStr(sceneTitle, 56),
    steps,
    symbols,
    matrix,
  };
}

function normalizeCamera(cam) {
  if (!cam || typeof cam !== "object") return undefined;
  return {
    x: Math.round(clamp(cam.x, -180, 180, 0)),
    y: Math.round(clamp(cam.y, -130, 130, 0)),
    scale: Number(clamp(cam.scale, 0.92, 1.14, 1).toFixed(3)),
  };
}

function normalizeBeatAction(template, rawAction, props, beatIdx, totalBeats) {
  const a = rawAction && typeof rawAction === "object" ? rawAction : {};
  const out = {};
  const cam = normalizeCamera(a.camera);
  if (cam) out.camera = cam;

  if (template === "title-hero") {
    const tagCount = props.tags.length;
    out.revealCount = Math.round(clamp(a.revealCount, 1, tagCount, Math.min(tagCount, beatIdx + 1)));
    if (a.focusTag != null) out.focusTag = Math.round(clamp(a.focusTag, 0, tagCount - 1, 0));
  } else if (template === "flow-graph") {
    const edgeIds = props.edges.map((e) => e.id);
    const nodeIds = new Set(props.nodes.map((n) => n.id));
    const edgeSet = new Set(edgeIds);
    if (Array.isArray(a.completedEdges)) {
      out.completedEdges = a.completedEdges.map(String).filter((id) => edgeSet.has(id));
    } else {
      out.completedEdges = edgeIds.slice(0, Math.min(beatIdx, edgeIds.length));
    }
    const drawEdge = typeof a.drawEdge === "string" && edgeSet.has(a.drawEdge)
      ? a.drawEdge
      : edgeIds[Math.min(beatIdx, edgeIds.length - 1)];
    if (drawEdge) out.drawEdge = drawEdge;
    if (a.packetLabel) out.packetLabel = cleanStr(a.packetLabel, 24);
    if (Array.isArray(a.pulseNodes)) {
      out.pulseNodes = a.pulseNodes.map(String).filter((id) => nodeIds.has(id));
    }
    if (a.nodeBadges && typeof a.nodeBadges === "object") {
      const nb = {};
      for (const [k, v] of Object.entries(a.nodeBadges)) {
        if (nodeIds.has(k)) nb[k] = cleanStr(v, 20);
      }
      if (Object.keys(nb).length) out.nodeBadges = nb;
    }
    if (a.annotation) out.annotation = cleanStr(a.annotation, 64);
  } else if (template === "code-trace") {
    const maxLine = props._lineCount || props.code.split("\n").length || 1;
    let startL = 1;
    let endL = Math.min(2, maxLine);
    if (Array.isArray(a.focusLines) && a.focusLines.length >= 1) {
      startL = Math.round(clamp(a.focusLines[0], 1, maxLine, 1));
      endL = Math.round(clamp(a.focusLines[1] ?? startL, startL, maxLine, startL));
    } else {
      const step = Math.max(1, Math.floor(maxLine / Math.max(1, totalBeats)));
      startL = Math.min(maxLine, beatIdx * step + 1);
      endL = Math.min(maxLine, startL + step - 1);
    }
    out.focusLines = [startL, endL];
    if (Array.isArray(a.variables)) {
      out.variables = a.variables.slice(0, 3).map((v) => ({
        name: cleanStr(v?.name, 20) || "var",
        value: cleanStr(v?.value, 24) || "-",
        changed: Boolean(v?.changed),
        ...(v?.hint ? { hint: cleanStr(v.hint, 24) } : {}),
      }));
    }
    if (a.arrayState && Array.isArray(a.arrayState.values) && a.arrayState.values.length) {
      const vals = a.arrayState.values.slice(0, 8).map((x) => (Number.isFinite(Number(x)) ? Number(x) : cleanStr(x, 6)));
      const len = vals.length;
      const arrOut = { values: vals };
      if (Number.isInteger(Number(a.arrayState.pivotIndex)) && Number(a.arrayState.pivotIndex) >= 0 && Number(a.arrayState.pivotIndex) < len) {
        arrOut.pivotIndex = Number(a.arrayState.pivotIndex);
      }
      if (Array.isArray(a.arrayState.swapped) && a.arrayState.swapped.length === 2) {
        const s0 = Math.round(clamp(a.arrayState.swapped[0], 0, len - 1, 0));
        const s1 = Math.round(clamp(a.arrayState.swapped[1], 0, len - 1, 0));
        if (s0 !== s1) arrOut.swapped = [s0, s1];
      }
      if (Array.isArray(a.arrayState.sortedIndices)) {
        arrOut.sortedIndices = a.arrayState.sortedIndices
          .map((idx) => Number(idx))
          .filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < len);
      }
      if (Array.isArray(a.arrayState.pointers)) {
        arrOut.pointers = a.arrayState.pointers
          .slice(0, 3)
          .map((pt) => ({
            index: Math.round(clamp(pt?.index, 0, len - 1, 0)),
            label: cleanStr(pt?.label, 14) || "ptr",
            color: /^#[0-9a-fA-F]{6}$/.test(String(pt?.color || "")) ? pt.color : undefined,
          }));
      }
      if (a.arrayState.caption) arrOut.caption = cleanStr(a.arrayState.caption, 42);
      out.arrayState = arrOut;
    }
    if (a.callout) out.callout = cleanStr(a.callout, 64);
  } else if (template === "compare-cards") {
    const cardCount = props.cards.length;
    out.revealCards = Math.round(clamp(a.revealCards, 1, cardCount, Math.min(cardCount, beatIdx + 1)));
    if (a.focusCard === null || a.focusCard === -1) out.focusCard = null;
    else if (a.focusCard != null) out.focusCard = Math.round(clamp(a.focusCard, 0, cardCount - 1, 0));
    out.animateChart = Boolean(a.animateChart || beatIdx >= Math.max(0, totalBeats - 2));
    if (a.highlightBar != null && props.bars.length) {
      out.highlightBar = Math.round(clamp(a.highlightBar, 0, props.bars.length - 1, 0));
    }
  } else if (template === "formula-derive") {
    const stepCount = props.steps.length;
    out.revealSteps = Math.round(clamp(a.revealSteps, 1, stepCount, Math.min(stepCount, beatIdx + 1)));
    out.focusStep = Math.round(clamp(a.focusStep, 0, stepCount - 1, out.revealSteps - 1));
    if (a.focusSymbol != null && props.symbols.length) {
      out.focusSymbol = Math.round(clamp(a.focusSymbol, 0, props.symbols.length - 1, 0));
    } else {
      out.focusSymbol = null;
    }
    if (props.matrix) {
      out.showMatrix = Boolean(a.showMatrix || beatIdx >= Math.max(1, totalBeats - 2));
      if (a.focusMatrixRow != null) {
        out.focusMatrixRow = Math.round(clamp(a.focusMatrixRow, 0, props.matrix.values.length - 1, 0));
      }
    }
    if (a.intuition) out.intuition = cleanStr(a.intuition, 64);
  }
  return out;
}

function validateMotionScene(rawScene, sceneIdx, fps = MOTION_FPS) {
  const errors = [];
  if (!rawScene || typeof rawScene !== "object") {
    return { scene: null, errors: [`scenes[${sceneIdx}] 不是对象`] };
  }
  let template = cleanStr(rawScene.template, 32);
  if (!MOTION_TEMPLATES.includes(template)) {
    errors.push(`scenes[${sceneIdx}].template "${template}" 非法，回退 title-hero`);
    template = "title-hero";
  }
  const title = cleanStr(rawScene.title, 48) || `第 ${sceneIdx + 1} 幕`;
  const kicker = cleanStr(rawScene.kicker, 30) || `${String(sceneIdx + 1).padStart(2, "0")} · 核心讲解`;
  const transition = TRANSITIONS.includes(rawScene.transition) ? rawScene.transition : sceneIdx === 0 ? "zoom" : "slide";

  let props;
  if (template === "title-hero") props = normalizeTitleHeroProps(rawScene.props, title);
  else if (template === "flow-graph") props = normalizeFlowGraphProps(rawScene.props);
  else if (template === "code-trace") props = normalizeCodeTraceProps(rawScene.props);
  else if (template === "formula-derive") props = normalizeFormulaDeriveProps(rawScene.props, title);
  else props = normalizeCompareCardsProps(rawScene.props);

  const rawBeats = Array.isArray(rawScene.beats) ? rawScene.beats : [];
  const beats = [];
  let firstRawText = "";
  rawBeats.slice(0, 5).forEach((b, bi) => {
    if (!b || typeof b !== "object") return;
    const rawText = cleanStr(b.narration || b.text, 90);
    if (!rawText) return;
    if (!firstRawText) firstRawText = rawText;
    if (GREETING_RE.test(rawText) && rawBeats.length > 1) {
      errors.push(`scenes[${sceneIdx}].beats[${bi}] 命中套话已过滤`);
      return;
    }
    const action = normalizeBeatAction(template, b.action, props, beats.length, rawBeats.length);
    const beat = {
      id: cleanStr(b.id, 36) || `s${sceneIdx + 1}-b${beats.length + 1}`,
      narration: rawText,
      durationFrames: estimateBeatFrames(rawText, fps),
      action,
    };
    if (typeof b.audio === "string" && b.audio) beat.audio = b.audio;
    if (Number.isFinite(Number(b.durationMs)) && Number(b.durationMs) > 0) {
      beat.durationMs = Math.round(Number(b.durationMs));
      beat.durationFrames = durationMsToFrames(beat.durationMs, fps);
    }
    if (Array.isArray(b.wordTimings) && b.wordTimings.length) beat.wordTimings = b.wordTimings;
    beats.push(beat);
  });

  if (!beats.length) {
    const fallbackNarr = firstRawText || `来看这一幕的核心内容：${title}。`;
    beats.push({
      id: `s${sceneIdx + 1}-b1`,
      narration: fallbackNarr,
      durationFrames: estimateBeatFrames(fallbackNarr, fps),
      action: normalizeBeatAction(template, {}, props, 0, 1),
    });
  }

  // 清除内部临时计数属性
  if (props && "_lineCount" in props) delete props._lineCount;

  return {
    scene: {
      id: cleanStr(rawScene.id, 36) || `s${sceneIdx + 1}`,
      template,
      kicker,
      title,
      transition,
      props,
      beats,
    },
    errors,
  };
}

function validateMotionLesson(raw, meta = {}) {
  const errors = [];
  const fps = MOTION_FPS;
  const rawScenes = Array.isArray(raw?.scenes) ? raw.scenes : Array.isArray(raw) ? raw : [];
  const scenes = [];
  rawScenes.slice(0, 6).forEach((sc, i) => {
    const r = validateMotionScene(sc, i, fps);
    errors.push(...r.errors);
    if (r.scene) scenes.push(r.scene);
  });
  return {
    lesson: {
      version: 3,
      id: cleanStr(meta.taskId || raw?.id, 64) || `lesson-${Date.now().toString(36)}`,
      topic: cleanStr(meta.query || raw?.topic, 60) || "AI 动画课堂",
      category: cleanStr(raw?.category, 24) || "智能精讲",
      fps,
      width: MOTION_WIDTH,
      height: MOTION_HEIGHT,
      theme: resolveMotionTheme(meta.style || raw?.theme),
      scenes,
    },
    errors,
  };
}

// ── 瘦身版 DeepSeek-V4.1-Flash 编排 Prompt ──

function buildMotionOutlinePrompt(query, persona, kbContext) {
  const system =
    "你是资深理工科/编程动画教学导演。把知识点编排为 4 幕 60fps 纯代码动画课程大纲。只输出合法 JSON，不要 Markdown 围栏或多余解释。";
  const user = `主题：${query}
${persona ? `学员背景：${persona}\n` : ""}${kbContext ? `【知识库优先依据】\n${kbContext.slice(0, 1200)}\n` : ""}
可选动画组件（template 必须逐字一致）：
1. "title-hero"：开场引入或结尾复盘（大标题 + 3 张核心概念胶囊）
2. "flow-graph"：动态原理流程图/架构交互/状态机（2-4 节点 + 逐帧描边箭头 + 发光数据包飞行 + 连续镜头跟随）
3. "formula-derive"：数理公式逐步推导舞台 + 关键符号拆解卡 + 可选数值矩阵/注意力热力图（凡涉及数学公式、深度学习/注意力/损失函数、递推复杂度证明、物理定理推导时优先选用！）
4. "code-trace"：代码逐行高亮追踪 + 右侧实时变量监控与可选数组指针演进（适合编程/算法/API 实现）
5. "compare-cards"：2-3 张结构化知识对比卡 + 底部动态生长量化柱状图（适合方案权衡/优缺点/复杂度对比）

严格输出 JSON：
{"category":"学科分类(6字内)","scenes":[{"kicker":"01 · 阶段名","title":"幕标题(24字内)","template":"title-hero|flow-graph|formula-derive|code-trace|compare-cards","goal":"这一幕要讲透的核心原理/公式/数据/代码(1-2句)"}]}

编排规则：
- 固定 4 幕：第 1 幕用 title-hero（抛核心问题），中间两幕按主题本质从 flow-graph / formula-derive / code-trace 中挑选最贴切的 2 种不同组件（数理/AI/算法分析类务必安排一幕 formula-derive），第 4 幕用 compare-cards 或 title-hero（深度对比/考点收束）。
- 保证 4 幕递进清晰、信息密度高，禁止空洞泛泛而谈。`;
  return { system, user };
}

function buildMotionScenePrompt(outlineItem, idx, total, ctx) {
  const tpl = outlineItem.template;
  const templatesSpec = {
    "title-hero": `props 结构：
{"badge":"英文+中文短标签","mode":"${idx === total - 1 ? "summary" : "intro"}","headline":"大标题(14字内)","subheadline":"一句话直击本质(45字内)","tags":[{"label":"要点名(10字内)","detail":"具体解释(22字内)","accent":"primary|secondary|success|warn"}],"footerHint":"一句话过渡/提示"}
beats[].action：{"revealCount":1~3,"focusTag":0~2,"camera":{"x":0,"y":0,"scale":1.02}}`,
    "flow-graph": `props 结构：
{"canvasHint":"一句话说明动态演示内容","nodes":[{"id":"n1","label":"节点名(14字内)","sub":"核心说明(22字内)","tone":"primary|secondary|success|warn","initialBadge":"初始状态(10字内)"}],"edges":[{"id":"e1","from":"n1","to":"n2","label":"箭头核心标签(24字内)","subLabel":"补充说明(26字内)","tone":"primary|secondary|success|warn"}]}
（注：节点 2-4 个即可，无需给坐标，引擎自动无重叠排版）
beats[].action：{"completedEdges":["已画完的边id"],"drawEdge":"当前拍正在描边动画的边id","packetLabel":"沿线飞行的短标签(12字内)","pulseNodes":["当前高亮节点id"],"nodeBadges":{"n1":"新状态"},"annotation":"一句话点睛结论(32字内)","camera":{"x":-110~110,"y":-60~60,"scale":1~1.08}}`,
    "formula-derive": `props 结构（注意 JSON 字符串内的 LaTeX 反斜杠必须双写转义，如 \\\\frac、\\\\sqrt、\\\\sum、\\\\text）：
{"subtitle":"一句话推导主线","steps":[{"id":"st1","label":"推导 01 · 阶段名","latex":"纯 LaTeX 公式（不含 $ 号，如 S = Q K^{\\\\top}）","note":"一句话点明该步物理/数学意义(20字内)","tone":"primary|secondary|success|warn"}],"symbols":[{"sym":"LaTeX 符号（如 \\\\sqrt{d_k}）","name":"符号名称(10字内)","meaning":"直白作用解释(24字内)","tone":"primary|secondary|success|warn"}],"matrix":可选（适合注意力权重/DP表/转移矩阵时提供，否则填 null）{"title":"矩阵标题","rowLabels":["词1","词2","词3"],"colLabels":["词1","词2","词3"],"values":[[0.72,0.18,0.10],[0.15,0.65,0.20],[0.12,0.74,0.14]],"caption":"一句话读图提示"}}
（注：steps 2-4 步由浅入深展开；symbols 2-4 个）
beats[].action：{"revealSteps":1~4,"focusStep":0~3,"focusSymbol":0~3或null,"showMatrix":true|false,"focusMatrixRow":0~2或null,"intuition":"一句话直觉点睛总结(36字内)"}`,
    "code-trace": `props 结构：
{"language":"python|javascript|c|sql","filename":"example.py","panelTitle":"实时状态监控标题","code":"6-10行精炼可运行核心代码，每行<=58字符，含简短中文注释"}
beats[].action：{"focusLines":[起始行号,结束行号],"variables":[{"name":"变量名","value":"当前值","changed":true,"hint":"简短说明"}],"arrayState":可选{"values":[6,2,8,1],"pivotIndex":3,"pointers":[{"index":0,"label":"i","color":"#38BDF8"}],"swapped":[0,1],"sortedIndices":[],"caption":"当前步说明"},"callout":"一句话讲透为什么这么写(36字内)"}`,
    "compare-cards": `props 结构：
{"cards":[{"tag":"标签(6字内)","title":"卡片标题(14字内)","metric":"关键指标/复杂度(14字内)","tone":"primary|success|warn|danger","points":["具体事实1(26字内)","具体事实2(26字内)","具体事实3(26字内)"]}],"chartTitle":"量化对比图标题","bars":[{"label":"对比项名称(18字内)","value":1~100,"maxValue":100,"displayValue":"直观数值说明(16字内)","tone":"primary|success|warn|danger"}],"verdict":"一句话核心结论口诀(40字内)"}
beats[].action：{"revealCards":1~3,"focusCard":0~2或null,"animateChart":true|false,"highlightBar":0~3}`,
  };

  const system =
    "你是纯代码教学动画分镜师。严格按给定模板 Schema 输出单幕 JSON 对象，只输出合法 JSON，不要 Markdown 围栏或解释。";
  const user = `课程主题：${ctx.query}
当前进度：第 ${idx + 1}/${total} 幕
幕标识：kicker="${outlineItem.kicker}"，title="${outlineItem.title}"，template="${tpl}"
本幕教学目标：${outlineItem.goal}
${ctx.persona ? `学员背景：${ctx.persona}\n` : ""}${ctx.kbContext ? `【知识库参考】\n${ctx.kbContext.slice(0, 900)}\n` : ""}
${templatesSpec[tpl] || templatesSpec["title-hero"]}

严格输出以下单幕 JSON 对象：
{"id":"s${idx + 1}","template":"${tpl}","kicker":"${outlineItem.kicker}","title":"${outlineItem.title}","transition":"${idx === 0 ? "zoom" : "slide"}","props":{...},"beats":[{"id":"s${idx + 1}-b1","narration":"口语化讲解词(22-55字)","action":{...}}]}

硬性质量规范：
1. 画文分离：props 里只放极简关键词、准确数据、代码和图形结构；所有深入解释、因果推导全部写进 beats[].narration！
2. beats 数量：${tpl === "title-hero" ? "1-2 拍" : "3-4 拍"}。每拍 22-55 字，像真人老师现场授课，禁止『大家好』『今天我们来学习』『欢迎来到』等开场套话，也禁止逐字照读标题。
3. 动作卡点：每一拍的 action 必须与该拍 narration 强对应（讲到哪条边就 drawEdge 哪条边，讲到哪行代码就 focusLines 哪几行，讲到哪张卡就 focusCard 哪张卡）。`;
  return { system, user };
}

// ── 零依赖 MP3 精确时长解析器（通用 MP3 音频帧时长解析工具）──
const MPEG1_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG2_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const SAMPLE_RATES = {
  3: [44100, 48000, 32000, 0], // MPEG 1
  2: [22050, 24000, 16000, 0], // MPEG 2
  0: [11025, 12000, 8000, 0],  // MPEG 2.5
};

function parseMp3DurationMs(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return 0;
  let offset = 0;
  // 跳过开头的 ID3v2 标签
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33 && buf.length >= 10) {
    const tagSize =
      ((buf[6] & 0x7f) << 21) |
      ((buf[7] & 0x7f) << 14) |
      ((buf[8] & 0x7f) << 7) |
      (buf[9] & 0x7f);
    offset = 10 + tagSize;
  }

  let totalSec = 0;
  let frames = 0;
  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff || (buf[offset + 1] & 0xe0) !== 0xe0) {
      offset++;
      continue;
    }
    const versionBits = (buf[offset + 1] >> 3) & 0x03; // 3=MPEG1, 2=MPEG2, 0=MPEG2.5
    const layerBits = (buf[offset + 1] >> 1) & 0x03;   // 1=Layer III
    const bitrateIdx = (buf[offset + 2] >> 4) & 0x0f;
    const sampleIdx = (buf[offset + 2] >> 2) & 0x03;
    const padding = (buf[offset + 2] >> 1) & 0x01;

    if (versionBits === 1 || layerBits !== 1 || bitrateIdx === 0 || bitrateIdx === 15 || sampleIdx === 3) {
      offset++;
      continue;
    }
    const bitrateKbps = versionBits === 3 ? MPEG1_BITRATES[bitrateIdx] : MPEG2_BITRATES[bitrateIdx];
    const sampleRate = SAMPLE_RATES[versionBits]?.[sampleIdx] || 0;
    if (!bitrateKbps || !sampleRate) {
      offset++;
      continue;
    }
    const samplesPerFrame = versionBits === 3 ? 1152 : 576;
    const frameLen = Math.floor(((samplesPerFrame / 8) * (bitrateKbps * 1000)) / sampleRate) + padding;
    if (frameLen < 8 || offset + frameLen > buf.length) break;
    totalSec += samplesPerFrame / sampleRate;
    frames++;
    offset += frameLen;
  }
  return frames > 0 ? Math.round(totalSec * 1000) : 0;
}

// ── 零依赖 WebVTT 解析器（Edge-TTS --write-subtitles 词/句时间戳）──
function parseVttTimeMs(ts) {
  const m = String(ts || "").trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/);
  if (!m) return 0;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const sec = Number(m[3] || 0);
  const ms = Number(String(m[4]).padEnd(3, "0").slice(0, 3));
  return ((h * 3600 + min * 60 + sec) * 1000) + ms;
}

function parseVttWordTimings(vttText, totalDurationMs) {
  if (!vttText || typeof vttText !== "string") return [];
  const cues = [];
  const blocks = vttText.replace(/\r\n/g, "\n").split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const timeIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeIdx < 0) continue;
    const [rawStart, rawEnd] = lines[timeIdx].split("-->").map((s) => s.trim().split(/\s+/)[0]);
    const startMs = parseVttTimeMs(rawStart);
    const endMs = parseVttTimeMs(rawEnd);
    const text = lines.slice(timeIdx + 1).join(" ").replace(/<[^>]+>/g, "").trim();
    if (text && endMs >= startMs) cues.push({ text, startMs, endMs });
  }
  if (!cues.length) return [];
  const maxEnd = Math.max(totalDurationMs || 0, cues[cues.length - 1].endMs, 1);
  // 若 Edge-TTS 返回的是整句大 cue，把它按字符权重点细分成词级时间片，保持逐字丝滑卡拉OK效果
  const out = [];
  for (const cue of cues) {
    const tokens = cue.text.match(/[A-Za-z0-9_().+\-/]+|[\u4e00-\u9fa5][，。、；：！？）】》]*|[^\s]/g) || [cue.text];
    if (tokens.length <= 1) {
      out.push({
        text: cue.text,
        startRatio: Number((cue.startMs / maxEnd).toFixed(4)),
        endRatio: Number((cue.endMs / maxEnd).toFixed(4)),
      });
    } else {
      const span = Math.max(1, cue.endMs - cue.startMs);
      tokens.forEach((tok, idx) => {
        const s = cue.startMs + (span * idx) / tokens.length;
        const e = cue.startMs + (span * (idx + 1)) / tokens.length;
        out.push({
          text: tok,
          startRatio: Number((s / maxEnd).toFixed(4)),
          endRatio: Number((e / maxEnd).toFixed(4)),
        });
      });
    }
  }
  return out;
}

// ── 零依赖 WAV 头修正与精确时长解析（适配 DeepSeek 官方流式 WAV TTS）──
// DeepSeek POST /v1/tools/tts 流式返回的 WAV 头部 data/RIFF 长度可能为 0xFFFFFFFF 占位符，
// 落盘前修正为真实字节长度可确保所有浏览器精确显示总时长与拖动 seek。
function fixAndMeasureWav(rawBuf) {
  if (!Buffer.isBuffer(rawBuf) || rawBuf.length < 44) return { buf: rawBuf, durationMs: 0 };
  if (rawBuf.subarray(0, 4).toString("ascii") !== "RIFF" || rawBuf.subarray(8, 12).toString("ascii") !== "WAVE") {
    return { buf: rawBuf, durationMs: 0 };
  }
  const buf = Buffer.from(rawBuf);
  let byteRate = 0;
  let dataOffset = -1;
  let declaredDataSize = 0;
  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.subarray(off, off + 4).toString("ascii");
    const sz = buf.readUInt32LE(off + 4);
    if (id === "fmt " && off + 8 + 16 <= buf.length) {
      byteRate = buf.readUInt32LE(off + 16);
    } else if (id === "data") {
      dataOffset = off;
      declaredDataSize = sz;
      break;
    }
    if (sz === 0xffffffff || off + 8 + sz > buf.length) break;
    off += 8 + sz + (sz % 2);
  }
  if (dataOffset < 0) return { buf, durationMs: 0 };
  const actualDataBytes = Math.max(0, buf.length - (dataOffset + 8));
  // 修正流式占位头
  buf.writeUInt32LE(Math.max(0, buf.length - 8), 4);
  if (declaredDataSize === 0xffffffff || declaredDataSize > actualDataBytes || declaredDataSize === 0) {
    buf.writeUInt32LE(actualDataBytes, dataOffset + 4);
  }
  const effectiveBytes = Math.min(actualDataBytes, declaredDataSize > 0 && declaredDataSize !== 0xffffffff ? declaredDataSize : actualDataBytes);
  const durationMs = byteRate > 0 ? Math.round((effectiveBytes / byteRate) * 1000) : 0;
  return { buf, durationMs };
}

module.exports = {
  MOTION_FPS,
  MOTION_WIDTH,
  MOTION_HEIGHT,
  MOTION_TEMPLATES,
  resolveMotionTheme,
  estimateBeatFrames,
  durationMsToFrames,
  validateMotionScene,
  validateMotionLesson,
  buildMotionOutlinePrompt,
  buildMotionScenePrompt,
  fixAndMeasureWav,
  parseMp3DurationMs,
  parseVttWordTimings,
};
