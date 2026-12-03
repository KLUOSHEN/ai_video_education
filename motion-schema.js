// motion-schema.js — 「真课件 v3 / format: 3」纯代码动画分镜单一事实来源
// 职责：
// 1. 定义 DeepSeek-V4.1-Flash 的瘦身版教学编排 Prompt（大纲 + 逐幕分镜）
// 2. 强白名单校验、FlowGraph 坐标防重叠自动布局、CodeTrace 行号钳制、套话过滤
// 3. 零依赖 MP3 精确时长解析 + Edge-TTS WebVTT 词/短语级时间戳解析
"use strict";

const MOTION_FPS = 30;
const MOTION_WIDTH = 1920;
const MOTION_HEIGHT = 1080;

const MOTION_TEMPLATES = ["title-hero", "flow-graph", "code-trace", "compare-cards", "formula-derive", "visual-callout", "anime-theater", "cinematic", "custom-canvas", "story-stage"];
const STORY_WORLDS = ["gate-crowd", "hall-pillars", "desert-army", "night-inn", "candle-dark", "city-skyline", "cosmos-grid"];
const STORY_CARD_KINDS = [
  "counter-stamp",
  "dilemma",
  "tech-card",
  "scroll-quote",
  "stack-cards",
  "morph-word",
  "hockey-curve",
  "step-arc",
  "bumper",
  "visual-counter",
  "math-lab",
  "poem-recite",
  "phonics-blend",
  "story-picture",
  "quiz-countdown",
];
const ANIME_BACKDROPS = ["classroom", "cyber-lab", "star-observatory", "meadow-sky"];
const ANIME_EMOTIONS = ["happy", "confused", "shocked", "thinking", "eureka", "proud"];
const ANIME_FX = ["none", "speedlines", "sparkle", "sweat"];
const ANIME_SFX = ["none", "pop", "ding", "whoosh", "boing", "boom", "riser", "tick", "chime", "shimmer", "paper", "type", "coin", "glitch"];
const BGM_MOODS = ["mystery", "wonder", "tension", "calm", "guzheng", "synthwave", "chiptune", "playful"];
const K12_SUBJECTS = ["chinese", "math", "english"];
const K12_GRADES = ["kindergarten", "primary"];
const SUBJECT_STYLES = {
  chinese: ["gufeng", "ink-paper", "qinghua", "dunhuang", "scroll"],
  math: ["pixel", "farm", "rpg", "cards", "isotype"],
  english: ["clay", "variety", "journal", "memphis", "sketch"],
};
const VIBE_STYLES = [
  "gufeng", "ink-paper", "qinghua", "dunhuang", "scroll",
  "pixel", "farm", "rpg", "cards", "isotype",
  "clay", "variety", "journal", "memphis", "sketch",
  "obsidian-gold", "blueprint", "chalkboard", "neon-cyber", "editorial", "investigation",
];
const VIBE_STYLE_DEFAULT_BGM = {
  gufeng: "guzheng",
  "ink-paper": "guzheng",
  qinghua: "guzheng",
  dunhuang: "guzheng",
  scroll: "guzheng",
  pixel: "chiptune",
  farm: "playful",
  rpg: "chiptune",
  cards: "wonder",
  isotype: "playful",
  clay: "playful",
  variety: "playful",
  journal: "playful",
  memphis: "playful",
  sketch: "calm",
  "obsidian-gold": "mystery",
  blueprint: "wonder",
  chalkboard: "calm",
  "neon-cyber": "synthwave",
  editorial: "calm",
  investigation: "tension",
};
const CINEMATIC_KINDS = ["hook", "hero-art", "balance", "kinetic", "timeline", "compare", "tree", "bars", "quote", "list", "flow", "sequence", "formula", "code", "bignumber", "title"];
const CINEMATIC_OBJECTS = ["cube", "coin", "orb", "glyph"];
const CINEMATIC_ACCENTS = ["gold", "red", "cream"];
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

function estimateCinematicBeatFrames(text, fps = MOTION_FPS, isTitle = false) {
  if (isTitle) return Math.round(5.4 * fps);
  const len = String(text || "").replace(/\s+/g, "").length;
  // 无旁白纪录片大字幕节奏：约 5 字/秒 + 1.25 秒呼吸停顿，简洁有力
  const sec = Math.max(2.7, Math.min(6.8, len / 5.0 + 1.25));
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

const SAFE_SVG_PATH_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s+-]+$/;
const SAFE_IMG_URL_RE = /^(\/storage\/|\/assets\/|\/demo\/|https:\/\/)/i;

function normalizeFocusBox(raw) {
  if (!raw || typeof raw !== "object") return null;
  const x = Math.round(clamp(raw.x, 0, 1180, 0));
  const y = Math.round(clamp(raw.y, 0, 580, 0));
  const w = Math.round(clamp(raw.w, 120, 1280 - x, 360));
  const h = Math.round(clamp(raw.h, 100, 680 - y, 260));
  return {
    x,
    y,
    w,
    h,
    ...(raw.label ? { label: cleanStr(raw.label, 28) } : {}),
    tone: cleanTone(raw.tone, "primary"),
  };
}

function normalizeVisualCalloutProps(raw, sceneTitle) {
  const p = raw && typeof raw === "object" ? raw : {};
  const rawEls = Array.isArray(p.elements) ? p.elements.slice(0, 28) : [];
  const elements = [];

  rawEls.forEach((el, i) => {
    if (!el || typeof el !== "object") return;
    const id = cleanStr(el.id, 28) || `el-${i + 1}`;
    const type = cleanStr(el.type, 16);
    const stage = Math.round(clamp(el.stage, 1, 4, 1));
    const tone = cleanTone(el.tone, "primary");

    if (type === "grid") {
      const ox = Math.round(clamp(el.origin?.[0], 40, 600, 110));
      const oy = Math.round(clamp(el.origin?.[1], 120, 640, 575));
      elements.push({
        id,
        type: "grid",
        stage,
        origin: [ox, oy],
        xLabel: cleanStr(el.xLabel, 24),
        yLabel: cleanStr(el.yLabel, 24),
      });
    } else if (type === "rect") {
      const x = Math.round(clamp(el.x, 10, 1220, 120));
      const y = Math.round(clamp(el.y, 10, 630, 120));
      const w = Math.round(clamp(el.w, 28, 1270 - x, 180));
      const h = Math.round(clamp(el.h, 28, 670 - y, 90));
      elements.push({
        id,
        type: "rect",
        stage,
        x,
        y,
        w,
        h,
        rx: Math.round(clamp(el.rx, 0, 40, 14)),
        label: cleanStr(el.label, 24),
        subLabel: cleanStr(el.subLabel, 28),
        tone,
        dashed: Boolean(el.dashed),
        ...(el.fillOpacity != null ? { fillOpacity: Number(clamp(el.fillOpacity, 0, 0.85, 0.16).toFixed(2)) } : {}),
      });
    } else if (type === "circle") {
      const cx = Math.round(clamp(el.cx, 20, 1260, 640));
      const cy = Math.round(clamp(el.cy, 20, 660, 340));
      const r = Math.round(clamp(el.r, 10, 260, 48));
      elements.push({
        id,
        type: "circle",
        stage,
        cx,
        cy,
        r,
        label: cleanStr(el.label, 20),
        tone,
        dashed: Boolean(el.dashed),
        ...(el.fillOpacity != null ? { fillOpacity: Number(clamp(el.fillOpacity, 0, 0.85, 0.18).toFixed(2)) } : {}),
      });
    } else if (type === "line") {
      elements.push({
        id,
        type: "line",
        stage,
        x1: Math.round(clamp(el.x1, 0, 1280, 100)),
        y1: Math.round(clamp(el.y1, 0, 680, 340)),
        x2: Math.round(clamp(el.x2, 0, 1280, 400)),
        y2: Math.round(clamp(el.y2, 0, 680, 340)),
        label: cleanStr(el.label, 24),
        tone,
        dashed: Boolean(el.dashed),
        arrow: Boolean(el.arrow),
        strokeWidth: Number(clamp(el.strokeWidth, 1.5, 8, 3.2).toFixed(1)),
      });
    } else if (type === "path") {
      const d = String(el.d || "").trim().slice(0, 600);
      if (!d || !SAFE_SVG_PATH_RE.test(d)) return;
      const lp = Array.isArray(el.labelPos) && el.labelPos.length === 2
        ? [Math.round(clamp(el.labelPos[0], 40, 1240, 640)), Math.round(clamp(el.labelPos[1], 30, 650, 120))]
        : undefined;
      elements.push({
        id,
        type: "path",
        stage,
        d,
        label: cleanStr(el.label, 24),
        ...(lp ? { labelPos: lp } : {}),
        tone,
        dashed: Boolean(el.dashed),
        arrow: Boolean(el.arrow),
        strokeWidth: Number(clamp(el.strokeWidth, 1.5, 8, 4).toFixed(1)),
        ...(el.fillOpacity != null ? { fillOpacity: Number(clamp(el.fillOpacity, 0, 0.6, 0).toFixed(2)) } : {}),
      });
    } else if (type === "text") {
      const text = cleanStr(el.text, 44);
      if (!text) return;
      elements.push({
        id,
        type: "text",
        stage,
        x: Math.round(clamp(el.x, 20, 1260, 640)),
        y: Math.round(clamp(el.y, 24, 660, 80)),
        text,
        size: Math.round(clamp(el.size, 14, 34, 20)),
        tone: el.tone ? tone : undefined,
        align: ["start", "middle", "end"].includes(el.align) ? el.align : "middle",
      });
    }
  });

  if (!elements.length) {
    elements.push(
      { id: "g1", type: "grid", stage: 1, origin: [120, 560], xLabel: "参数维度", yLabel: "目标变化" },
      { id: "p1", type: "path", stage: 1, d: "M 180 150 Q 620 620 1100 180", label: "原理演进曲线", labelPos: [640, 210], tone: "primary", strokeWidth: 4.5 },
    );
  }

  const rawMovers = Array.isArray(p.movers) ? p.movers.slice(0, 6) : [];
  const movers = rawMovers
    .map((m, i) => {
      if (!m || typeof m !== "object" || !Array.isArray(m.waypoints) || m.waypoints.length < 2) return null;
      const waypoints = m.waypoints
        .slice(0, 12)
        .map((pt) =>
          Array.isArray(pt) && pt.length >= 2
            ? [Math.round(clamp(pt[0], 10, 1270, 640)), Math.round(clamp(pt[1], 10, 670, 340))]
            : null,
        )
        .filter(Boolean);
      if (waypoints.length < 2) return null;
      return {
        id: cleanStr(m.id, 28) || `mv-${i + 1}`,
        shape: ["dot", "beam", "box"].includes(m.shape) ? m.shape : "dot",
        waypoints,
        ...(m.w ? { w: Math.round(clamp(m.w, 30, 320, 110)) } : {}),
        ...(m.h ? { h: Math.round(clamp(m.h, 30, 240, 110)) } : {}),
        ...(m.r ? { r: Math.round(clamp(m.r, 6, 36, 14)) } : {}),
        label: cleanStr(m.label, 20),
        tone: cleanTone(m.tone, "warn"),
        loop: Boolean(m.loop),
      };
    })
    .filter(Boolean);

  const rawLegend = Array.isArray(p.legend) ? p.legend.slice(0, 4) : [];
  const legend = rawLegend
    .map((lg, i) => ({
      label: cleanStr(lg?.label || lg?.title, 20) || `要素 ${i + 1}`,
      detail: cleanStr(lg?.detail || lg?.desc, 44),
      tone: cleanTone(lg?.tone, ["primary", "secondary", "success", "warn"][i % 4]),
    }))
    .filter((lg) => lg.label);

  const imageUrl = typeof p.imageUrl === "string" && SAFE_IMG_URL_RE.test(p.imageUrl.trim())
    ? p.imageUrl.trim().slice(0, 300)
    : undefined;

  return {
    subtitle: cleanStr(p.subtitle, 56) || cleanStr(sceneTitle, 56),
    ...(imageUrl ? { imageUrl } : {}),
    ...(p.imagePrompt ? { imagePrompt: cleanStr(p.imagePrompt, 160) } : {}),
    showGrid: p.showGrid !== false,
    elements,
    movers,
    legend,
  };
}

function normalizeAnimeBoard(raw) {
  if (!raw || typeof raw !== "object") return null;
  const kind = cleanStr(raw.kind, 16);
  if (!["none", "prop", "formula", "diagram", "code"].includes(kind)) return null;
  if (kind === "none") return { kind: "none" };
  const base = {
    kind,
    title: cleanStr(raw.title, 28) || "小剧场黑板",
    tone: cleanTone(raw.tone, "primary"),
  };
  if (kind === "prop") {
    return {
      ...base,
      badge: cleanStr(raw.badge, 12) || "✨",
      headline: cleanStr(raw.headline, 28) || base.title,
      subline: cleanStr(raw.subline, 52),
    };
  }
  if (kind === "formula") {
    return {
      ...base,
      latex: cleanLatex(raw.latex || raw.formula, 160) || "y = f(x)",
      subline: cleanStr(raw.subline, 48),
    };
  }
  if (kind === "diagram") {
    const rawNodes = Array.isArray(raw.nodes) ? raw.nodes.slice(0, 4) : [];
    const nodes = rawNodes
      .map((n, i) => ({
        label: cleanStr(n?.label || n, 18) || `步骤 ${i + 1}`,
        sub: cleanStr(n?.sub || n?.detail, 26),
        tone: cleanTone(n?.tone, ["primary", "warn", "success", "secondary"][i % 4]),
      }))
      .filter((n) => n.label);
    return {
      ...base,
      nodes: nodes.length >= 2 ? nodes : [
        { label: "输入问题", sub: "发现核心矛盾", tone: "warn" },
        { label: "机制拆解", sub: "一步步化解难点", tone: "success" },
      ],
    };
  }
  const codeLines = String(raw.code || "").replace(/\r\n/g, "\n").trim().split("\n").slice(0, 7).map((l) => l.slice(0, 56));
  return {
    ...base,
    language: cleanStr(raw.language, 16) || "python",
    code: codeLines.join("\n") || "# 核心演示代码\nprint('Hello Anime!')",
  };
}

