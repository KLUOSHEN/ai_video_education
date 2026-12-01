"use client";

import type { SfxType } from "./types";

/**
 * 程序化生成轻量动漫音效 Data-URI WAV（零外部音频文件依赖，帧级确定性同步）。
 * 借鉴 SenseNova sound-design-and-narration.md：按动画事件点触发 pop / ding / whoosh / boing。
 */
const SAMPLE_RATE = 22050;

function encodePcm16ToDataUri(samples: Float32Array): string {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);

  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let off = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, Math.round(clamped * 32767), true);
    off += 2;
  }

  const bytes = new Uint8Array(buf);
  if (typeof window !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function buildPopSamples(): Float32Array {
  const dur = 0.14;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const p = i / n;
    const freq = 340 + 520 * Math.pow(p, 0.55);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.sin(Math.PI * Math.min(1, p / 0.18)) * Math.exp(-t * 24);
    out[i] = Math.sin(phase) * env * 0.55;
  }
  return out;
}

function buildDingSamples(): Float32Array {
  const dur = 0.52;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const attack = Math.min(1, t / 0.008);
    const decay1 = Math.exp(-t * 7.5);
    const decay2 = Math.exp(-t * 11.5);
    // 明亮 C6 + G6 顿悟双音铃声
    const s1 = Math.sin(2 * Math.PI * 1046.5 * t) * decay1;
    const s2 = Math.sin(2 * Math.PI * 1568.0 * t) * decay2 * 0.55;
    const s3 = Math.sin(2 * Math.PI * 2093.0 * t) * Math.exp(-t * 16) * 0.25;
    out[i] = (s1 + s2 + s3) * attack * 0.38;
  }
  return out;
}

function buildWhooshSamples(): Float32Array {
  const dur = 0.28;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  // 确定性伪随机种子，避免 SSR/CSR 不一致
  let seed = 133791;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const white = (seed / 0xffffffff) * 2 - 1;
    const p = i / n;
    const cutoff = 0.06 + 0.34 * Math.sin(Math.PI * p);
    lp += cutoff * (white - lp);
    const env = Math.sin(Math.PI * p) * Math.sin(Math.PI * p);
    out[i] = lp * env * 0.65;
  }
  return out;
}

function buildBoingSamples(): Float32Array {
  const dur = 0.32;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const p = i / n;
    const freq = 210 + 180 * Math.sin(p * Math.PI * 3.5) * Math.exp(-t * 4) + 140 * p;
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.min(1, t / 0.015) * Math.exp(-t * 7.5);
    out[i] = Math.sin(phase) * env * 0.48;
  }
  return out;
}

// ── 电影感知识大赏音效：低频重击 / 上升张力 / 钟表滴答 / 风铃 / 玻璃闪光 / 翻纸 / 打字机 ──

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

function buildBoomSamples(): Float32Array {
  const dur = 1.8;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const rnd = makeRng(9001);
  let phase = 0;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 38 + 82 * Math.exp(-t * 9);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const body = Math.sin(phase) * Math.min(1, t / 0.006) * Math.exp(-t * 2.1);
    lp += 0.08 * (rnd() - lp);
    const noise = lp * Math.exp(-t * 14) * 1.8;
    const sub = Math.sin(2 * Math.PI * 41 * t) * Math.exp(-t * 1.4) * 0.35 * Math.min(1, t / 0.05);
    out[i] = Math.tanh((body * 0.9 + noise + sub) * 1.25) * 0.82;
  }
  return out;
}

function buildRiserSamples(): Float32Array {
  const dur = 1.4;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const rnd = makeRng(4242);
  let phase = 0;
  let lp = 0;
  let hp = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const freq = 180 + 900 * p * p;
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const cutoff = 0.02 + 0.5 * p * p;
    const w = rnd();
    lp += cutoff * (w - lp);
    hp = lp - hp * 0.2;
    const env = Math.pow(p, 1.8) * (p > 0.96 ? (1 - p) / 0.04 : 1);
    out[i] = (hp * 0.55 + Math.sin(phase) * 0.18 + Math.sin(phase * 1.5) * 0.08) * env * 0.75;
  }
  return out;
}

function buildTickSamples(): Float32Array {
  const dur = 0.09;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const rnd = makeRng(77);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const click = Math.sin(2 * Math.PI * 2400 * t) * Math.exp(-t * 160);
    const wood = Math.sin(2 * Math.PI * 1150 * t) * Math.exp(-t * 70) * 0.6;
    out[i] = (click + wood + rnd() * Math.exp(-t * 400) * 0.4) * 0.42;
  }
  return out;
}

function buildChimeSamples(): Float32Array {
  const dur = 2.2;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const f0 = 880;
  const partials: Array<[number, number, number]> = [
    [1, 1, 2.2],
    [2.76, 0.42, 3.6],
    [5.4, 0.2, 6],
    [8.93, 0.08, 9],
  ];
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    let s = 0;
    for (const [ratio, amp, decay] of partials) {
      const f = f0 * ratio;
      if (f < SAMPLE_RATE / 2) s += Math.sin(2 * Math.PI * f * t) * amp * Math.exp(-t * decay);
    }
    out[i] = s * Math.min(1, t / 0.004) * 0.3;
  }
  return out;
}

