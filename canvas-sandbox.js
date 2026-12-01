"use strict";

/**
 * 零依赖服务端 Canvas 2D 导演代码安全校验与 Node VM 预演沙箱。
 * 在 AI 生成的 bespoke Canvas 代码落盘前：
 * 1. 静态拦截一切危险全局对象、网络、存储、反射与死循环；
 * 2. 在隔离 vm.Context + Mock CanvasRenderingContext2D 中按 5 个时间点试运行；
 * 3. 验证零异常且实际调用了足够丰富的图形绘制原语（防黑屏/空画布）。
 */
const vm = require("node:vm");

const MAX_CODE_LEN = 18_000;

const FORBIDDEN_PATTERNS = [
  { re: /\b(?:window|document|globalThis|self|frames|parent|top|opener)\b/, reason: "禁止访问浏览器全局对象" },
  { re: /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|Navigator|navigator|location|history|localStorage|sessionStorage|indexedDB|caches)\b/, reason: "禁止网络或本地存储调用" },
  { re: /\b(?:eval|Function|AsyncFunction|GeneratorFunction|Proxy|Reflect|importScripts)\b/, reason: "禁止动态代码执行或反射" },
  { re: /\b(?:require|process|module|exports|Buffer|__dirname|__filename|child_process)\b/, reason: "禁止访问 Node 运行时" },
  { re: /\b(?:setTimeout|setInterval|setImmediate|requestAnimationFrame|alert|confirm|prompt|postMessage)\b/, reason: "禁止异步定时器或弹窗（请用 state.t 驱动帧动画）" },
  { re: /\b(?:constructor|__proto__|prototype|getPrototypeOf|setPrototypeOf)\b/, reason: "禁止原型链操作" },
  { re: /\bimport\s*\(|\bimport\s+[\w*{]/, reason: "禁止 import 语句" },
  { re: /while\s*\(\s*(?:true|1)\s*\)|for\s*\(\s*;\s*;\s*\)/, reason: "禁止无限循环" },
  { re: /<\/script/i, reason: "禁止 script 标签" },
];

function stripCodeFences(raw) {
  let s = String(raw || "").trim();
  const fence = s.match(/```(?:javascript|js|ts)?\s*\r?\n([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  // 如果模型返回了 function render(ctx, state, H) { ... } 外壳，剥离成纯函数体
  const fnWrap = s.match(/^(?:export\s+default\s+)?function\s+\w*\s*\([^)]*\)\s*\{([\s\S]*)\}\s*;?$/);
  if (fnWrap) s = fnWrap[1].trim();
  const arrowWrap = s.match(/^(?:const|let|var)\s+\w+\s*=\s*\([^)]*\)\s*=>\s*\{([\s\S]*)\}\s*;?$/);
  if (arrowWrap) s = arrowWrap[1].trim();
  return s;
}

function checkCanvasCodeStatic(rawCode) {
  const code = stripCodeFences(rawCode);
  if (!code || code.length < 40) {
    return { ok: false, code, error: "Canvas 代码为空或过短" };
  }
  if (code.length > MAX_CODE_LEN) {
    return { ok: false, code: code.slice(0, MAX_CODE_LEN), error: `Canvas 代码超过上限 (${MAX_CODE_LEN} 字符)` };
  }
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.re.test(code)) {
      return { ok: false, code, error: `安全校验未通过：${rule.reason}` };
    }
  }
  return { ok: true, code };
}

function createMockContext2D() {
  let drawCalls = 0;
  let textCalls = 0;
  let pathOps = 0;
  const noop = () => {};
  const grad = () => ({ addColorStop: noop });
  const bumpDraw = () => { drawCalls++; };
  const bumpPath = () => { pathOps++; };
  const ctx = {
    canvas: { width: 1920, height: 1080 },
    fillStyle: "#ffffff",
    strokeStyle: "#ffffff",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    miterLimit: 10,
    lineDashOffset: 0,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    shadowBlur: 0,
    shadowColor: "transparent",
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: "24px serif",
    textAlign: "left",
    textBaseline: "alphabetic",
    filter: "none",
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    setTransform: noop,
    resetTransform: noop,
    clip: noop,
    setLineDash: noop,
    getLineDash: () => [],
    createLinearGradient: grad,
    createRadialGradient: grad,
    createConicGradient: grad,
    createPattern: () => null,
    measureText: (t) => ({ width: String(t || "").length * 16 }),
    beginPath: noop,
    closePath: noop,
    moveTo: bumpPath,
    lineTo: bumpPath,
    bezierCurveTo: bumpPath,
    quadraticCurveTo: bumpPath,
    arc: bumpPath,
    arcTo: bumpPath,
    ellipse: bumpPath,
    rect: bumpPath,
    roundRect: bumpPath,
    clearRect: noop,
    fillRect: bumpDraw,
    strokeRect: bumpDraw,
    fill: bumpDraw,
    stroke: bumpDraw,
    drawImage: bumpDraw,
    fillText: () => { drawCalls++; textCalls++; },
    strokeText: () => { drawCalls++; textCalls++; },
    getStats: () => ({ drawCalls, textCalls, pathOps }),
  };
  return ctx;
}

/** 与前端 components/motion/canvasHelpers.ts 严格对齐的确定性辅助库 */
function createCanvasHelpers() {
  const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
  const lerp = (a, b, t) => a + (b - a) * t;
  const map = (v, a, b, c, d) => lerp(c, d, clamp((v - a) / (b - a || 1), 0, 1));
  const prog = (t, s, e) => clamp((t - s) / Math.max(0.0001, e - s), 0, 1);
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
  const easeInOut = (t) => {
    const x = clamp(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const easeOutBack = (t) => {
    const x = clamp(t);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  };
  const spring = (t, damping = 0.55, freq = 10) => {
    const x = clamp(t);
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return 1 - Math.exp(-damping * 10 * x) * Math.cos(freq * x);
  };
  const rng = (seed = 1) => {
    let s = (Math.floor(seed * 9301) ^ 0x9e3779b9) >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0xffffffff;
    };
  };
  const noise2D = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };
  const hexToRgba = (color, alpha = 1) => {
    const a = clamp(alpha, 0, 1);
    const s = String(color || "#D4AF6A").trim();
    if (s.startsWith("rgba(") || s.startsWith("rgb(")) {
      const m = s.match(/[\d.]+/g);
      if (m && m.length >= 3) return `rgba(${m[0]},${m[1]},${m[2]},${a})`;
    }
    let hex = s.replace("#", "");
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    if (hex.length !== 6) return `rgba(212,175,106,${a})`;
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${a})`;
  };
  const roundRect = (ctx, x, y, w, h, r = 8) => {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  };
  const glowLine = (ctx, x1, y1, x2, y2, color = "#D4AF6A", width = 2.5, progress = 1) => {
    const p = clamp(progress);
    if (p <= 0) return;
    const ex = lerp(x1, x2, p);
    const ey = lerp(y1, y2, p);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.shadowColor = color;
    ctx.shadowBlur = width * 4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    if (p > 0.02 && p < 0.99) {
      ctx.fillStyle = "#FFF8E7";
      ctx.beginPath();
      ctx.arc(ex, ey, Math.max(3, width * 1.4), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };
  const glowPath = (ctx, pts, color = "#D4AF6A", width = 2.5, progress = 1, closed = false) => {
    if (!Array.isArray(pts) || pts.length < 2) return;
    const p = clamp(progress);
    if (p <= 0) return;
    const list = closed ? [...pts, pts[0]] : pts;
    let total = 0;
    const segs = [];
    for (let i = 1; i < list.length; i++) {
      const len = Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1]);
      segs.push(len);
      total += len;
    }
    let remain = total * p;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = color;
    ctx.shadowBlur = width * 3.5;
    ctx.beginPath();
    ctx.moveTo(list[0][0], list[0][1]);
    for (let i = 1; i < list.length && remain > 0; i++) {
      const sl = segs[i - 1] || 0.0001;
      if (remain >= sl) {
        ctx.lineTo(list[i][0], list[i][1]);
        remain -= sl;
      } else {
        const k = remain / sl;
        ctx.lineTo(lerp(list[i - 1][0], list[i][0], k), lerp(list[i - 1][1], list[i][1], k));
        remain = 0;
      }
    }
    ctx.stroke();
    ctx.restore();
  };
  const glowCircle = (ctx, x, y, r, color = "#D4AF6A", fillAlpha = 0.2) => {
    if (r <= 0) return;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.min(36, r * 0.7);
    ctx.fillStyle = hexToRgba(color, fillAlpha);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  const ring = (ctx, x, y, r, color = "#D4AF6A", width = 1.5, dash = []) => {
    if (r <= 0) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (Array.isArray(dash) && dash.length) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };
  const arrow = (ctx, x1, y1, x2, y2, color = "#D4AF6A", width = 2.5, progress = 1) => {
    const p = clamp(progress);
    if (p <= 0) return;
    const ex = lerp(x1, x2, p);
    const ey = lerp(y1, y2, p);
    glowLine(ctx, x1, y1, x2, y2, color, width, p);
    if (p > 0.15) {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const head = Math.max(10, width * 4.2);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(ex - head * Math.cos(ang - 0.45), ey - head * Math.sin(ang - 0.45));
      ctx.lineTo(ex, ey);
      ctx.lineTo(ex - head * Math.cos(ang + 0.45), ey - head * Math.sin(ang + 0.45));
      ctx.stroke();
      ctx.restore();
    }
  };
  const glowText = (ctx, text, x, y, opts = {}) => {
    const str = String(text ?? "");
    if (!str) return;
    const size = opts.size || 36;
    const weight = opts.weight || 600;
    const family = opts.font || '"Noto Serif SC","Songti SC",serif';
    ctx.save();
    ctx.globalAlpha = opts.alpha != null ? clamp(opts.alpha) : 1;
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.textAlign = opts.align || "center";
    ctx.textBaseline = opts.baseline || "middle";
    if (opts.highlightBg) {
      const w = ctx.measureText(str).width + 24;
      const hx = ctx.textAlign === "center" ? x - w / 2 : ctx.textAlign === "right" ? x - w : x - 12;
      ctx.fillStyle = opts.highlightBg;
      roundRect(ctx, hx, y - size * 0.62, w, size * 1.24, 6);
      ctx.fill();
    }
    ctx.fillStyle = opts.color || "#F1E7D3";
    if (opts.glow) {
      ctx.shadowColor = typeof opts.glow === "string" ? opts.glow : opts.color || "#D4AF6A";
      ctx.shadowBlur = opts.glowBlur || 18;
    }
    if (opts.maxWidth) ctx.fillText(str, x, y, opts.maxWidth);
    else ctx.fillText(str, x, y);
    ctx.restore();
  };
  const particles = (ctx, count = 40, seed = 1, t = 0, opts = {}) => {
    const n = Math.min(180, Math.max(1, Math.round(count)));
    const r = rng(seed);
    const x0 = opts.x0 ?? 0;
    const y0 = opts.y0 ?? 0;
    const w = opts.w ?? 1920;
    const h = opts.h ?? 1080;
    const speedY = opts.speedY ?? -90;
    const speedX = opts.speedX ?? 15;
    const minR = opts.minR ?? 1.2;
    const maxR = opts.maxR ?? 3.5;
    const color = opts.color || "#EBCF95";
    const alpha = opts.alpha ?? 0.55;
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    for (let i = 0; i < n; i++) {
      const bx = r() * w;
      const by = r() * h;
      const sz = lerp(minR, maxR, r());
      const sp = 0.5 + r();
      const ph = r() * Math.PI * 2;
      const px = x0 + (((bx + t * speedX * sp + Math.sin(t * 4 + ph) * 18) % w) + w) % w;
      const py = y0 + (((by + t * speedY * sp) % h) + h) % h;
      ctx.globalAlpha = alpha * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 8 + ph)));
      if (opts.shape === "rain") {
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - 4, py + sz * 9);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  };
  const grid = (ctx, W = 1920, H = 1080, step = 64, color = "rgba(212,175,106,0.08)") => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = 0; y <= H; y += step) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
    ctx.restore();
  };
  const drawImage = (ctx, img, x, y, w, h, opts = {}) => {
    if (!img) return;
    ctx.save();
    ctx.globalAlpha = opts.opacity != null ? clamp(opts.opacity) : 1;
    if (opts.clipCircle) {
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, Math.PI * 2);
      ctx.clip();
    } else if (opts.radius) {
      roundRect(ctx, x, y, w, h, opts.radius);
      ctx.clip();
    }
    const z = opts.zoom || 1;
    const dw = w * z;
    const dh = h * z;
    ctx.drawImage(img, x - (dw - w) / 2, y - (dh - h) / 2, dw, dh);
    ctx.restore();
  };
  const camera = (ctx, W, H, x = 0, y = 0, zoom = 1, rot = 0) => {
    ctx.translate(W / 2, H / 2);
    if (rot) ctx.rotate(rot);
    if (zoom && zoom !== 1) ctx.scale(zoom, zoom);
    ctx.translate(-W / 2 - x, -H / 2 - y);
  };
  const vignette = (ctx, W = 1920, H = 1080, strength = 0.65) => {
    ctx.save();
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, W * 0.62);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${clamp(strength)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  };
  return {
    clamp, lerp, map, prog, easeOut, easeInOut, easeOutBack, spring, rng, noise2D, hexToRgba,
    roundRect, glowLine, glowPath, glowCircle, ring, arrow, glowText, particles, grid, drawImage, camera, vignette,
  };
}