function normalizeAnimeTheaterProps(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  const backdrop = ANIME_BACKDROPS.includes(String(p.backdrop || "").trim())
    ? String(p.backdrop).trim()
    : "classroom";
  const imageUrl = typeof p.imageUrl === "string" && SAFE_IMG_URL_RE.test(p.imageUrl.trim())
    ? p.imageUrl.trim().slice(0, 300)
    : undefined;
  return {
    backdrop,
    ...(imageUrl ? { imageUrl } : {}),
    episodeTag: cleanStr(p.episodeTag, 20) || "动漫小剧场",
    senpaiName: cleanStr(p.senpaiName, 14) || "小映学姐",
    kohaiName: cleanStr(p.kohaiName, 14) || "小栈学弟",
    defaultBoard: normalizeAnimeBoard(p.defaultBoard),
  };
}

function cleanCinematicAccent(v) {
  const s = String(v || "").trim();
  return CINEMATIC_ACCENTS.includes(s) ? s : undefined;
}

function normalizeCinematicVisual(raw, sceneTitle) {
  const v = raw && typeof raw === "object" ? raw : {};
  const kind = CINEMATIC_KINDS.includes(String(v.kind || "").trim())
    ? String(v.kind).trim()
    : "bignumber";

  if (kind === "hook") {
    const object = CINEMATIC_OBJECTS.includes(String(v.object || "").trim())
      ? String(v.object).trim()
      : "orb";
    const faces = Array.isArray(v.faces)
      ? v.faces.slice(0, 6).map((f) => cleanStr(f, 8)).filter(Boolean)
      : undefined;
    return {
      kind: "hook",
      object,
      ...(faces && faces.length ? { faces } : {}),
      ...(v.glyph ? { glyph: cleanStr(v.glyph, 8) } : {}),
      ...(v.label ? { label: cleanStr(v.label, 36) } : {}),
    };
  }
  if (kind === "hero-art") {
    const callouts = (Array.isArray(v.callouts) ? v.callouts : [])
      .slice(0, 3)
      .map((c, i) => ({
        x: Math.round(clamp(c?.x, 14, 86, [28, 68, 50][i % 3])),
        y: Math.round(clamp(c?.y, 18, 78, [34, 48, 66][i % 3])),
        label: cleanStr(c?.label, 18) || `线索 ${i + 1}`,
        ...(c?.detail ? { detail: cleanStr(c.detail, 34) } : {}),
      }));
    return {
      kind: "hero-art",
      headline: cleanStr(v.headline, 24) || cleanStr(sceneTitle, 24) || "关键切面",
      ...(v.caption ? { caption: cleanStr(v.caption, 48) } : {}),
      ...(v.tag ? { tag: cleanStr(v.tag, 22) } : {}),
      ...(callouts.length ? { callouts } : {}),
    };
  }
  if (kind === "balance") {
    const leftRaw = v.left && typeof v.left === "object" ? v.left : {};
    const rightRaw = v.right && typeof v.right === "object" ? v.right : {};
    return {
      kind: "balance",
      left: {
        label: cleanStr(leftRaw.label, 18) || "表象与代价",
        ...(leftRaw.value ? { value: cleanStr(leftRaw.value, 14) } : {}),
        ...(leftRaw.sub ? { sub: cleanStr(leftRaw.sub, 30) } : {}),
      },
      right: {
        label: cleanStr(rightRaw.label, 18) || "重构与转机",
        ...(rightRaw.value ? { value: cleanStr(rightRaw.value, 14) } : {}),
        ...(rightRaw.sub ? { sub: cleanStr(rightRaw.sub, 30) } : {}),
      },
      ...(v.fulcrum ? { fulcrum: cleanStr(v.fulcrum, 22) } : {}),
      initialTilt: Number(clamp(v.initialTilt, -1, 1, -0.75).toFixed(2)),
    };
  }
  if (kind === "kinetic") {
    const lines = (Array.isArray(v.lines) ? v.lines : [])
      .slice(0, 4)
      .map((ln, i) => {
        const text = cleanStr(typeof ln === "string" ? ln : ln?.text, 24);
        if (!text) return null;
        const accent = cleanCinematicAccent(ln?.accent);
        return {
          text,
          ...(ln?.highlight ? { highlight: cleanStr(ln.highlight, 12) } : {}),
          ...(accent ? { accent } : i === 0 ? {} : { accent: "red" }),
        };
      })
      .filter(Boolean);
    return {
      kind: "kinetic",
      ...(v.kicker ? { kicker: cleanStr(v.kicker, 24) } : {}),
      lines: lines.length ? lines : [{ text: cleanStr(sceneTitle, 20) || "直击本质", accent: "gold" }],
    };
  }
  if (kind === "timeline") {
    const events = (Array.isArray(v.events) ? v.events : [])
      .slice(0, 5)
      .map((e, i) => ({
        year: cleanStr(e?.year, 14) || `阶段 ${i + 1}`,
        label: cleanStr(e?.label, 18) || `节点 ${i + 1}`,
        ...(e?.sub ? { sub: cleanStr(e.sub, 24) } : {}),
      }));
    return {
      kind: "timeline",
      events: events.length >= 2 ? events : [
        { year: "起源", label: "问题诞生", sub: "最初的直觉探索" },
        { year: "突破", label: "核心建立", sub: "现代理论成形" },
      ],
    };
  }
  if (kind === "compare") {
    const items = (Array.isArray(v.items) ? v.items : [])
      .slice(0, 3)
      .map((it, i) => {
        const accent = cleanCinematicAccent(it?.accent);
        return {
          label: cleanStr(it?.label, 18) || `方案 ${i + 1}`,
          value: cleanStr(it?.value, 16) || "-",
          ...(it?.sub ? { sub: cleanStr(it.sub, 36) } : {}),
          ...(accent ? { accent } : {}),
        };
      });
    return {
      kind: "compare",
      items: items.length >= 2 ? items : [
        { label: "直觉方案", value: "O(N)", sub: "简单但存在瓶颈", accent: "red" },
        { label: "核心方案", value: "O(log N)", sub: "结构化突破边界", accent: "gold" },
      ],
      ...(v.verdict ? { verdict: cleanStr(v.verdict, 36) } : {}),
    };
  }
  if (kind === "tree") {
    const rawNodes = (Array.isArray(v.nodes) ? v.nodes : []).slice(0, 18);
    const seen = new Set();
    const nodes = [];
    rawNodes.forEach((n, i) => {
      const id = cleanStr(n?.id, 18) || `n${i + 1}`;
      if (seen.has(id)) return;
      seen.add(id);
      const accent = cleanCinematicAccent(n?.accent);
      nodes.push({
        id,
        label: cleanStr(n?.label, 18) || id,
        ...(n?.parent ? { parent: cleanStr(n.parent, 18) } : {}),
        ...(accent ? { accent } : {}),
      });
    });
    const validIds = new Set(nodes.map((n) => n.id));
    nodes.forEach((n, i) => {
      if (i === 0 || !n.parent || !validIds.has(n.parent) || n.parent === n.id) {
        delete n.parent;
      }
    });
    if (nodes.length < 3) {
      return {
        kind: "tree",
        nodes: [
          { id: "r", label: "起点" },
          { id: "a", label: "分支 A", parent: "r", accent: "gold" },
          { id: "b", label: "分支 B", parent: "r", accent: "red" },
        ],
        ...(v.note ? { note: cleanStr(v.note, 42) } : {}),
      };
    }
    return {
      kind: "tree",
      nodes,
      ...(v.note ? { note: cleanStr(v.note, 42) } : {}),
    };
  }
  if (kind === "bars") {
    const bars = (Array.isArray(v.bars) ? v.bars : [])
      .slice(0, 9)
      .map((b, i) => ({
        label: cleanStr(b?.label, 14) || `项 ${i + 1}`,
        value: Math.max(0, Number(b?.value) || 0),
        ...(b?.display ? { display: cleanStr(b.display, 14) } : {}),
      }));
    return {
      kind: "bars",
      ...(v.title ? { title: cleanStr(v.title, 34) } : {}),
      bars: bars.length >= 2 ? bars : [
        { label: "样本 A", value: 35, display: "35%" },
        { label: "样本 B", value: 65, display: "65%" },
      ],
      curve: Boolean(v.curve),
      ...(v.unit ? { unit: cleanStr(v.unit, 8) } : {}),
    };
  }
  if (kind === "quote") {
    const keywords = Array.isArray(v.keywords)
      ? v.keywords.slice(0, 4).map((k) => cleanStr(k, 16)).filter(Boolean)
      : undefined;
    return {
      kind: "quote",
      text: cleanStr(v.text, 96) || cleanStr(sceneTitle, 60) || "秩序隐藏在混沌之下。",
      author: cleanStr(v.author, 32) || "经典论述",
      ...(keywords && keywords.length ? { keywords } : {}),
    };
  }
  if (kind === "list") {
    const items = (Array.isArray(v.items) ? v.items : [])
      .slice(0, 5)
      .map((it, i) => ({
        title: cleanStr(it?.title || it, 26) || `原则 ${i + 1}`,
        ...(it?.detail ? { detail: cleanStr(it.detail, 46) } : {}),
      }));
    return {
      kind: "list",
      items: items.length >= 2 ? items : [
        { title: "第一原则", detail: "定义问题的核心边界" },
        { title: "第二原则", detail: "构建可验证的推导闭环" },
      ],
    };
  }
  if (kind === "flow") {
    const nodes = (Array.isArray(v.nodes) ? v.nodes : [])
      .slice(0, 5)
      .map((n, i) => ({
        label: cleanStr(n?.label || n, 16) || `环节 ${i + 1}`,
        ...(n?.sub ? { sub: cleanStr(n.sub, 24) } : {}),
      }));
    return {
      kind: "flow",
      nodes: nodes.length >= 2 ? nodes : [
        { label: "输入", sub: "原始状态" },
        { label: "核心转换", sub: "关键机制" },
        { label: "输出", sub: "确定结果" },
      ],
    };
  }
  if (kind === "sequence") {
    const a0 = cleanStr(Array.isArray(v.actors) ? v.actors[0] : "", 16) || "发送端";
    const a1 = cleanStr(Array.isArray(v.actors) ? v.actors[1] : "", 16) || "接收端";
    const messages = (Array.isArray(v.messages) ? v.messages : [])
      .slice(0, 5)
      .map((m, i) => ({
        from: Number(m?.from) === 1 ? 1 : 0,
        label: cleanStr(m?.label, 24) || `消息 ${i + 1}`,
        ...(m?.sub ? { sub: cleanStr(m.sub, 30) } : {}),
      }));
    return {
      kind: "sequence",
      actors: [a0, a1],
      messages: messages.length >= 2 ? messages : [
        { from: 0, label: "请求", sub: "发起通信" },
        { from: 1, label: "响应", sub: "确认并返回" },
      ],
    };
  }
  if (kind === "formula") {
    const terms = (Array.isArray(v.terms) ? v.terms : [])
      .slice(0, 4)
      .map((t) => ({
        tex: cleanLatex(t?.tex || t?.sym, 48) || "x",
        meaning: cleanStr(t?.meaning, 32) || "关键项",
      }));
    return {
      kind: "formula",
      latex: cleanLatex(v.latex || v.formula, 180) || "P(A) = \\frac{k}{n}",
      ...(v.caption ? { caption: cleanStr(v.caption, 42) } : {}),
      ...(terms.length ? { terms } : {}),
    };
  }
  if (kind === "code") {
    const lines = String(v.code || "")
      .replace(/\r\n/g, "\n")
      .trim()
      .split("\n")
      .slice(0, 10)
      .map((l) => l.slice(0, 64));
    return {
      kind: "code",
      language: cleanStr(v.language, 16) || "python",
      code: lines.join("\n") || "# Core Mechanism\ndef solve(x):\n    return x",
      ...(v.note ? { note: cleanStr(v.note, 42) } : {}),
    };
  }
  if (kind === "title") {
    const references = Array.isArray(v.references)
      ? v.references.slice(0, 8).map((r) => cleanStr(r, 44)).filter(Boolean)
      : undefined;
    return {
      kind: "title",
      title: cleanStr(v.title, 24) || cleanStr(sceneTitle, 24) || "知识的形状",
      ...(v.latin ? { latin: cleanStr(v.latin, 52) } : {}),
      ...(v.tagline ? { tagline: cleanStr(v.tagline, 38) } : {}),
      credit: cleanStr(v.credit, 24) || "栈知映 出品",
      ...(references && references.length ? { references } : {}),
    };
  }
  return {
    kind: "bignumber",
    value: cleanStr(v.value, 18) || "100%",
    label: cleanStr(v.label, 26) || cleanStr(sceneTitle, 26) || "关键量级",
    ...(v.sub ? { sub: cleanStr(v.sub, 38) } : {}),
  };
}

