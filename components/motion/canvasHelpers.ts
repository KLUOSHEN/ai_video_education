"use client";

/**
 * 浏览器端 Canvas 2D 导演辅助库 + 静态安全闸门（与服务端 canvas-sandbox.js 严格同构）。
 */

const FORBIDDEN_PATTERNS = [
  /\b(?:window|document|globalThis|self|frames|parent|top|opener)\b/,
  /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|Navigator|navigator|location|history|localStorage|sessionStorage|indexedDB|caches)\b/,
  /\b(?:eval|Function|AsyncFunction|GeneratorFunction|Proxy|Reflect|importScripts)\b/,
  /\b(?:require|process|module|exports|Buffer|__dirname|__filename|child_process)\b/,
  /\b(?:setTimeout|setInterval|setImmediate|requestAnimationFrame|alert|confirm|prompt|postMessage)\b/,
  /\b(?:constructor|__proto__|prototype|getPrototypeOf|setPrototypeOf)\b/,
  /\bimport\s*\(|\bimport\s+[\w*{]/,
  /while\s*\(\s*(?:true|1)\s*\)|for\s*\(\s*;\s*;\s*\)/,
  /<\/script/i,
];

export interface CanvasPalette {
  bg: string;
  surface: string;
  border: string;
  ink: string;
  muted: string;
  accent: string;
  accentLight: string;
  accentDeep: string;
  accent2: string;
  isLight: boolean;
}

export interface CanvasState {
  W: number;
  H: number;
  t: number;
  time: number;
  frame: number;
  fps: number;
  duration: number;
  beatIndex: number;
  beatProgress: number;
  beatCount: number;
  palette: CanvasPalette;
  img: HTMLImageElement | null;
}

export function isCanvasCodeSafe(code: string): boolean {
  if (!code || code.length > 18_000) return false;
  return !FORBIDDEN_PATTERNS.some((re) => re.test(code));
}

export function compileSandboxedCanvasFn(
  code: string,
): ((ctx: CanvasRenderingContext2D, state: CanvasState, fx: ReturnType<typeof createBrowserCanvasHelpers>) => void) | null {
  if (!isCanvasCodeSafe(code)) return null;
  try {
    // 屏蔽敏感浏览器全局标识符（注意：strict 模式下不能将参数命名为 eval 或 arguments，eval 已由 isCanvasCodeSafe 静态拦截）
    const factory = new Function(
      "ctx",
      "state",
      "fx",
      "window",
      "document",
      "globalThis",
      "self",
      "fetch",
      "XMLHttpRequest",
      "WebSocket",
      "localStorage",
      "sessionStorage",
      "location",
      "navigator",
      "Function",
      `"use strict";\n${code}`,
    );
    return (ctx, state, fx) => {
      factory(
        ctx,
        state,
        fx,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      );
    };
  } catch {
    return null;
  }
}

export function createBrowserCanvasHelpers() {
  const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const map = (v: number, a: number, b: number, c: number, d: number) => lerp(c, d, clamp((v - a) / (b - a || 1), 0, 1));
  const prog = (t: number, s: number, e: number) => clamp((t - s) / Math.max(0.0001, e - s), 0, 1);
  const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
  const easeInOut = (t: number) => {
    const x = clamp(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const easeOutBack = (t: number) => {
    const x = clamp(t);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  };
  const spring = (t: number, damping = 0.55, freq = 10) => {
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
  const noise2D = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };
  const hexToRgba = (color: string, alpha = 1) => {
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
  const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 8) => {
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
  const glowLine = (
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color = "#D4AF6A",
    width = 2.5,
    progress = 1,
  ) => {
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
  const glowPath = (
    ctx: CanvasRenderingContext2D,
    pts: Array<[number, number]>,
    color = "#D4AF6A",
    width = 2.5,
    progress = 1,
    closed = false,
  ) => {
    if (!Array.isArray(pts) || pts.length < 2) return;
    const p = clamp(progress);
    if (p <= 0) return;
    const list = closed ? [...pts, pts[0]] : pts;
    let total = 0;
    const segs: number[] = [];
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
  const glowCircle = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    color = "#D4AF6A",
    fillAlpha = 0.2,
  ) => {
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
  const ring = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    color = "#D4AF6A",
    width = 1.5,
    dash: number[] = [],
  ) => {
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
  const arrow = (
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color = "#D4AF6A",
    width = 2.5,
    progress = 1,
  ) => {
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
  const glowText = (
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    opts: {
      size?: number;
      weight?: number | string;
      font?: string;
      align?: CanvasTextAlign;
      baseline?: CanvasTextBaseline;
      color?: string;
      glow?: boolean | string;
      glowBlur?: number;
      highlightBg?: string;
      maxWidth?: number;
      alpha?: number;
    } = {},
  ) => {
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
  const particles = (
    ctx: CanvasRenderingContext2D,
    count = 40,
    seed = 1,
    t = 0,
    opts: {
      x0?: number;
      y0?: number;
      w?: number;
      h?: number;
      speedX?: number;
      speedY?: number;
      minR?: number;
      maxR?: number;
      color?: string;
      alpha?: number;
      shape?: "circle" | "rain";
    } = {},
  ) => {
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
  const grid = (ctx: CanvasRenderingContext2D, W = 1920, H = 1080, step = 64, color = "rgba(212,175,106,0.08)") => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = 0; y <= H; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();
    ctx.restore();
  };
  const drawImage = (
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement | null,
    x: number,
    y: number,
    w: number,
    h: number,
    opts: { radius?: number; opacity?: number; zoom?: number; clipCircle?: boolean } = {},
  ) => {
    if (!img || !img.complete || !img.naturalWidth) return;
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
  const camera = (ctx: CanvasRenderingContext2D, W: number, H: number, x = 0, y = 0, zoom = 1, rot = 0) => {
    ctx.translate(W / 2, H / 2);
    if (rot) ctx.rotate(rot);
    if (zoom && zoom !== 1) ctx.scale(zoom, zoom);
    ctx.translate(-W / 2 - x, -H / 2 - y);
  };
  const vignette = (ctx: CanvasRenderingContext2D, W = 1920, H = 1080, strength = 0.65) => {
    ctx.save();
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, W * 0.62);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${clamp(strength)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  };
  return {
    clamp,
    lerp,
    map,
    prog,
    easeOut,
    easeInOut,
    easeOutBack,
    spring,
    rng,
    noise2D,
    hexToRgba,
    roundRect,
    glowLine,
    glowPath,
    glowCircle,
    ring,
    arrow,
    glowText,
    particles,
    grid,
    drawImage,
    camera,
    vignette,
  };
}