function validateCanvasCode(rawCode, opts = {}) {
  const staticRes = checkCanvasCodeStatic(rawCode);
  if (!staticRes.ok) return { ok: false, code: staticRes.code, drawCalls: 0, error: staticRes.error };

  const code = staticRes.code;
  const wrapped = `(function(ctx, state, fx){ "use strict";\n${code}\n})`;
  let script;
  try {
    script = new vm.Script(wrapped, { filename: "custom-canvas-scene.js" });
  } catch (e) {
    return { ok: false, code, drawCalls: 0, error: `JS 语法错误: ${e.message}` };
  }

  const sandbox = vm.createContext({
    Math,
    Number,
    Array,
    Object,
    String,
    Boolean,
    JSON,
    Infinity,
    NaN,
    isFinite,
    isNaN,
    parseInt,
    parseFloat,
  });

  let renderFn;
  try {
    renderFn = script.runInContext(sandbox, { timeout: 150 });
  } catch (e) {
    return { ok: false, code, drawCalls: 0, error: `编译初始化异常: ${e.message}` };
  }
  if (typeof renderFn !== "function") {
    return { ok: false, code, drawCalls: 0, error: "Canvas 代码未编译为可执行函数" };
  }

  const H = createCanvasHelpers();
  const beatCount = Math.max(1, Number(opts.beatCount) || 3);
  const probeTs = [0.02, 0.28, 0.54, 0.78, 0.96];
  let maxDraws = 0;

  for (const t of probeTs) {
    const ctx = createMockContext2D();
    const beatIndex = Math.min(beatCount - 1, Math.floor(t * beatCount));
    const beatProgress = (t * beatCount) - beatIndex;
    const state = {
      W: 1920,
      H: 1080,
      t,
      time: t * 12,
      frame: Math.round(t * 360),
      fps: 30,
      duration: 12,
      beatIndex,
      beatProgress,
      beatCount,
      palette: {
        bg: "#0B0A09",
        surface: "rgba(22,17,12,0.78)",
        border: "rgba(212,175,106,0.34)",
        ink: "#F1E7D3",
        muted: "#958A79",
        accent: "#D4AF6A",
        accentLight: "#F2D79B",
        accentDeep: "#9C7A3F",
        accent2: "#E27A52",
        isLight: false,
      },
      img: null,
    };
    try {
      const execScript = new vm.Script("__fn(__ctx, __state, __H)");
      sandbox.__fn = renderFn;
      sandbox.__ctx = ctx;
      sandbox.__state = state;
      sandbox.__H = H;
      execScript.runInContext(sandbox, { timeout: 220 });
      maxDraws = Math.max(maxDraws, ctx.getStats().drawCalls);
    } catch (e) {
      return { ok: false, code, drawCalls: maxDraws, error: `运行试演异常 (t=${t}): ${e.message}` };
    }
  }

  const minDrawCalls = Number(opts.minDrawCalls ?? 8);
  if (maxDraws < minDrawCalls) {
    return {
      ok: false,
      code,
      drawCalls: maxDraws,
      error: `画面内容过少 (drawCalls=${maxDraws} < ${minDrawCalls})，请绘制丰富的多层动态几何、粒子与标注`,
    };
  }

  return { ok: true, code, drawCalls: maxDraws, error: null };
}

module.exports = {
  MAX_CODE_LEN,
  stripCodeFences,
  checkCanvasCodeStatic,
  createCanvasHelpers,
  validateCanvasCode,
};