function normalizeStoryCard(raw) {
  if (!raw || typeof raw !== "object") return null;
  const kind = String(raw.kind || "").trim();
  if (!STORY_CARD_KINDS.includes(kind)) return null;
  if (kind === "counter-stamp") {
    return {
      kind,
      ...(raw.kicker ? { kicker: cleanStr(raw.kicker, 18) } : {}),
      number: cleanStr(raw.number, 16) || "50",
      ...(raw.sub ? { sub: cleanStr(raw.sub, 30) } : {}),
      ...(raw.multiplier ? { multiplier: cleanStr(raw.multiplier, 10) } : {}),
      ...(raw.stamp ? { stamp: cleanStr(raw.stamp, 14) } : {}),
      stampTone: raw.stampTone === "gold" ? "gold" : "red",
    };
  }
  if (kind === "dilemma") {
    const l = raw.leftBtn && typeof raw.leftBtn === "object" ? raw.leftBtn : {};
    const r = raw.rightBtn && typeof raw.rightBtn === "object" ? raw.rightBtn : {};
    return {
      kind,
      ...(raw.kicker ? { kicker: cleanStr(raw.kicker, 18) } : {}),
      question: cleanStr(raw.question, 34) || "换成你，怎么选？",
      leftBtn: { label: cleanStr(l.label, 12) || "行动", ...(l.sub ? { sub: cleanStr(l.sub, 18) } : {}) },
      rightBtn: { label: cleanStr(r.label, 12) || "观望", ...(r.sub ? { sub: cleanStr(r.sub, 18) } : {}) },
      highlight: ["left", "right", "none"].includes(raw.highlight) ? raw.highlight : "none",
    };
  }
  if (kind === "tech-card") {
    return {
      kind,
      ...(raw.era ? { era: cleanStr(raw.era, 18) } : {}),
      headline: cleanStr(raw.headline, 18) || "核心机制",
      ...(raw.sub ? { sub: cleanStr(raw.sub, 28) } : {}),
      cardTag: cleanStr(raw.cardTag, 24) || "SYSTEM · RELEASE",
      cardTitle: cleanStr(raw.cardTitle, 20) || "新规则 v1.0",
      status: cleanStr(raw.status, 24) || "灰度测试中…",
      progress: Math.round(clamp(raw.progress, 5, 100, 48)),
      ...(raw.metricLabel ? { metricLabel: cleanStr(raw.metricLabel, 14) } : {}),
      ...(raw.metricValue ? { metricValue: cleanStr(raw.metricValue, 16) } : {}),
    };
  }
  if (kind === "scroll-quote") {
    const vLines = (Array.isArray(raw.verticalLines) ? raw.verticalLines : [])
      .slice(0, 4)
      .map((s) => cleanStr(s, 14))
      .filter(Boolean);
    return {
      kind,
      leftTitle: cleanStr(raw.leftTitle, 18) || "关键转折",
      ...(raw.leftAccent ? { leftAccent: cleanStr(raw.leftAccent, 14) } : {}),
      ...(raw.leftSub ? { leftSub: cleanStr(raw.leftSub, 34) } : {}),
      sourceTitle: cleanStr(raw.sourceTitle, 24) || "原典摘录",
      verticalLines: vLines.length ? vLines : ["原典有载", "以明不欺"],
    };
  }
  if (kind === "stack-cards") {
    const items = (Array.isArray(raw.items) ? raw.items : [])
      .slice(0, 4)
      .map((it, i) => ({
        title: cleanStr(it?.title, 18) || `规则 ${i + 1}`,
        detail: cleanStr(it?.detail, 32) || "",
        accent: it?.accent === "red" ? "red" : "gold",
      }));
    return {
      kind,
      items: items.length ? items : [{ title: "核心条款", detail: "打破原有僵局", accent: "gold" }],
      revealCount: Math.round(clamp(raw.revealCount, 1, Math.max(1, items.length), Math.max(1, items.length))),
      ...(raw.stamp ? { stamp: cleanStr(raw.stamp, 14) } : {}),
    };
  }
  if (kind === "morph-word") {
    return {
      kind,
      ...(raw.fromWord ? { fromWord: cleanStr(raw.fromWord, 8) } : {}),
      toWord: cleanStr(raw.toWord, 12) || "破局",
      ...(raw.kicker ? { kicker: cleanStr(raw.kicker, 20) } : {}),
      ...(raw.sub ? { sub: cleanStr(raw.sub, 34) } : {}),
      tone: raw.tone === "red" ? "red" : "gold",
    };
  }
  if (kind === "hockey-curve") {
    const ms = Array.isArray(raw.milestones) ? raw.milestones.slice(0, 3).map((x) => cleanStr(x, 12)) : [];
    return {
      kind,
      headline: cleanStr(raw.headline, 22) || "拐点出现",
      ...(raw.badge ? { badge: cleanStr(raw.badge, 18) } : {}),
      ...(raw.badgeSub ? { badgeSub: cleanStr(raw.badgeSub, 26) } : {}),
      milestones: [ms[0] || "起点", ms[1] || "拐点", ms[2] || "爆发"],
      progress: Number(clamp(raw.progress, 0.2, 1, 1).toFixed(2)),
    };
  }
  if (kind === "step-arc") {
    const steps = (Array.isArray(raw.steps) ? raw.steps : [])
      .slice(0, 3)
      .map((st, i) => ({
        title: cleanStr(st?.title || st, 16) || `步骤 ${i + 1}`,
        ...(st?.detail ? { detail: cleanStr(st.detail, 20) } : {}),
      }));
    return {
      kind,
      headline: cleanStr(raw.headline, 20) || "隐藏伏笔",
      ...(raw.sub ? { sub: cleanStr(raw.sub, 24) } : {}),
      steps: steps.length ? steps : [{ title: "第一步", detail: "试探底线" }],
      revealCount: Math.round(clamp(raw.revealCount, 1, Math.max(1, steps.length), Math.max(1, steps.length))),
      ...(raw.arcFrom ? { arcFrom: cleanStr(raw.arcFrom, 8) } : {}),
      ...(raw.arcTo ? { arcTo: cleanStr(raw.arcTo, 8) } : {}),
      ...(raw.highlightTag ? { highlightTag: cleanStr(raw.highlightTag, 16) } : {}),
    };
  }
  if (kind === "visual-counter") {
    const groups = (Array.isArray(raw.groups) ? raw.groups : [])
      .slice(0, 2)
      .map((g, i) => {
        const gImg = typeof g?.imageUrl === "string" && SAFE_IMG_URL_RE.test(g.imageUrl.trim())
          ? g.imageUrl.trim().slice(0, 300)
          : undefined;
        return {
          sprite: cleanStr(g?.sprite, 24).toLowerCase() || (i === 0 ? "chicken" : "rabbit"),
          label: cleanStr(g?.label, 14) || `第${i + 1}组`,
          count: Math.round(clamp(g?.count, 1, 10, 3)),
          ...(g?.badge ? { badge: cleanStr(g.badge, 14) } : {}),
          ...(gImg ? { imageUrl: gImg } : {}),
        };
      });
    const effect = ["none", "lift-legs", "group", "cross-out", "split"].includes(raw.actionEffect)
      ? raw.actionEffect
      : "none";
    return {
      kind,
      headline: cleanStr(raw.headline, 24) || "数一数，看清楚",
      ...(raw.sub ? { sub: cleanStr(raw.sub, 34) } : {}),
      groups: groups.length ? groups : [{ sprite: "apple", label: "小苹果", count: 4 }],
      actionEffect: effect,
      ...(raw.equation ? { equation: cleanStr(raw.equation, 32) } : {}),
      ...(raw.callout ? { callout: cleanStr(raw.callout, 34) } : {}),
    };
  }
  if (kind === "math-lab") {
    const mode = ["balance", "number-line", "steps"].includes(raw.mode) ? raw.mode : "steps";
    const steps = (Array.isArray(raw.steps) ? raw.steps : [])
      .slice(0, 4)
      .map((st, i) => ({
        expr: cleanStr(st?.expr || st, 32) || `第 ${i + 1} 步`,
        ...(st?.note ? { note: cleanStr(st.note, 26) } : {}),
        highlight: Boolean(st?.highlight),
      }));
    const mlImg = typeof raw.imageUrl === "string" && SAFE_IMG_URL_RE.test(raw.imageUrl.trim())
      ? raw.imageUrl.trim().slice(0, 300)
      : undefined;
    return {
      kind,
      mode,
      headline: cleanStr(raw.headline, 24) || "魔法推导",
      ...(raw.sub ? { sub: cleanStr(raw.sub, 32) } : {}),
      ...(steps.length ? { steps } : {}),
      ...(raw.leftLabel ? { leftLabel: cleanStr(raw.leftLabel, 14) } : {}),
      ...(raw.leftValue ? { leftValue: cleanStr(raw.leftValue, 14) } : {}),
      ...(raw.rightLabel ? { rightLabel: cleanStr(raw.rightLabel, 14) } : {}),
      ...(raw.rightValue ? { rightValue: cleanStr(raw.rightValue, 14) } : {}),
      ...(raw.tilt != null && Number.isFinite(Number(raw.tilt)) ? { tilt: Number(clamp(raw.tilt, -1, 1, 0).toFixed(2)) } : {}),
      ...(raw.answer ? { answer: cleanStr(raw.answer, 24) } : {}),
      ...(raw.sprite ? { sprite: cleanStr(raw.sprite, 24).toLowerCase() } : {}),
      ...(mlImg ? { imageUrl: mlImg } : {}),
    };
  }
  if (kind === "poem-recite") {
    const lines = (Array.isArray(raw.lines) ? raw.lines : [])
      .slice(0, 4)
      .map((l) => cleanStr(l, 26))
      .filter(Boolean);
    const fc = raw.focusChar && typeof raw.focusChar === "object" && raw.focusChar.char
      ? {
          char: cleanStr(raw.focusChar.char, 2),
          pinyin: cleanStr(raw.focusChar.pinyin, 16),
          meaning: cleanStr(raw.focusChar.meaning, 26),
        }
      : undefined;
    const imgUrl = typeof raw.imageUrl === "string" && SAFE_IMG_URL_RE.test(raw.imageUrl.trim())
      ? raw.imageUrl.trim().slice(0, 300)
      : undefined;
    return {
      kind,
      title: cleanStr(raw.title, 20) || "经典名篇",
      ...(raw.author ? { author: cleanStr(raw.author, 18) } : {}),
      lines: lines.length ? lines : ["书山有路勤为径", "学海无涯苦作舟"],
      ...(raw.highlightLine != null ? { highlightLine: Math.round(clamp(raw.highlightLine, 0, Math.max(0, lines.length - 1), 0)) } : {}),
      ...(fc && fc.char ? { focusChar: fc } : {}),
      ...(raw.sprite ? { sprite: cleanStr(raw.sprite, 24).toLowerCase() } : {}),
      ...(imgUrl ? { imageUrl: imgUrl } : {}),
      ...(raw.assetQuery ? { assetQuery: cleanStr(raw.assetQuery, 60) } : {}),
    };
  }
  if (kind === "phonics-blend") {
    const parts = (Array.isArray(raw.parts) ? raw.parts : [])
      .slice(0, 6)
      .map((p) => cleanStr(p, 10))
      .filter(Boolean);
    const imgUrl = typeof raw.imageUrl === "string" && SAFE_IMG_URL_RE.test(raw.imageUrl.trim())
      ? raw.imageUrl.trim().slice(0, 300)
      : undefined;
    return {
      kind,
      word: cleanStr(raw.word, 24) || "Apple",
      ...(raw.phonetic ? { phonetic: cleanStr(raw.phonetic, 24) } : {}),
      meaning: cleanStr(raw.meaning, 22) || "苹果",
      parts: parts.length ? parts : ["A", "pp", "le"],
      ...(raw.exampleSentence ? { exampleSentence: cleanStr(raw.exampleSentence, 64) } : {}),
      ...(raw.exampleZh ? { exampleZh: cleanStr(raw.exampleZh, 36) } : {}),
      ...(raw.sprite ? { sprite: cleanStr(raw.sprite, 24).toLowerCase() } : {}),
      ...(imgUrl ? { imageUrl: imgUrl } : {}),
      ...(raw.assetQuery ? { assetQuery: cleanStr(raw.assetQuery, 60) } : {}),
      ...(raw.repeatHint ? { repeatHint: cleanStr(raw.repeatHint, 22) } : {}),
    };
  }
  if (kind === "story-picture") {
    const imgUrl = typeof raw.imageUrl === "string" && SAFE_IMG_URL_RE.test(raw.imageUrl.trim())
      ? raw.imageUrl.trim().slice(0, 300)
      : undefined;
    const sceneAction = ["idle", "sail-arrows", "hop", "lift-legs", "sparkle"].includes(raw.sceneAction)
      ? raw.sceneAction
      : "idle";
    const badges = Array.isArray(raw.badges)
      ? raw.badges.slice(0, 3).map((b) => cleanStr(b, 14)).filter(Boolean)
      : undefined;
    return {
      kind,
      ...(raw.kicker ? { kicker: cleanStr(raw.kicker, 18) } : {}),
      headline: cleanStr(raw.headline, 26) || "故事场景",
      ...(raw.caption ? { caption: cleanStr(raw.caption, 42) } : {}),
      ...(raw.sprite ? { sprite: cleanStr(raw.sprite, 24).toLowerCase() } : {}),
      ...(raw.secondarySprite ? { secondarySprite: cleanStr(raw.secondarySprite, 24).toLowerCase() } : {}),
      sceneAction,
      ...(imgUrl ? { imageUrl: imgUrl } : {}),
      ...(raw.assetQuery ? { assetQuery: cleanStr(raw.assetQuery, 60) } : {}),
      ...(badges && badges.length ? { badges } : {}),
    };
  }
  if (kind === "quiz-countdown") {
    const options = (Array.isArray(raw.options) ? raw.options : [])
      .slice(0, 3)
      .map((o) => cleanStr(o, 22))
      .filter(Boolean);
    const safeOpts = options.length >= 2 ? options : ["选第一个", "选第二个"];
    return {
      kind,
      ...(raw.kicker ? { kicker: cleanStr(raw.kicker, 22) } : {}),
      question: cleanStr(raw.question, 38) || "小朋友猜一猜，答案是哪一个？",
      options: safeOpts,
      answerIndex: Math.round(clamp(raw.answerIndex, 0, safeOpts.length - 1, 0)),
      ...(raw.answerExplain ? { answerExplain: cleanStr(raw.answerExplain, 42) } : {}),
      ...(raw.sprite ? { sprite: cleanStr(raw.sprite, 24).toLowerCase() } : {}),
      countdownSec: 3,
    };
  }
  return {
    kind: "bumper",
    ...(raw.series ? { series: cleanStr(raw.series, 24) } : {}),
    title: cleanStr(raw.title, 20) || "核心命题",
    ...(raw.subtitle ? { subtitle: cleanStr(raw.subtitle, 30) } : {}),
  };
}