function buildShimmerSamples(): Float32Array {
  const dur = 1.3;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const notes = [1318.5, 1568, 1975.5, 2349.3, 2637, 3136];
  notes.forEach((f, k) => {
    const start = Math.floor(k * 0.07 * SAMPLE_RATE);
    for (let i = start; i < n; i++) {
      const t = (i - start) / SAMPLE_RATE;
      out[i] += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 3.2) * Math.min(1, t / 0.01) * 0.11;
    }
  });
  return out;
}

function buildPaperSamples(): Float32Array {
  const dur = 0.55;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const rnd = makeRng(31337);
  let lp = 0;
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const w = rnd();
    lp += 0.35 * (w - lp);
    const hp = lp - prev;
    prev = lp;
    const flutter = 0.55 + 0.45 * Math.abs(Math.sin(p * Math.PI * 9 + Math.sin(p * 23)));
    const env = Math.sin(Math.PI * Math.min(1, p * 1.15)) * flutter;
    out[i] = hp * env * 1.4;
  }
  return out;
}

function buildTypeSamples(): Float32Array {
  const dur = 0.42;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const rnd = makeRng(2024);
  [0, 0.11, 0.24].forEach((onset, k) => {
    const start = Math.floor(onset * SAMPLE_RATE);
    for (let i = start; i < Math.min(n, start + 1200); i++) {
      const t = (i - start) / SAMPLE_RATE;
      out[i] +=
        (rnd() * Math.exp(-t * 260) * 0.7 + Math.sin(2 * Math.PI * (1800 - k * 220) * t) * Math.exp(-t * 120) * 0.5) * 0.45;
    }
  });
  return out;
}

function buildCoinSamples(): Float32Array {
  const dur = 0.34;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const split = Math.floor(0.08 * SAMPLE_RATE);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const f = i < split ? 987.77 : 1318.51; // B5 -> E6 classic 8-bit coin
    phase += (2 * Math.PI * f) / SAMPLE_RATE;
    const sq = Math.sin(phase) >= 0 ? 1 : -1;
    const env = i < split ? 0.55 : 0.55 * Math.exp(-(t - 0.08) * 11);
    out[i] = sq * env * 0.35;
  }
  return out;
}

function buildGlitchSamples(): Float32Array {
  const dur = 0.24;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const rnd = makeRng(8088);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const burst = Math.floor(t * 42) % 2 === 0 ? 1 : 0.25;
    const buzz = Math.sin(2 * Math.PI * (140 + (i % 19) * 90) * t);
    out[i] = (buzz * 0.45 + rnd() * 0.55) * burst * Math.exp(-t * 9) * 0.42;
  }
  return out;
}

const BUILDERS: Record<Exclude<SfxType, "none">, () => Float32Array> = {
  pop: buildPopSamples,
  ding: buildDingSamples,
  whoosh: buildWhooshSamples,
  boing: buildBoingSamples,
  boom: buildBoomSamples,
  riser: buildRiserSamples,
  tick: buildTickSamples,
  chime: buildChimeSamples,
  shimmer: buildShimmerSamples,
  paper: buildPaperSamples,
  type: buildTypeSamples,
  coin: buildCoinSamples,
  glitch: buildGlitchSamples,
};

const SFX_DURATION_SEC: Record<Exclude<SfxType, "none">, number> = {
  pop: 0.14,
  ding: 0.52,
  whoosh: 0.28,
  boing: 0.32,
  boom: 1.8,
  riser: 1.4,
  tick: 0.09,
  chime: 2.2,
  shimmer: 1.3,
  paper: 0.55,
  type: 0.42,
  coin: 0.34,
  glitch: 0.24,
};

/** 电影感音效默认音量（重击更响、点缀更轻） */
export const SFX_VOLUME: Record<Exclude<SfxType, "none">, number> = {
  pop: 0.34,
  ding: 0.34,
  whoosh: 0.34,
  boing: 0.34,
  boom: 0.62,
  riser: 0.4,
  tick: 0.45,
  chime: 0.38,
  shimmer: 0.32,
  paper: 0.42,
  type: 0.4,
  coin: 0.36,
  glitch: 0.34,
};

const cachedUris: Partial<Record<Exclude<SfxType, "none">, string>> = {};

export function getSfxDurationSec(type?: SfxType): number {
  if (!type || type === "none") return 0;
  return SFX_DURATION_SEC[type] || 0.5;
}

export function getAnimeSfxUri(type?: SfxType): string | null {
  if (!type || type === "none") return null;
  if (typeof btoa !== "function") return null;
  const builder = BUILDERS[type];
  if (!builder) return null;
  if (!cachedUris[type]) cachedUris[type] = encodePcm16ToDataUri(builder());
  return cachedUris[type] || null;
}

export const getSfxUri = getAnimeSfxUri;