function normalizeStoryStageProps(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  const world = STORY_WORLDS.includes(String(p.world || "").trim()) ? String(p.world).trim() : "gate-crowd";
  const imageUrl = typeof p.imageUrl === "string" && SAFE_IMG_URL_RE.test(p.imageUrl.trim())
    ? p.imageUrl.trim().slice(0, 300)
    : undefined;
  return {
    world,
    ...(p.chapterTag ? { chapterTag: cleanStr(p.chapterTag, 24) } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(p.imagePrompt ? { imagePrompt: cleanStr(p.imagePrompt, 240) } : {}),
    ...(p.storybookArt ? { storybookArt: true } : {}),
    ...(p.assetQuery ? { assetQuery: cleanStr(p.assetQuery, 80) } : {}),
    ...(p.propLabel ? { propLabel: cleanStr(p.propLabel, 18) } : {}),
  };
}

function normalizeCustomCanvasProps(raw, sceneTitle) {
  const p = raw && typeof raw === "object" ? raw : {};
  const imageUrl = typeof p.imageUrl === "string" && SAFE_IMG_URL_RE.test(p.imageUrl.trim())
    ? p.imageUrl.trim().slice(0, 300)
    : undefined;
  const imagePrompt = cleanStr(p.imagePrompt, 260) || undefined;
  const code = typeof p.code === "string" ? p.code.trim().slice(0, 18000) : "";
  return {
    ...(p.era ? { era: cleanStr(p.era, 20) } : {}),
    ...(p.place ? { place: cleanStr(p.place, 34) } : {}),
    ...(p.source ? { source: cleanStr(p.source, 64) } : {}),
    ...(p.sourceZh ? { sourceZh: cleanStr(p.sourceZh, 44) } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(imagePrompt ? { imagePrompt } : {}),
    ...(p.visualSummary ? { visualSummary: cleanStr(p.visualSummary, 160) } : { visualSummary: cleanStr(sceneTitle, 60) }),
    code,
  };
}

function normalizeCinematicProps(raw, sceneTitle) {
  const p = raw && typeof raw === "object" ? raw : {};
  const imageUrl = typeof p.imageUrl === "string" && SAFE_IMG_URL_RE.test(p.imageUrl.trim())
    ? p.imageUrl.trim().slice(0, 300)
    : undefined;
  const imagePrompt = cleanStr(p.imagePrompt, 260) || undefined;
  return {
    ...(p.era ? { era: cleanStr(p.era, 18) } : {}),
    ...(p.place ? { place: cleanStr(p.place, 34) } : {}),
    ...(p.source ? { source: cleanStr(p.source, 64) } : {}),
    ...(p.sourceZh ? { sourceZh: cleanStr(p.sourceZh, 44) } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(imagePrompt ? { imagePrompt } : {}),
    visual: normalizeCinematicVisual(p.visual || p, sceneTitle),
  };
}

function defaultCinematicSfx(kind, beatIdx, totalBeats) {
  if (kind === "hook") return beatIdx === 0 ? "boom" : "shimmer";
  if (kind === "hero-art") return beatIdx === 0 ? "paper" : "shimmer";
  if (kind === "balance") return beatIdx === totalBeats - 1 ? "boom" : "whoosh";
  if (kind === "kinetic") return beatIdx === totalBeats - 1 ? "boom" : "tick";
  if (kind === "title") return "chime";
  if (kind === "timeline") return beatIdx === 0 ? "paper" : "tick";
  if (kind === "compare") return beatIdx === totalBeats - 1 ? "boom" : "tick";
  if (kind === "tree") return beatIdx === totalBeats - 1 ? "shimmer" : "tick";
  if (kind === "bars") return beatIdx === totalBeats - 1 ? "riser" : "tick";
  if (kind === "quote") return "chime";
  if (kind === "list") return beatIdx === 0 ? "paper" : "tick";
  if (kind === "flow") return beatIdx === 0 ? "whoosh" : "tick";
  if (kind === "sequence") return beatIdx === totalBeats - 1 ? "chime" : "whoosh";
  if (kind === "formula") return beatIdx === 0 ? "shimmer" : "chime";
  if (kind === "code") return "type";
  if (kind === "bignumber") return beatIdx === 0 ? "boom" : "shimmer";
  return "tick";
}

function cinematicItemCount(visual) {
  if (!visual) return 1;
  switch (visual.kind) {
    case "hero-art": return Math.max(1, (visual.callouts || []).length);
    case "balance": return 2;
    case "kinetic": return Math.max(1, (visual.lines || []).length);
    case "timeline": return visual.events.length;
    case "compare": return visual.items.length;
    case "bars": return visual.bars.length;
    case "list": return visual.items.length;
    case "flow": return visual.nodes.length;
    case "sequence": return visual.messages.length;
    case "code": return String(visual.code || "").split("\n").length;
    case "formula": return 1 + (visual.terms ? visual.terms.length : 0);
    case "tree": return Math.min(6, visual.nodes.length);
    default: return 1;
  }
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
  } else if (template === "visual-callout") {
    const maxStage = Math.max(1, ...props.elements.map((e) => e.stage || 1));
    out.revealStage = Math.round(clamp(a.revealStage, 1, maxStage, Math.min(maxStage, beatIdx + 1)));
    const elIds = new Set(props.elements.map((e) => e.id));
    if (Array.isArray(a.highlightIds)) {
      out.highlightIds = a.highlightIds.map(String).filter((id) => elIds.has(id));
    }
    const mvIds = new Set((props.movers || []).map((m) => m.id));
    if (Array.isArray(a.activeMovers)) {
      out.activeMovers = a.activeMovers.map(String).filter((id) => mvIds.has(id));
    }
    if (a.focusBox) {
      out.focusBox = normalizeFocusBox(a.focusBox);
    } else {
      out.focusBox = null;
    }
    if (a.calloutCard && typeof a.calloutCard === "object") {
      out.calloutCard = {
        title: cleanStr(a.calloutCard.title, 28) || "核心焦点",
        detail: cleanStr(a.calloutCard.detail, 90),
        ...(a.calloutCard.metric ? { metric: cleanStr(a.calloutCard.metric, 22) } : {}),
        tone: cleanTone(a.calloutCard.tone, "primary"),
      };
    }
  } else if (template === "anime-theater") {
    const spk = a.speaker === "senpai" || a.speaker === "kohai" ? a.speaker : beatIdx % 2 === 0 ? "kohai" : "senpai";
    out.speaker = spk;
    out.senpaiEmotion = ANIME_EMOTIONS.includes(a.senpaiEmotion) ? a.senpaiEmotion : spk === "senpai" ? "happy" : "thinking";
    out.kohaiEmotion = ANIME_EMOTIONS.includes(a.kohaiEmotion) ? a.kohaiEmotion : spk === "kohai" ? "confused" : "happy";
    out.mangaFx = ANIME_FX.includes(a.mangaFx) ? a.mangaFx : "none";
    out.sfx = ANIME_SFX.includes(a.sfx) ? a.sfx : beatIdx === 0 ? "pop" : "none";
    if (a.board !== undefined) {
      out.board = normalizeAnimeBoard(a.board);
    }
  } else if (template === "cinematic") {
    const v = props.visual;
    const totalItems = Math.max(1, cinematicItemCount(v));
    const defaultReveal = beatIdx >= totalBeats - 1
      ? totalItems
      : Math.min(totalItems, Math.max(1, Math.ceil(((beatIdx + 1) / Math.max(1, totalBeats)) * totalItems)));
    out.reveal = Math.round(clamp(a.reveal, 1, totalItems, defaultReveal));
    if (a.focus === null || a.focus === -1) out.focus = null;
    else if (a.focus != null) out.focus = Math.round(clamp(a.focus, 0, totalItems - 1, 0));
    if (v?.kind === "tree" && Array.isArray(a.path)) {
      const validIds = new Set(v.nodes.map((n) => n.id));
      const p = a.path.map(String).filter((id) => validIds.has(id));
      if (p.length) out.path = p;
    }
    if (Array.isArray(a.emphasis)) {
      const em = a.emphasis.slice(0, 4).map((w) => cleanStr(w, 16)).filter(Boolean);
      if (em.length) out.emphasis = em;
    }
    if (v?.kind === "balance" && a.tilt != null && Number.isFinite(Number(a.tilt))) {
      out.tilt = Number(clamp(a.tilt, -1, 1, 0).toFixed(2));
    }
    out.sfx = ANIME_SFX.includes(a.sfx) ? a.sfx : defaultCinematicSfx(v?.kind, beatIdx, totalBeats);
  } else if (template === "custom-canvas") {
    if (Array.isArray(a.emphasis)) {
      const em = a.emphasis.slice(0, 4).map((w) => cleanStr(w, 16)).filter(Boolean);
      if (em.length) out.emphasis = em;
    }
    out.sfx = ANIME_SFX.includes(a.sfx) ? a.sfx : beatIdx === 0 ? "boom" : beatIdx === totalBeats - 1 ? "shimmer" : "tick";
  } else if (template === "story-stage") {
    if (a.storyCard) out.storyCard = normalizeStoryCard(a.storyCard);
    if (a.blurBg !== undefined) out.blurBg = Boolean(a.blurBg);
    if (a.citation) out.citation = cleanStr(a.citation, 76);
    if (a.speakLang === "zh" || a.speakLang === "en") out.speakLang = a.speakLang;
    out.sfx = ANIME_SFX.includes(a.sfx)
      ? a.sfx
      : out.storyCard?.kind === "counter-stamp" || out.storyCard?.kind === "morph-word"
        ? "boom"
        : out.storyCard?.kind === "scroll-quote" || out.storyCard?.kind === "poem-recite"
          ? "paper"
          : out.storyCard?.kind === "dilemma" || out.storyCard?.kind === "visual-counter" || out.storyCard?.kind === "quiz-countdown"
            ? "pop"
            : out.storyCard?.kind === "phonics-blend"
              ? "chime"
              : "tick";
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
  else if (template === "visual-callout") props = normalizeVisualCalloutProps(rawScene.props, title);
  else if (template === "anime-theater") props = normalizeAnimeTheaterProps(rawScene.props);
  else if (template === "cinematic") props = normalizeCinematicProps(rawScene.props, title);
  else if (template === "custom-canvas") props = normalizeCustomCanvasProps(rawScene.props, title);
  else if (template === "story-stage") props = normalizeStoryStageProps(rawScene.props);
  else props = normalizeCompareCardsProps(rawScene.props);

  const rawBeats = Array.isArray(rawScene.beats) ? rawScene.beats : [];
  const beats = [];
  let firstRawText = "";
  const isCinematicTitle = template === "cinematic" && props.visual?.kind === "title";
  rawBeats.slice(0, 5).forEach((b, bi) => {
    if (!b || typeof b !== "object") return;
    const rawText = cleanStr(b.narration || b.text || b.caption || b.subtitle || b.line, 90);
    if (!rawText && !isCinematicTitle) return;
    if (!firstRawText && rawText) firstRawText = rawText;
    if (rawText && GREETING_RE.test(rawText) && rawBeats.length > 1) {
      errors.push(`scenes[${sceneIdx}].beats[${bi}] 命中套话已过滤`);
      return;
    }
    const mergedAction = b.speaker && (!b.action || !b.action.speaker)
      ? { ...(b.action || {}), speaker: b.speaker }
      : b.action;
    const action = normalizeBeatAction(template, mergedAction, props, beats.length, rawBeats.length);
    const defaultFrames = template === "cinematic" || template === "custom-canvas"
      ? estimateCinematicBeatFrames(rawText, fps, isCinematicTitle)
      : estimateBeatFrames(rawText, fps);
    const beat = {
      id: cleanStr(b.id, 36) || `s${sceneIdx + 1}-b${beats.length + 1}`,
      narration: rawText,
      durationFrames: defaultFrames,
      ...(action.speaker ? { speaker: action.speaker } : {}),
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
    const fallbackNarr = isCinematicTitle
      ? ""
      : firstRawText || (template === "cinematic" ? title : `来看这一幕的核心内容：${title}。`);
    beats.push({
      id: `s${sceneIdx + 1}-b1`,
      narration: fallbackNarr,
      durationFrames: template === "cinematic" || template === "custom-canvas"
        ? estimateCinematicBeatFrames(fallbackNarr, fps, isCinematicTitle)
        : estimateBeatFrames(fallbackNarr, fps),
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

function normalizeVibeStyle(raw, styleMode) {
  const s = String(raw || "").trim();
  if (VIBE_STYLES.includes(s)) return s;
  return styleMode === "cinematic" ? "obsidian-gold" : undefined;
}

function normalizeBgm(rawBgm, styleMode, vibeStyle) {
  if (rawBgm === null) return null;
  if (rawBgm && typeof rawBgm === "object" && BGM_MOODS.includes(String(rawBgm.mood || "").trim())) {
    return {
      mood: String(rawBgm.mood).trim(),
      volume: Number(clamp(rawBgm.volume, 0.08, 0.7, 0.36).toFixed(2)),
    };
  }
  if (styleMode === "cinematic") {
    return { mood: VIBE_STYLE_DEFAULT_BGM[vibeStyle] || "mystery", volume: 0.36 };
  }
  return undefined;
}

function validateMotionLesson(raw, meta = {}) {
  const errors = [];
  const fps = MOTION_FPS;
  const rawScenes = Array.isArray(raw?.scenes) ? raw.scenes : Array.isArray(raw) ? raw : [];
  const scenes = [];
  rawScenes.slice(0, 8).forEach((sc, i) => {
    const r = validateMotionScene(sc, i, fps);
    errors.push(...r.errors);
    if (r.scene) scenes.push(r.scene);
  });
  const inferredMode = ["story", "director", "cinematic", "anime", "tech"].includes(String(meta.styleMode || raw?.styleMode || "").trim())
    ? String(meta.styleMode || raw?.styleMode).trim()
    : scenes.length && scenes.some((s) => s.template === "story-stage")
      ? "story"
      : scenes.length && scenes.some((s) => s.template === "custom-canvas")
        ? "director"
        : scenes.length && scenes.every((s) => s.template === "cinematic")
          ? "cinematic"
          : undefined;
  const isFilmMode = inferredMode === "story" || inferredMode === "cinematic" || inferredMode === "director";
  const vibeStyle = normalizeVibeStyle(meta.vibeStyle || raw?.vibeStyle, isFilmMode ? "cinematic" : inferredMode);
  const bgm = normalizeBgm(meta.bgm !== undefined ? meta.bgm : raw?.bgm, isFilmMode ? "cinematic" : inferredMode, vibeStyle);
  const rawSources = Array.isArray(meta.sources) ? meta.sources : Array.isArray(raw?.sources) ? raw.sources : [];
  const sources = rawSources
    .slice(0, 6)
    .map((s) => ({
      title: cleanStr(s?.title, 80),
      ...(typeof s?.url === "string" && /^https?:\/\//i.test(s.url) ? { url: s.url.slice(0, 260) } : {}),
      ...(s?.site ? { site: cleanStr(s.site, 32) } : {}),
    }))
    .filter((s) => s.title);
  const subject = K12_SUBJECTS.includes(String(meta.subject || raw?.subject || "").trim())
    ? String(meta.subject || raw?.subject).trim()
    : undefined;
  const grade = K12_GRADES.includes(String(meta.grade || raw?.grade || "").trim())
    ? String(meta.grade || raw?.grade).trim()
    : undefined;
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
      ...(inferredMode ? { styleMode: inferredMode } : {}),
      ...(subject ? { subject } : {}),
      ...(grade ? { grade } : {}),
      ...(vibeStyle ? { vibeStyle } : {}),
      ...(bgm !== undefined ? { bgm } : {}),
      ...(sources.length ? { sources } : {}),
      scenes,
    },
    errors,
  };
}

// ── DeepSeek 上下文缓存友好型编排 Prompt（严格遵循「静态规范全进 system，同片共享上下文放 user 前缀，单幕变量放 user 末尾」）──

const STORY_OUTLINE_SYSTEM = `你是千万播放量抖音「Vibe 知识大赏」爆款故事片导演（代表作风格：《商鞅立木》——暖暗古风/都市剪影舞台 + 极快节奏的现代UI隐喻卡/倾斜红章/二选一抉择弹窗/竖排典籍原文/信任曲线/巨字反转 + 句句有出处的口播）。只输出合法 JSON，不要 Markdown 围栏。

请把用户选题编排为 **5 幕紧凑爆款故事片大纲**（全部使用 template: "story-stage"，每幕选最契合的场景剪影 world）：

可选 7 大电影剪影世界（world 逐字一致）：
- "gate-crowd"（古城门与围观人群：历史事件/社会博弈/群体心理）
- "hall-pillars"（红柱格子窗殿堂：立法/决策/思想交锋/宫廷会议）
- "desert-army"（大漠落日与旌旗大军：战争/变法成效/宏大历史竞争）
- "night-inn"（月夜客栈与孤身行者：命运反转/逃亡/低谷时刻/深夜顿悟）
- "candle-dark"（漆黑孤烛：历史评说/哲学余韵/发人深省尾声）
- "city-skyline"（现代都市与流光高架：经济/互联网/AI/当代社会）
- "cosmos-grid"（深邃星轨与几何空间：数学/物理/算法/科学原理）

严格输出 JSON：
{"category":"学科分类(6字内)","vibeStyle":"gufeng|ink-paper|qinghua|dunhuang|scroll|pixel|farm|rpg|cards|isotype|clay|variety|journal|memphis|sketch","bgm":{"mood":"guzheng|playful|chiptune|mystery|wonder|tension|calm"},"scenes":[{"kicker":"01 · 开场钩子","chapterTag":"01 钩子 · HOOK","title":"有戏剧冲突的幕标题(16字内)","template":"story-stage","world":"7选1","propLabel":"可选道具标尺(如 三丈≈7米，不需要则留空)","goal":"这一幕的核心剧情反转、视觉隐喻与真实出处(1-2句)"}]}

《商鞅立木》级爆款 5 幕结构铁律：
- 第 1 幕（开场 15 秒钩子）：先抛极具反差感的数字/赏金/荒诞现象 + 现代概念类比（如“灰度测试 v1.0”）+ 结尾丢出**二选一抉择问题**（「换成你，你选A还是选B？」）直接钉住观众！
- 第 2 幕（为什么会这样）：拆解背后狠辣的规则/逻辑 + 配原典/经典原话实锤，讲清核心矛盾。
- 第 3 幕（关键反转与冷启动）：事件引爆、结果兑现或急转直下，拉出指数曲线或巨字蜕变（如「信 → 怕」）。
- 第 4 幕（更深一层的伏笔/真相）：揭示常人不知道的隐藏来源、反噬代价或历史/现实对照。
- 第 5 幕（哲思回响与片尾回调）：先用一句厚重的历史/经典评说拉升格局，最后**再次回调第 1 幕的二选一问题**收束全片！`;

const STORY_SCENE_SYSTEM = `你是《商鞅立木》同款抖音爆款知识短片分镜师。每一拍（2-3秒）都必须给出一个视觉强冲击组件（storyCard），口播像真人快节奏讲故事，严禁空洞套话，并尽可能在 citation 里标注真实文献或事实出处。只输出合法 JSON，不要 Markdown 围栏。

每一拍 action.storyCard 可选 9 种高密度视觉组件（每拍尽量换一种，绝不要留空！）：
1. "counter-stamp"（大数字滚动+倍数+斜盖红印章）：{"kind":"counter-stamp","kicker":"赏金/数据标签","number":"50 金","multiplier":"×5","sub":"简短说明","stamp":"没人动","stampTone":"red"}
2. "tech-card"（现代UI灰度测试/发布进度卡，制造古今/抽象反差！）：{"kind":"tech-card","era":"公元前 359 年","headline":"商鞅","sub":"两千三百年前","cardTag":"QIN · LAW RELEASE","cardTitle":"新法 v1.0","status":"灰度测试中…","progress":65,"metricLabel":"测试项","metricValue":"信任"}
3. "dilemma"（二选一抉择弹窗，第1幕结尾与第5幕结尾必用！）：{"kind":"dilemma","kicker":"换你站在现场","question":"五十金摆在眼前，你搬不搬？","leftBtn":{"label":"搬","sub":"拿走五十金"},"rightBtn":{"label":"不搬","sub":"怕是骗局"},"highlight":"none"}
4. "scroll-quote"（左侧狠话+右侧宣纸竖排典籍原话）：{"kind":"scroll-quote","leftTitle":"太狠 · 太新","leftAccent":"怕没人信","sourceTitle":"《史记·商君列传》","verticalLines":["令既具","未布","恐民之不信"]}
5. "stack-cards"（左侧堆叠规则/论据卡+可选红印章）：{"kind":"stack-cards","items":[{"title":"条文1(10字内)","detail":"一句话后果(18字内)","accent":"gold"},{"title":"条文2","detail":"一句话后果","accent":"red"}],"revealCount":2,"stamp":"可选红章"}
6. "morph-word"（巨字蜕变或猩红冲击屏）：{"kind":"morph-word","fromWord":"信","toWord":"怕","kicker":"可选上标","sub":"一句话点破本质","tone":"red"}
7. "hockey-curve"（指数拐点曲线）：{"kind":"hockey-curve","headline":"官府说话算话","badge":"信任冷启动","badgeSub":"史上最便宜的一次","milestones":["十金","五十金·有人搬","兑现"],"progress":1}
8. "step-arc"（编号三步+跃迁弧线）：{"kind":"step-arc","headline":"吴起 · 守西河","sub":"早于商鞅","steps":[{"title":"搬车辕","detail":"赏上等田宅"},{"title":"再试一轮","detail":"提信任"},{"title":"下令攻亭","detail":"一朝拿下"}],"revealCount":3,"arcFrom":"魏","arcTo":"秦","highlightTag":"立信 → 听令"}
9. "bumper"（黑幕章节/片尾卡）：{"kind":"bumper","series":"深度知识 · 第 1 期","title":"片名","subtitle":"一句话余韵"}

严格输出单幕 JSON 结构（每幕 3-4 个快节奏节拍！）：
{"id":"sN","template":"story-stage","kicker":"...","title":"...","transition":"fade","props":{"world":"...","chapterTag":"...","propLabel":"可选"},"beats":[{"id":"sN-b1","narration":"极快节奏、口语化、有张力的旁白(12-30字，绝不说『大家好』『今天学习』)","action":{"blurBg":false,"citation":"真实史料/典籍/数据出处(可选，35字内)","sfx":"boom|pop|paper|tick|whoosh|shimmer|chime|riser","storyCard":{...}}}]}

爆款节奏铁律：
1. 每一拍都必须配一个具体、数据饱满的 storyCard，绝不能留空！相邻拍之间要有视觉递进。
2. 每句 narration 严格 12-30 字，像顶级播客/抖音百万赞解说员现场脱口而出，句句有钩子！`;

const SPRITE_ID_HINT = "chicken|rabbit|goose|straw-boat|arrow|zhuge|cat|dog|frog|panda|bird|fish|bee|apple|banana|orange|strawberry|pear|moon|mountain|lantern|scroll-book|tree|bridge|candy|coin|block|sun|rainbow|rocket|trophy|star";

const CHINESE_OUTLINE_SYSTEM = `你是少儿语文东方美学绘本动画导演（专攻 3-12 岁古诗、成语典故、历史故事）。绝不照搬理工或商战套路！用温情、画面感与书卷气带孩子入画赏析。只输出合法 JSON，不要 Markdown 围栏。

请编排为 **5 幕东方绘本故事大纲**（全部 template: "story-stage"）：
可选剪影 world："gate-crowd" | "hall-pillars" | "desert-army" | "night-inn" | "candle-dark" | "city-skyline" | "cosmos-grid"

严格输出 JSON：
{"category":"少儿语文(6字内)","vibeStyle":"gufeng|ink-paper|qinghua|dunhuang|scroll","bgm":{"mood":"guzheng|calm"},"scenes":[{"kicker":"01 · 入画","chapterTag":"01 · 意境入画","title":"诗意幕标题(16字内)","template":"story-stage","world":"7选1","assetQuery":"可选英文/中文插画检索词(如 Zhuge Liang straw boat mist river)","goal":"本幕的画面意境、故事发展、经典原句与识字重点(1-2句)"}]}

语文专属 5 幕结构（严禁每幕都用二选一弹窗或软件发布灰度卡！）：
- 第 1 幕（意境入画·人物/场景登场）：用绘本插画画面带孩子走进故事现场（如江雾草船、白鹅戏水、床前明月），引出悬念。
- 第 2 幕（故事铺陈·典故原典）：展开冲突或诗句前两句，配合竖排宣纸原典引用与真实出处。
- 第 3 幕（原文精读·田字格识字）：逐句朗诵原诗/名句，并在田字格里放大讲解 1 个关键汉字的读音、字形和意思。
- 第 4 幕（智慧转折·妙计揭晓）：展现主人公如何巧妙破局或古诗后两句的意境升华，图文并茂。
- 第 5 幕（诗意余韵·朗诵回响）：总结道理与文化底蕴，留下一句朗朗上口的金句收尾。`;

const CHINESE_SCENE_SYSTEM = `你是少儿语文东方绘本分镜师。每一拍（2-3秒）必须配一个有画面、有文化味的 storyCard！拒绝冰冷纯文字框，优先使用 story-picture（带动画精灵与插画）和 poem-recite（古诗高亮+田字格拼音识字），并标注真实典籍 citation。只输出合法 JSON，不要 Markdown 围栏。

可用 sprite 图标库（32选1）：${SPRITE_ID_HINT}

语文推荐 storyCard 组件：
1. "story-picture"（绘本主角动画插画卡，主推！）：{"kind":"story-picture","kicker":"情境入画","headline":"大雾锁江，草船出发","caption":"一千多条草人迎着箭雨驶向北岸","sprite":"straw-boat","secondarySprite":"zhuge","sceneAction":"sail-arrows","assetQuery":"Three Kingdoms straw boat arrows fog","badges":["三国演义","智取十万箭"]}
2. "poem-recite"（原文逐句点亮 + 田字格生字拼音卡，第3/5幕必用！）：{"kind":"poem-recite","title":"草船借箭 / 静夜思","author":"罗贯中 / 李白","lines":["大雾漫天江水寒","草船借箭巧周旋"],"highlightLine":0,"focusChar":{"char":"箭","pinyin":"jiàn","meaning":"竹字头，古人用竹木做箭矢"},"sprite":"arrow"}
3. "scroll-quote"（竖排宣纸典籍原话）：{"kind":"scroll-quote","leftTitle":"临危不乱","leftAccent":"三天造十万箭","sourceTitle":"《三国演义》","verticalLines":["雾重江深","擂鼓呐喊","满载而归"]}
4. "step-arc"（故事推进三步弧线）：{"kind":"step-arc","headline":"借箭三步曲","steps":[{"title":"备船扎草","detail":"二十只船蒙青布"},{"title":"乘雾擂鼓","detail":"假装攻营诱敌射箭"},{"title":"顺风返航","detail":"十万羽箭稳稳到手"}],"revealCount":3,"arcFrom":"借","arcTo":"赢","highlightTag":"以智取胜"}
5. "morph-word"（核心汉字/哲理蜕变）：{"kind":"morph-word","fromWord":"疑","toWord":"信","kicker":"以小见大","sub":"真正的智慧在于顺势借力","tone":"gold"}
6. "quiz-countdown"（小朋友猜一猜 3-2-1 倒计时互动拍，建议第2或第3幕安排 1 拍！）：{"kind":"quiz-countdown","kicker":"🤔 小朋友猜一猜","question":"诸葛亮为什么选在大雾天去借箭？","options":["曹操不敢出兵只放箭","船跑得比较快"],"answerIndex":0,"answerExplain":"大雾里敌人看不清，只会射箭！","countdownSec":3}
7. "bumper"（诗意落幕卡）：{"kind":"bumper","series":"语文启蒙绘本","title":"草船借箭","subtitle":"有勇有谋，借力破局"}

严格输出单幕 JSON（每幕 3-4 拍，适合深情朗读，每句 12-28 字）：
{"id":"sN","template":"story-stage","kicker":"...","title":"...","transition":"fade","props":{"world":"...","chapterTag":"...","assetQuery":"可选场景插画检索词"},"beats":[{"id":"sN-b1","narration":"温柔生动、朗朗上口的语文讲解(12-28字)","action":{"blurBg":false,"citation":"《诗集》/《史记》等真实出处(可选)","sfx":"paper|chime|shimmer|pop|whoosh","storyCard":{...}}}]}`;

const MATH_OUTLINE_SYSTEM = `你是少儿数学「游乐场与魔法拆解」动画导演（专攻 3-12 岁启蒙算术与趣味应用题）。绝不照搬语文历史长卷或软件灰度测试卡！每一步都要让孩子“看见”小动物、苹果、积木在动、在分组、在抬脚！只输出合法 JSON，不要 Markdown 围栏。

请编排为 **5 幕数学闯关可视化大纲**（全部 template: "story-stage"）：
可选剪影 world："cosmos-grid" | "city-skyline" | "gate-crowd"

严格输出 JSON：
{"category":"趣味数学(6字内)","vibeStyle":"pixel|farm|rpg|cards|isotype","bgm":{"mood":"chiptune|playful|wonder"},"scenes":[{"kicker":"01 · 闯关","chapterTag":"LEVEL 01 · 情景","title":"有趣闯关标题(16字内)","template":"story-stage","world":"cosmos-grid","goal":"本幕要展示的实物动画、魔法操作或步骤推导(1-2句)"}]}

数学专属 5 幕结构（严禁使用 scroll-quote 古籍竖排或 tech-card 软件发布卡！）：
- 第 1 幕（实物情景登场）：用 visual-counter 把题目变成一群活蹦乱跳的小动物/水果/积木摆在眼前，让孩子一眼看懂已知条件！
- 第 2 幕（痛点试错与趣味竞猜）：先试个笨办法吐槽有多累，再用小动物趣味场景抛出“有没有秒算魔法？”
- 第 3 幕（核心魔法视觉操作）：用 visual-counter 展示“抬腿/分组/画圈/划掉”魔法动作（如小兔抬起两只前脚，地上只剩2条腿！），一眼看出差值秘密！
- 第 4 幕（算式天平/分步秒算）：用 math-lab 把刚才的实物变化翻译成 3 行超直观算式或天平演示，算出答案！
- 第 5 幕（勇者抢答检验+奖杯通关）：出一道趣味变式二选一或展示通关金奖杯，欢呼收尾！`;

const MATH_SCENE_SYSTEM = `你是少儿数学游乐场分镜师。拒绝枯燥纯文字！每一拍（2-3秒）必须让孩子看见卡通实物（小鸡、小兔、苹果、糖果、积木）或天平算式动画！只输出合法 JSON，不要 Markdown 围栏。

可用 sprite 图标库（32选1）：${SPRITE_ID_HINT}

数学专属 storyCard 组件：
1. "visual-counter"（核心王牌！实物排队计数 + 抬脚/分组/划掉动画）：
   {"kind":"visual-counter","headline":"草地上共 10 个小脑袋","sub":"仔细数数一共有多少条腿？","groups":[{"sprite":"chicken","label":"小鸡","count":4,"badge":"2条腿"},{"sprite":"rabbit","label":"小兔","count":6,"badge":"4条腿"}],"actionEffect":"none|lift-legs|group|cross-out|split","equation":"4 × 2 + 6 × 4 = 32 条腿","callout":"口令一响：每只小兔抬起2条前腿！"}
   注意：讲解“抬腿法/假设法”时 actionEffect 必须填 "lift-legs"；讲解“凑十/分组”填 "group"；讲解“减法/去掉”填 "cross-out"！
2. "math-lab"（天平平衡 / 分步魔法算式）：
   {"kind":"math-lab","mode":"steps|balance|number-line","headline":"三步秒算破案！","sub":"把抬脚魔法变成算式","steps":[{"expr":"10 × 2 = 20 (条)","note":"假设每只都只用2条腿站","highlight":false},{"expr":"28 - 20 = 8 (条)","note":"空中还举着 8 条兔兔前脚！","highlight":true},{"expr":"8 ÷ 2 = 4 (只兔子)","note":"每只兔举2条，所以有4只兔！","highlight":true}],"answer":"4 只兔 · 6 只鸡","sprite":"rabbit"}
3. "story-picture"（卡通主角互动场景）：{"kind":"story-picture","kicker":"农场探案","headline":"鸡兔同笼大作战","caption":"一只只瞎猜要数到天黑啦","sprite":"chicken","secondarySprite":"rabbit","sceneAction":"hop","badges":["趣味应用题","抬脚魔法"]}
4. "dilemma"（第5幕互动抢答）：{"kind":"dilemma","kicker":"小勇者抢答","question":"4只兔子抬起2条前脚，空中共有几条腿？","leftBtn":{"label":"8 条腿","sub":"4 × 2 = 8"},"rightBtn":{"label":"4 条腿","sub":"好像不对哦"},"highlight":"left"}
5. "counter-stamp"（大数字结果+通关印章）：{"kind":"counter-stamp","kicker":"破案成功","number":"4 只兔","sub":"剩下的 6 只当然就是小鸡啦","stamp":"满分通关","stampTone":"gold"}
6. "quiz-countdown"（小朋友猜一猜 3-2-1 倒计时互动拍，建议第2或第3幕安排 1 拍！）：{"kind":"quiz-countdown","kicker":"🤔 数学猜一猜","question":"小兔抬起2只前脚，地上还剩几条腿？","options":["2 条后腿","4 条腿"],"answerIndex":0,"answerExplain":"4 - 2 = 2 条后腿稳稳站地上！","countdownSec":3}
7. "bumper"（通关奖杯卡）：{"kind":"bumper","series":"数学游乐场","title":"鸡兔同笼通关","subtitle":"先假设抬腿，再除以腿数差"}

严格输出单幕 JSON（每幕 3-4 拍，语气幽默欢快，每句 12-26 字）：
{"id":"sN","template":"story-stage","kicker":"...","title":"...","transition":"fade","props":{"world":"cosmos-grid","chapterTag":"..."},"beats":[{"id":"sN-b1","narration":"像少儿节目主持人一样幽默欢快(12-26字)","action":{"blurBg":false,"citation":"数学口诀/思考提示(可选)","sfx":"pop|boing|coin|chime|boom|tick","storyCard":{...}}}]}`;

const ENGLISH_OUTLINE_SYSTEM = `你是少儿英语「自然拼读与绘本歌谣」导演（专攻 3-12 岁单词、自然拼读、基础句型）。采用“看得见的实物 + 拼读积木拆解 + 英文大声跟读拍 + 趣味闯关”节奏！只输出合法 JSON，不要 Markdown 围栏。

请编排为 **5 幕少儿英语启蒙大纲**（全部 template: "story-stage"）：
可选剪影 world："city-skyline" | "cosmos-grid" | "gate-crowd"

严格输出 JSON：
{"category":"趣味英语(6字内)","vibeStyle":"clay|variety|journal|memphis|sketch","bgm":{"mood":"playful|calm"},"scenes":[{"kicker":"01 · Warm Up","chapterTag":"PART 01 · STORY","title":"双语趣味标题(16字内)","template":"story-stage","world":"city-skyline","goal":"本幕要学的英文单词/拼读音素/情景句子与跟读设计(1-2句)"}]}

英语专属 5 幕结构：
- 第 1 幕（卡通绘本引入）：用可爱水果/动物插画（story-picture）引出今天的主角单词，先中文激趣，再亮出英文！
- 第 2 幕（自然拼读积木 1）：用 phonics-blend 把核心单词拆成音素积木（如 c + a + t → cat），并安排 1 拍纯英文慢速跟读（speakLang: "en"）！
- 第 3 幕（自然拼读/情景造句 2）：拓展第 2 个高频词或核心句型（phonics-blend / story-picture），配生动例句与英文跟读拍！
- 第 4 幕（听音辨词小游戏）：用 dilemma 弹出双语二选一问答，考考小朋友哪个单词/句型才正确！
- 第 5 幕（大声跟读总复习）：重温所有拼读单词并送出满分星星，鼓励孩子开口自信说英语！`;

const ENGLISH_SCENE_SYSTEM = `你是少儿英语绘本分镜师。每一拍（2-3秒）必须明亮活泼、图文并茂！遇上英文跟读拍时，在 narration 里写地道简短英文句子并设置 action.speakLang="en"，系统会自动切换微软免费英文童声领读！只输出合法 JSON，不要 Markdown 围栏。

可用 sprite 图标库（32选1）：${SPRITE_ID_HINT}

英语专属 storyCard 组件：
1. "phonics-blend"（自然拼读积木碰撞卡，核心王牌！）：
   {"kind":"phonics-blend","word":"Apple","phonetic":"/ˈæpl/","meaning":"红苹果","parts":["A","pp","le"],"exampleSentence":"I like red apples!","exampleZh":"我喜欢红苹果！","sprite":"apple","repeatHint":"跟着读两遍！"}
2. "story-picture"（卡通绘本实物卡）：
   {"kind":"story-picture","kicker":"MAGIC FRUIT","headline":"Yummy! Apple & Banana","caption":"看看篮子里藏着哪些香甜水果？","sprite":"apple","secondarySprite":"banana","sceneAction":"sparkle","assetQuery":"cartoon red apple illustration","badges":["Apple 苹果","Banana 香蕉"]}
3. "dilemma"（英语闯关二选一）：
   {"kind":"dilemma","kicker":"QUIZ TIME","question":"想说『一只可爱的猫』，选哪一个？","leftBtn":{"label":"a cute cat","sub":"一只可爱的猫"},"rightBtn":{"label":"a cute dog","sub":"这是一只小狗哦"},"highlight":"left"}
4. "visual-counter"（数一数说英文）：
   {"kind":"visual-counter","headline":"Three Red Apples!","sub":"1, 2, 3! 三个红苹果","groups":[{"sprite":"apple","label":"Apples","count":3,"badge":"× 3"}],"actionEffect":"group","equation":"one, two, three → 3 apples"}
5. "quiz-countdown"（小朋友猜一猜 3-2-1 倒计时互动拍，建议第2或第3幕安排 1 拍！）：{"kind":"quiz-countdown","kicker":"🤔 GUESS & SPEAK","question":"Which one is 红苹果？","options":["Apple","Banana"],"answerIndex":0,"answerExplain":"A-pp-le, Apple 就是红苹果！","countdownSec":3}
6. "bumper"（英文鼓励卡）：{"kind":"bumper","series":"ENGLISH FUN","title":"Great Job!","subtitle":"今天学会了拼读与开口说"}

严格输出单幕 JSON（每幕 3-4 拍，至少安排 1 拍纯英文跟读且设 speakLang: "en"）：
{"id":"sN","template":"story-stage","kicker":"...","title":"...","transition":"fade","props":{"world":"city-skyline","chapterTag":"..."},"beats":[{"id":"sN-b1","narration":"短句讲解或纯英文跟读句(6-24词/字)","action":{"speakLang":"zh|en","blurBg":false,"citation":"自然拼读口诀/单词卡(可选)","sfx":"pop|chime|shimmer|boing|ding","storyCard":{...}}}]}`;

const CINEMATIC_OUTLINE_SYSTEM = `你是抖音爆款「Vibe 知识大赏」多风格知识短片总导演（精通暗金纪实、水墨宣纸、蓝图专利、粉笔黑板、霓虹赛博、瑞士杂志、视觉调查、16-bit像素 8 大画风）。你擅长用真实史料/数据/思想家原话，以极强节奏感、物理隐喻、风格化插画与电影大字幕把任何问题讲成一口气看完的艺术短片。只输出合法 JSON，不要 Markdown 围栏。

8 套画风（vibeStyle 逐字一致）：
- "obsidian-gold"（暗金纪实：概率/数学/宇宙/深度规律）
- "ink-paper"（水墨宣纸：中国历史/古典哲学/诗词/人文典故）
- "blueprint"（蓝图专利图：计算机网络/硬件架构/光刻机/机械工程）
- "chalkboard"（粉笔黑板：数学推导/物理定理/算法原理）
- "neon-cyber"（霓虹赛博：AI 大模型/网络安全/加密/未来科技）
- "editorial"（瑞士杂志：哲学思潮/社会学/经济学/心理学/深度人文）
- "investigation"（视觉调查档案灯台：历史迷局/科学史考据/思想演变/反常识揭秘）
- "pixel"（16-bit 像素游戏：博弈论/数据结构/趣味算法/方法论闯关）

可选 16 种 visualKind（逐字一致）：
"hook" | "hero-art" | "balance" | "kinetic" | "timeline" | "compare" | "tree" | "bars" | "flow" | "sequence" | "formula"（仅限数理/编程题） | "code"（仅限编程题） | "bignumber" | "quote" | "list" | "title"

可选 BGM 曲风（bgm.mood）：
"mystery" | "wonder" | "tension" | "calm" | "guzheng" | "synthwave" | "chiptune"

严格输出 6 幕大纲 JSON：
{"category":"学科分类(6字内)","vibeStyle":"8选1","bgm":{"mood":"7选1"},"scenes":[{"kicker":"01 · 序幕","title":"精炼幕标题(16字内)","template":"cinematic","visualKind":"16选1","needImage":true,"goal":"这一幕的核心转折、真实史实/数据与视觉隐喻(1-2句)"}]}

爆款 6 幕叙事铁律：
1. 第 1 幕 visualKind 用 "hook" 或 "hero-art"，needImage: true。
2. 第 2-5 幕挑选 4 种互不相同且高度契合主题本质的 visualKind（必须包含至少 1 幕 "hero-art"；人文哲学严禁生造假公式！），全片共设 2-3 幕 needImage: true。
3. 第 6 幕 visualKind 必须是 "title"，needImage: false。`;

const CINEMATIC_SCENE_SYSTEM = `你是顶级抖音「Vibe 知识大赏」分镜师。严格按给定 visualKind 规范输出单幕 JSON，使用真实查证的史料与数据，文案克制、锐利、有画面冲击力，即使无旁白仅靠画面、大字幕、BGM与音效也能让人一口气看完。只输出合法 JSON，不要 Markdown 围栏。

16 种 props.visual 规范速查：
- hook: {"kind":"hook","object":"cube|coin|orb|glyph","faces":["可选6面短字"],"glyph":"1-2字","label":"底部英文/拉丁短词"}
- hero-art: {"kind":"hero-art","tag":"展签","headline":"主标题(14字内)","caption":"画面说明(26字内)","callouts":[{"x":30,"y":38,"label":"标注1","detail":"拆解"}]}（本幕 imagePrompt 必填）
- balance: {"kind":"balance","left":{"label":"左","value":"值","sub":"说明"},"right":{"label":"右","value":"值","sub":"说明"},"fulcrum":"支点","initialTilt":-0.8}（每拍 action.tilt ∈ [-1,1]）
- kinetic: {"kind":"kinetic","kicker":"上标","lines":[{"text":"冲击短语(14字内)","highlight":"高亮词","accent":"gold|red"}]}
- timeline: {"kind":"timeline","events":[{"year":"年份","label":"里程碑","sub":"说明"}]}（3-5节点）
- compare: {"kind":"compare","items":[{"label":"项","value":"51.8%","sub":"说明","accent":"gold|red"}],"verdict":"裁决句"}
- tree: {"kind":"tree","nodes":[{"id":"r","label":"起点"},{"id":"a","label":"分支","parent":"r","accent":"gold|red"}],"note":"注释"}（最后一拍 action.path 填高亮节点 id 数组）
- bars: {"kind":"bars","title":"标题","bars":[{"label":"x","value":38,"display":"38%"}],"curve":true,"unit":""}
- quote: {"kind":"quote","text":"名言(20-48字)","author":"人物·年代","keywords":["2个关键词"]}
- list: {"kind":"list","items":[{"title":"原则","detail":"解释"}]}（3-4条）
- flow: {"kind":"flow","nodes":[{"label":"步骤","sub":"动作"}]}（3-5节点）
- sequence: {"kind":"sequence","actors":["实体A","实体B"],"messages":[{"from":0,"label":"动作","sub":"含义"}]}
- formula: {"kind":"formula","latex":"纯LaTeX双反斜杠","caption":"直觉译文","terms":[{"tex":"符号","meaning":"含义"}]}
- code: {"kind":"code","language":"python|c|sql|js","code":"5-8行精炼代码","note":"灵魂点睛"}
- bignumber: {"kind":"bignumber","value":"99.99%","label":"上标","sub":"参照说明"}
- title: {"kind":"title","title":"片名(4-10字)","latin":"英文副标题","tagline":"升华句(16字内)","credit":"栈知映 出品","references":["真实文献·年代"]}

单幕 JSON 顶层结构：
{"id":"sN","template":"cinematic","kicker":"...","title":"...","transition":"fade","props":{"era":"年代/阶段(title幕留空)","place":"地点·人物","source":"可选外文出处","sourceZh":"可选中文书名","imagePrompt":"仅needImage=true时填45-90字无文字画风插画描述","visual":{...}},"beats":[{"id":"sN-b1","narration":"极简电影字幕(10-26字，title幕留空\"\")","action":{"reveal":1,"focus":null,"emphasis":["金字关键词"],"sfx":"boom|riser|tick|chime|shimmer|paper|type|whoosh|coin|glitch"}}]}

电影级铁律：title 幕只写 1 个空 narration beat（sfx:"chime"）；其余幕 2-3 个 beat，每句 10-26 字，严禁『大家好』『今天学习』，每拍配恰当 sfx。`;

const DIRECTOR_BLUEPRINT_SYSTEM = `你是千万播放量抖音「Vibe 知识大赏」金牌总导演与视觉编剧（代表作质感：《运气的形状》《多修一条路为什么更堵》《商鞅立木》）。你绝对痛恨枯燥的百科定义和 PPT 卡片——你擅长前 3 秒用扎心生活瞬间/反常识悖论把人钉死在屏幕上，用一整套连贯演进的视觉隐喻演完一场 60 秒的知识电影！只输出合法 JSON，不要 Markdown 围栏。

8 套可选画风（vibeStyle）：
"obsidian-gold" | "ink-paper" | "blueprint" | "chalkboard" | "neon-cyber" | "editorial" | "investigation" | "pixel"

输出 4 幕动态演出 + 1 幕片尾落幕蓝图 JSON：
{
  "category": "学科分类(6字内)",
  "vibeStyle": "8选1",
  "bgm": { "mood": "mystery|wonder|tension|calm|guzheng|synthwave|chiptune" },
  "acts": [
    {
      "kicker": "01 · 钩子",
      "title": "极有张力的幕名(14字内)",
      "era": "简短年代或阶段",
      "place": "地点·人物或场景定位(14字内)",
      "source": "可选外文原典",
      "sourceZh": "可选中文书名",
      "visualBlueprint": "具体 Canvas 2D 专属动态演出设计(80-140字：主角物体、空间构图、beat 0/1/2 物理运动/裂解/连线/变色，绝非静态卡片！)",
      "needImage": true,
      "imagePrompt": "仅 needImage=true 填 45-80 字无文字艺术视觉描述",
      "beats": [
        { "narration": "第1拍锋利电影字幕(10-24字)", "emphasis": ["核心词"], "sfx": "boom|riser|tick|chime|shimmer|paper|type|whoosh|coin|glitch" },
        { "narration": "第2拍递进字幕(10-24字)", "emphasis": ["核心词"], "sfx": "tick" },
        { "narration": "第3拍反转点睛字幕(10-24字)", "emphasis": ["核心词"], "sfx": "shimmer" }
      ]
    }
  ],
  "ending": {
    "title": "震撼片名(4-10字)",
    "latin": "全大写英文/拉丁副标题",
    "tagline": "升华金句(16字内)",
    "references": ["真实经典著作/人物·年份(4-6条)"]
  }
}

爆款导演铁律：
1. 绝对禁止教科书开场（严禁『XX由XX于XXXX年提出』），第 1 幕第 1 句必须直击痛点或反常识悬念。
2. 4 幕强情绪曲线：0-24% 钩子奇观 → 24-50% 深入现场 → 50-76% 认知大反转高潮 → 76-100% 高维诗意回响。
3. 4 幕 visualBlueprint 必须各不相同且可由 Canvas 2D 流畅绘制；全片只挑 1-2 幕设 needImage: true；每幕严格 3 个 beats。`;

const DIRECTOR_CANVAS_SYSTEM = `你是世界顶级的创意编程动画导演（擅长 HTML5 Canvas 2D 电影感可视化，类似 3Blue1Brown 与抖音 60 万赞 Vibe 知识大赏）。你的唯一任务是为一幕知识短片写出惊艳、流畅、零 bug、每一帧都在演戏的纯 Canvas 2D 渲染函数体。只输出一个 \`\`\`javascript ... \`\`\` 代码块，不要任何多余解释。

【运行环境签名】你的代码直接作为函数体运行：function(ctx, state, fx) { /* 你的代码 */ }
可用参数：
- ctx: 原生 1920×1080 CanvasRenderingContext2D（调用前已清空为透明，底层已有对应画风材质背景，不要用不透明纯色涂死全屏！）
- state: {
    W: 1920, H: 1080,
    t: 0..1 (全幕总进度), time: 秒数, frame: 帧号, fps: 30, duration: 总秒数,
    beatIndex: 当前节拍索引 (0..beatCount-1), beatProgress: 0..1, beatCount,
    palette: { bg, surface, border, ink, muted, accent, accentLight, accentDeep, accent2, isLight },
    img: HTMLImageElement | null
  }
- fx 确定性电影辅助库（参数名是 fx，可放心写 const { W, H, t, palette } = state;）：
  * 数学缓动：fx.clamp(v,min,max), fx.lerp(a,b,t), fx.map(v,a,b,c,d), fx.prog(t,start,end), fx.easeOut(t), fx.easeInOut(t), fx.easeOutBack(t), fx.spring(t), fx.rng(seed) 返回 ()=>0..1, fx.noise2D(x,y), fx.hexToRgba(color, alpha)
  * 发光绘制：fx.glowLine(ctx,x1,y1,x2,y2,color,width,progress), fx.glowPath(ctx,pts,color,width,progress,closed), fx.glowCircle(ctx,x,y,r,color,fillAlpha), fx.ring(ctx,x,y,r,color,width,dash), fx.arrow(ctx,x1,y1,x2,y2,color,width,progress), fx.roundRect(ctx,x,y,w,h,r)
  * 字体与粒子：fx.glowText(ctx,text,x,y,{size,weight,color,align,glow,highlightBg,alpha,maxWidth}), fx.particles(ctx,count,seed,t,{color,x0,y0,w,h,speedX,speedY,minR,maxR,alpha,shape}), fx.grid(ctx,W,H,step,color), fx.drawImage(ctx,img,x,y,w,h,{radius,opacity,zoom,clipCircle}), fx.camera(ctx,W,H,x,y,zoom,rot), fx.vignette(ctx,W,H,strength)

硬性质量与安全铁律：
1. 视觉安全区：所有核心主体与标注必须在 x ∈ [110, 1810], y ∈ [150, 860]；底部 y > 880 留给系统电影字幕，严禁在画布底部重复写字幕！
2. 禁止随机闪烁：严禁使用 Math.random() 或 Date.now()，所有粒子/碎块必须用 const rand = fx.rng(固定整数种子)。
3. 高视觉密度 & 精炼无废话：写出 65-115 行精炼高质量代码（直接复用 fx.*），包含 4 层视觉结构（氛围光晕/粒子 + 随 beatIndex 0→1→2 剧烈演变的核心模拟主体 + 精炼中文标注 + fx.camera 微推进）。
4. 严格安全：禁止访问 window / document / fetch / eval / Function / setTimeout，禁止死循环。颜色字符串必须完整加引号或使用 fx.hexToRgba。
5. 若本幕配有 state.img：非空时用 fx.drawImage(ctx, state.img, ...) 巧妙融入画面，为 null 时也要独立画满惊艳纯代码视觉。`;

function buildK12SubjectDirective(subject, grade, lockedStyle) {
  const gradeLabel = grade === "kindergarten"
    ? "幼儿园（3-6岁，语言必须极简单、拟人童趣、句子短、多用生活里的小动物/水果/糖果举例，绝不用晦涩术语）"
    : "小学生（6-12岁，语言生动幽默有画面感、节奏明快、把知识点讲成有趣故事或闯关游戏）";
  if (subject === "chinese") {
    return [
      `【目标学段】${gradeLabel}`,
      `【科目：语文 · 东方美学】请用温情、生动、朗朗上口的讲故事口吻解说，必须结合原诗/成语典故/生字意象，每幕安排适合配音朗读的节奏短句，并在 scroll-quote 卡片放经典原句、citation 放真实出处。`,
      `【画风约束】vibeStyle 必须填写 "${lockedStyle || "gufeng|ink-paper|qinghua|dunhuang|scroll 5选1"}"，bgm.mood 优先 "guzheng" 或 "calm"。`,
    ].join("\n");
  }
  if (subject === "math") {
    return [
      `【目标学段】${gradeLabel}`,
      `【科目：数学 · 游戏闯关幽默逻辑】严禁枯燥念定义或背公式！必须包装成孩子爱看的「勇者打怪 / 农场分水果 / 卡牌对战 / 零食算账」趣味情景，把数字与逻辑拆成一步步看得见的闯关胜利，穿插幽默吐槽和二选一竞猜（dilemma），让孩子笑着学会！`,
      `【画风约束】vibeStyle 必须填写 "${lockedStyle || "pixel|farm|rpg|cards|isotype 5选1"}"，bgm.mood 优先 "chiptune" 或 "playful"。`,
    ].join("\n");
  }
  if (subject === "english") {
    return [
      `【目标学段】${gradeLabel}`,
      `【科目：英语 · 明亮流行趣味启蒙】采用中英双语互动教学：大卡片展示清晰英文单词/短句 + 自然拼读拆解或趣味谐音画面联想 + 中文释义，安排「跟读节拍」和「选出正确表达（dilemma）」互动，让小朋友愿意跟着大声开口念！`,
      `【画风约束】vibeStyle 必须填写 "${lockedStyle || "clay|variety|journal|memphis|sketch 5选1"}"，bgm.mood 优先 "playful"。`,
    ].join("\n");
  }
  return "";
}

function buildMotionOutlinePrompt(query, persona, kbContext, styleMode = "story", opts = {}) {
  const webCtx = String(opts.webContext || "").trim();
  const lockedStyle = VIBE_STYLES.includes(String(opts.vibeStyle || "").trim())
    ? String(opts.vibeStyle).trim()
    : null;
  const k12Guide = buildK12SubjectDirective(opts.subject, opts.grade, lockedStyle);
  const sharedCtx = [
    `选题：${query}`,
    k12Guide,
    persona ? `观众背景：${persona}` : "",
    webCtx ? `【实时联网查证事实与出处（请优先引用真实史实、年份、原话与文献，严禁编造）】\n${webCtx.slice(0, 2200)}` : "",
    kbContext ? `【本地知识库参考】\n${kbContext.slice(0, 900)}` : "",
  ].filter(Boolean).join("\n");

  if (styleMode === "story") {
    if (opts.subject === "chinese") return { system: CHINESE_OUTLINE_SYSTEM, user: sharedCtx };
    if (opts.subject === "math") return { system: MATH_OUTLINE_SYSTEM, user: sharedCtx };
    if (opts.subject === "english") return { system: ENGLISH_OUTLINE_SYSTEM, user: sharedCtx };
    return { system: STORY_OUTLINE_SYSTEM, user: sharedCtx };
  }
  if (styleMode === "cinematic") {
    const lockedStyle = VIBE_STYLES.includes(String(opts.vibeStyle || "").trim())
      ? String(opts.vibeStyle).trim()
      : null;
    const user = `${sharedCtx}\n${lockedStyle ? `【已锁定画风】vibeStyle 必须严格填写 "${lockedStyle}"。` : "请按主题自动挑选最契合的一套 vibeStyle（8 选 1）。"}`;
    return { system: CINEMATIC_OUTLINE_SYSTEM, user };
  }
  if (styleMode === "anime") {
    const system = `你是 B 站爆款二次元科普动画导演，擅长用「小映学姐（幽默通透的主讲）」和「小栈学弟（爱吐槽提问的萌新）」的双人情景小剧场把硬核知识讲成引人入胜的动画片。只输出合法 JSON，不要 Markdown 围栏或解释。

可选动画幕模板（template 必须逐字一致）：
1. "anime-theater"：赛璐璐动漫双人小剧场（小栈学弟与小映学姐双声优对戏 + 6种表情/漫符/集中线 + 中央漫画黑板道具/公式/简图）
2. "visual-callout"：受控动态 SVG 原理画布 + 粒子/光束/滑窗运动 + focusBox 局部推镜聚焦
3. "formula-derive"：数理公式逐步推导 + 符号拆解 + 注意力/数值热力矩阵
4. "code-trace"：代码逐行高亮追踪 + 实时变量与数组指针

严格输出 JSON：
{"category":"学科分类(6字内)","scenes":[{"kicker":"EP01 · 阶段名","title":"有趣且吸睛的幕标题(22字内)","template":"anime-theater|visual-callout|formula-derive|code-trace","goal":"这一幕的剧情冲突、角色互动和要讲透的核心原理(1-2句)"}]}

番剧编排铁律（固定 4 幕）：第 1/2/4 幕必须是 "anime-theater"，第 3 幕选最适合展示硬核原理/公式/代码的一幕。`;
    return { system, user: sharedCtx };
  }

  const system = `你是资深理工科/编程动画教学导演。把知识点编排为 4 幕 60fps 纯代码动画课程大纲。只输出合法 JSON，不要 Markdown 围栏或多余解释。

可选动画组件（template 必须逐字一致）：
1. "title-hero"：开场引入或结尾复盘
2. "flow-graph"：动态原理流程图/架构交互/状态机
3. "visual-callout"：受控动态 SVG 原理画布 + 沿路径运动粒子/光束/滑窗 + focusBox 局部放大标注
4. "formula-derive"：数理公式逐步推导舞台 + 关键符号拆解卡 + 可选数值矩阵/注意力热力图
5. "code-trace"：代码逐行高亮追踪 + 右侧实时变量监控与可选数组指针演进
6. "compare-cards"：2-3 张结构化知识对比卡 + 底部动态生长量化柱状图

严格输出 4 幕 JSON：
{"category":"学科分类(6字内)","scenes":[{"kicker":"01 · 阶段名","title":"幕标题(24字内)","template":"title-hero|flow-graph|visual-callout|formula-derive|code-trace|compare-cards","goal":"这一幕要讲透的核心原理/画面/公式/代码(1-2句)"}]}`;
  return { system, user: sharedCtx };
}

function buildMotionScenePrompt(outlineItem, idx, total, ctx) {
  const tpl = outlineItem.template;
  // 同片所有幕完全一致的共享前缀（放 user 最前面，供第 2~N 幕高比例命中 DeepSeek 硬盘缓存！）
  const k12SceneGuide = buildK12SubjectDirective(ctx.subject, ctx.grade, ctx.vibeStyle);
  const sharedLessonPrefix = [
    `课程主题：${ctx.query}`,
    k12SceneGuide,
    ctx.vibeStyle ? `全片画风：vibeStyle="${ctx.vibeStyle}"` : "",
    ctx.persona ? `观众背景：${ctx.persona}` : "",
    ctx.webContext ? `【实时联网查证事实与文献（全片共享，请严格引用真实年份/人物/著作/数据）】\n${ctx.webContext.slice(0, 1500)}` : "",
    ctx.kbContext ? `【本地知识库参考】\n${ctx.kbContext.slice(0, 600)}` : "",
    ctx.outlineSummary ? `【全片分镜分工总览（严禁与其他幕重复相同内容）】\n${ctx.outlineSummary}` : "",
  ].filter(Boolean).join("\n");

  if (tpl === "story-stage") {
    const world = STORY_WORLDS.includes(outlineItem.world) ? outlineItem.world : "gate-crowd";
    const user = `${sharedLessonPrefix}

--- 本次仅输出以下单幕 JSON ---
当前进度：第 ${idx + 1}/${total} 幕（id="s${idx + 1}"，template="story-stage"，world="${world}"）
幕标识：kicker="${outlineItem.kicker}"，chapterTag="${outlineItem.chapterTag || outlineItem.kicker}"，title="${outlineItem.title}"${outlineItem.propLabel ? `，propLabel="${outlineItem.propLabel}"` : ""}${outlineItem.assetQuery ? `，assetQuery="${outlineItem.assetQuery}"` : ""}
本幕目标：${outlineItem.goal}`;
    const sceneSys =
      ctx.subject === "chinese"
        ? CHINESE_SCENE_SYSTEM
        : ctx.subject === "math"
          ? MATH_SCENE_SYSTEM
          : ctx.subject === "english"
            ? ENGLISH_SCENE_SYSTEM
            : STORY_SCENE_SYSTEM;
    return { system: sceneSys, user };
  }

  if (tpl === "cinematic") {
    const kind = CINEMATIC_KINDS.includes(outlineItem.visualKind) ? outlineItem.visualKind : (idx === 0 ? "hook" : idx === total - 1 ? "title" : "compare");
    const needImg = (Boolean(outlineItem.needImage) || kind === "hero-art") && kind !== "title";
    const user = `${sharedLessonPrefix}

--- 本次仅输出以下单幕 JSON ---
当前进度：第 ${idx + 1}/${total} 幕（id="s${idx + 1}"，template="cinematic"，visualKind="${kind}"，needImage=${needImg}）
幕标识：kicker="${outlineItem.kicker}"，title="${outlineItem.title}"
本幕叙事目标：${outlineItem.goal}`;
    return { system: CINEMATIC_SCENE_SYSTEM, user };
  }

  const templatesSpec = {
    "title-hero": `props：{"badge":"标签","mode":"intro|summary","headline":"大标题(14字内)","subheadline":"直击本质(45字内)","tags":[{"label":"要点(10字内)","detail":"解释(22字内)","accent":"primary|secondary|success|warn"}],"footerHint":"过渡提示"}；action：{"revealCount":1~3,"focusTag":0~2,"camera":{"x":0,"y":0,"scale":1.02}}`,
    "flow-graph": `props：{"canvasHint":"动态演示说明","nodes":[{"id":"n1","label":"节点(14字内)","sub":"说明(22字内)","tone":"primary|secondary|success|warn","initialBadge":"初始状态"}],"edges":[{"id":"e1","from":"n1","to":"n2","label":"箭头标签(24字内)","subLabel":"补充","tone":"primary|secondary|success|warn"}]}（2-4节点自动布局）；action：{"completedEdges":[],"drawEdge":"e1","packetLabel":"短标签","pulseNodes":[],"nodeBadges":{},"annotation":"点睛结论"}`,
    "visual-callout": `props（画布 1280x680，坐标在 x∈[40,1240],y∈[40,640]）：{"subtitle":"主线","showGrid":true,"elements":[{"id":"r1","type":"grid|rect|circle|line|path|text","stage":1}],"movers":[{"id":"m1","shape":"dot|beam|box","waypoints":[[220,210],[640,510]],"label":"名称","tone":"warn"}],"legend":[{"label":"图例","detail":"作用","tone":"primary"}]}；action：{"revealStage":1~3,"highlightIds":[],"activeMovers":[],"focusBox":{"x":420,"y":240,"w":380,"h":240,"label":"焦点","tone":"warn"},"calloutCard":{"title":"标题","detail":"25-45字拆解","metric":"参数","tone":"primary"}}`,
    "anime-theater": `props：{"backdrop":"classroom|cyber-lab|star-observatory|meadow-sky","episodeTag":"EP01·剧场名","senpaiName":"小映学姐","kohaiName":"小栈学弟","defaultBoard":可选}；action：{"speaker":"kohai|senpai","senpaiEmotion":"happy|confused|shocked|thinking|eureka|proud","kohaiEmotion":"...","mangaFx":"none|speedlines|sparkle|sweat","sfx":"none|pop|ding|whoosh|boing","board":{"kind":"prop|diagram|formula|code",...}}（3-4拍交替对话）`,
    "formula-derive": `props（LaTeX 反斜杠双写转义）：{"subtitle":"主线","steps":[{"id":"st1","label":"推导01","latex":"公式","note":"意义","tone":"primary"}],"symbols":[{"sym":"符号","name":"名","meaning":"作用","tone":"primary"}],"matrix":可选{"title":"标题","rowLabels":[],"colLabels":[],"values":[[]],"caption":"提示"}}；action：{"revealSteps":1~4,"focusStep":0~3,"focusSymbol":0~3,"showMatrix":true,"focusMatrixRow":0~2,"intuition":"直觉总结"}`,
    "code-trace": `props：{"language":"python|javascript|c|sql","filename":"example.py","panelTitle":"监控标题","code":"6-10行精炼代码"}；action：{"focusLines":[1,2],"variables":[{"name":"v","value":"1","changed":true,"hint":"说明"}],"arrayState":可选,"callout":"核心解释"}`,
    "compare-cards": `props：{"cards":[{"tag":"标签","title":"标题","metric":"指标","tone":"primary","points":["事实1","事实2","事实3"]}],"chartTitle":"对比图","bars":[{"label":"项","value":80,"maxValue":100,"displayValue":"80%","tone":"primary"}],"verdict":"结论口诀"}；action：{"revealCards":1~3,"focusCard":0~2,"animateChart":true,"highlightBar":0~3}`,
  };

  const system = `你是纯代码教学动画分镜师。严格按给定模板 Schema 输出单幕 JSON 对象，只输出合法 JSON，不要 Markdown 围栏或解释。
输出格式：{"id":"sN","template":"...","kicker":"...","title":"...","transition":"zoom|slide","props":{...},"beats":[{"id":"sN-b1","narration":"口语化讲解词(22-55字)","action":{...}}]}
硬性规范：画文分离；title-hero 1-2 拍，其余 3-4 拍；禁止『大家好』『今天我们来学习』套话；动作与旁白强对应。`;
  const user = `${sharedLessonPrefix}

--- 本次仅输出以下单幕 JSON ---
当前进度：第 ${idx + 1}/${total} 幕（id="s${idx + 1}"，template="${tpl}"，transition="${idx === 0 ? "zoom" : "slide"}"）
幕标识：kicker="${outlineItem.kicker}"，title="${outlineItem.title}"
本幕目标：${outlineItem.goal}
本幕模板规范：${templatesSpec[tpl] || templatesSpec["title-hero"]}`;
  return { system, user };
}

// ── 🔥 自由导演模式：爆款强钩子编剧 + 每幕量身手写 Canvas 2D 电影代码（静态前置最大化缓存命中）──

function buildDirectorBlueprintPrompt(query, persona, kbContext, opts = {}) {
  const lockedStyle = VIBE_STYLES.includes(String(opts.vibeStyle || "").trim())
    ? String(opts.vibeStyle).trim()
    : null;
  const webCtx = String(opts.webContext || "").trim();
  const user = [
    `选题：${query}`,
    persona ? `观众画像：${persona}` : "",
    webCtx ? `【实时联网查证事实与出处（必须采用其中真实史实、年份、人物与著作，严禁编造）】\n${webCtx.slice(0, 2200)}` : "",
    kbContext ? `【本地知识库参考】\n${kbContext.slice(0, 700)}` : "",
    lockedStyle ? `【已锁定画风】vibeStyle 必须严格填写 "${lockedStyle}"。` : "请从 8 套画风里挑最惊艳的一套作为 vibeStyle。",
  ].filter(Boolean).join("\n");
  return { system: DIRECTOR_BLUEPRINT_SYSTEM, user };
}

function buildDirectorCanvasCodePrompt(act, idx, total, ctx) {
  const beatsDesc = (act.beats || [])
    .map((b, bi) => `  - beatIndex === ${bi}: "${b.narration}" (emphasis: ${(b.emphasis || []).join("/") || "无"})`)
    .join("\n");
  // 同片共享前缀放前面，单幕蓝图放最后 → 第 2/3/4 幕直接命中全部 system + 共享前缀缓存！
  const sharedPrefix = [
    `课程主题：${ctx.query}`,
    `全片画风：${ctx.vibeStyle || "obsidian-gold"}`,
    ctx.outlineSummary ? `【全片 4 幕视觉分工】\n${ctx.outlineSummary}` : "",
  ].filter(Boolean).join("\n");

  const user = `${sharedPrefix}

--- 本次仅编写以下单幕 Canvas 2D 函数体 ---
当前幕：第 ${idx + 1}/${total} 幕 —— 「${act.title}」
${act.era ? `年代/阶段：${act.era} · ${act.place || ""}\n` : ""}是否配有 AI 艺术插画 state.img：${act.needImage ? "是（state.img 非空时用 fx.drawImage 融入）" : "否"}
导演视觉分镜（必须淋漓尽致地画出来，绝不偷懒！）：
${act.visualBlueprint}

本幕节拍（画面必须随 state.beatIndex 和 state.beatProgress 发生清晰演变）：
${beatsDesc}

请直接输出 \`\`\`javascript 代码块（函数体代码，不要写 function render 外壳）：`;
  return { system: DIRECTOR_CANVAS_SYSTEM, user };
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
  BGM_MOODS,
  VIBE_STYLES,
  VIBE_STYLE_DEFAULT_BGM,
  CINEMATIC_KINDS,
  STORY_WORLDS,
  STORY_CARD_KINDS,
  K12_SUBJECTS,
  K12_GRADES,
  SUBJECT_STYLES,
  resolveMotionTheme,
  estimateBeatFrames,
  durationMsToFrames,
  validateMotionScene,
  validateMotionLesson,
  buildMotionOutlinePrompt,
  buildMotionScenePrompt,
  buildDirectorBlueprintPrompt,
  buildDirectorCanvasCodePrompt,
  fixAndMeasureWav,
  parseMp3DurationMs,
  parseVttWordTimings,
};
