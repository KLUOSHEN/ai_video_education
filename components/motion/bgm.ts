"use client";

import type { BgmMood } from "./types";

/**
 * 升级版三幕剧作情绪电影配乐引擎（零外部版权风险、无缝循环）：
 * - 第 1 幕（0–33%）：毛毡钢琴独奏 + 极轻低音铺底，制造静谧悬念；
 * - 第 2 幕（33–67% · 37% 情绪切入点！）：深沉电影大鼓脉冲 + 饱满大提琴弦乐齐奏 + 推进琶音轰然切入；
 * - 第 3 幕（67–100%）：高八度主旋律升华，最后两小节撤鼓回归钢琴余韵收束。
 * 额外内置暖低通滤波（消除数字生硬毛刺）+ 轻微影厅空气感 + Schroeder 混响。
 */
const SR = 22050;
const TABLE_SIZE = 2048;

const NOTE_INDEX: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6,
  G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

function midiToFreq(m: number) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function chordToMidi(name: string): number[] {
  const m = name.match(/^([A-G](?:#|b)?)(.*)$/);
  const root = 48 + (NOTE_INDEX[m ? m[1] : "A"] ?? 9);
  const q = m ? m[2] : "m";
  let intervals = [0, 4, 7];
  if (q === "m") intervals = [0, 3, 7];
  else if (q === "m7") intervals = [0, 3, 7, 10];
  else if (q === "maj7") intervals = [0, 4, 7, 11];
  else if (q === "7") intervals = [0, 4, 7, 10];
  else if (q === "sus2") intervals = [0, 2, 7];
  else if (q === "sus4") intervals = [0, 5, 7];
  return intervals.map((iv) => root + iv);
}

interface MoodPreset {
  bpm: number;
  chords: string[]; // 16 or 24 bars for true 3-act emotional progression
  arpDiv: number;
  arpPattern: number[];
  arpOctave: number;
  /** Bar index when Act-2 pulse/drums drop in (~33-37% mark!) */
  act2Bar: number;
  /** Bar index when Act-3 melody climax enters */
  act3Bar: number;
  /** Bar index when drums drop out for poetic ending */
  outroBar: number;
  pulseEveryBeat: boolean;
  hatFromBar: number;
  brightness: number;
  padLevel: number;
  warmthCutoff: number;
}

const PRESETS: Record<BgmMood, MoodPreset> = {
  mystery: {
    bpm: 82,
    chords: [
      "Am", "Fmaj7", "C", "G", "Am", "Fmaj7", "Dm7", "E", // Act 1: solo felt piano + soft bass
      "Am", "F", "C", "G", "Dm7", "Am", "F", "E", // Act 2 (~33%): cello swell + deep heartbeat kick!
      "Am", "F", "C", "G", "Fmaj7", "Dm7", "E", "Am", // Act 3: soaring high motif + quiet piano outro
    ],
    arpDiv: 2,
    arpPattern: [0, 1, 2, 3, 2, 1, 2, 3],
    arpOctave: 2,
    act2Bar: 8,
    act3Bar: 16,
    outroBar: 22,
    pulseEveryBeat: false,
    hatFromBar: 12,
    brightness: 0.52,
    padLevel: 0.2,
    warmthCutoff: 0.36,
  },
  wonder: {
    bpm: 94,
    chords: [
      "C", "G", "Am", "Fmaj7", "C", "G", "F", "G",
      "Am", "F", "C", "G", "Am", "F", "Dm7", "G",
      "C", "G", "Am", "F", "C", "G", "Fmaj7", "C",
    ],
    arpDiv: 2,
    arpPattern: [0, 2, 1, 3, 2, 1, 3, 2],
    arpOctave: 2,
    act2Bar: 8,
    act3Bar: 14,
    outroBar: 22,
    pulseEveryBeat: false,
    hatFromBar: 10,
    brightness: 0.72,
    padLevel: 0.19,
    warmthCutoff: 0.44,
  },
  tension: {
    bpm: 106,
    chords: [
      "Dm", "Bb", "Gm", "A", "Dm", "Bb", "C", "A",
      "Dm", "Bb", "Gm", "A", "Bb", "C", "Dm", "A",
      "Dm", "Bb", "Gm", "A", "Bb", "Gm", "A", "Dm",
    ],
    arpDiv: 4,
    arpPattern: [0, 1, 2, 1, 0, 1, 2, 3],
    arpOctave: 1,
    act2Bar: 4,
    act3Bar: 12,
    outroBar: 22,
    pulseEveryBeat: true,
    hatFromBar: 8,
    brightness: 0.62,
    padLevel: 0.19,
    warmthCutoff: 0.42,
  },
  calm: {
    bpm: 74,
    chords: [
      "Fmaj7", "Em7", "Dm7", "Cmaj7", "Fmaj7", "Em7", "Dm7", "G",
      "Fmaj7", "G", "Am", "Em7", "Fmaj7", "Dm7", "G", "Cmaj7",
      "Fmaj7", "Em7", "Dm7", "Cmaj7", "Fmaj7", "G", "Cmaj7", "Cmaj7",
    ],
    arpDiv: 2,
    arpPattern: [0, 2, 3, 1, 2, 3, 1, 2],
    arpOctave: 2,
    act2Bar: 8,
    act3Bar: 14,
    outroBar: 21,
    pulseEveryBeat: false,
    hatFromBar: 99,
    brightness: 0.44,
    padLevel: 0.21,
    warmthCutoff: 0.32,
  },
  guzheng: {
    bpm: 68,
    chords: [
      "Dsus2", "Asus4", "Bm", "Gsus2", "Dsus2", "Em7", "Asus4", "Dsus2",
      "Bm", "Gsus2", "Dsus2", "Asus4", "Em7", "Gsus2", "Asus4", "Dsus2",
    ],
    arpDiv: 2,
    arpPattern: [0, 2, 1, 3, 4, 2, 1, 0],
    arpOctave: 2,
    act2Bar: 6,
    act3Bar: 10,
    outroBar: 14,
    pulseEveryBeat: false,
    hatFromBar: 99,
    brightness: 0.68,
    padLevel: 0.15,
    warmthCutoff: 0.48,
  },
  synthwave: {
    bpm: 112,
    chords: [
      "Am", "F", "C", "G", "Am", "F", "Dm", "E",
      "Am", "F", "C", "G", "F", "G", "Am", "E",
    ],
    arpDiv: 4,
    arpPattern: [0, 1, 2, 3, 2, 1, 0, 2],
    arpOctave: 1,
    act2Bar: 4,
    act3Bar: 8,
    outroBar: 15,
    pulseEveryBeat: true,
    hatFromBar: 4,
    brightness: 0.9,
    padLevel: 0.2,
    warmthCutoff: 0.58,
  },
  chiptune: {
    bpm: 124,
    chords: [
      "C", "G", "Am", "F", "C", "G", "F", "G",
      "Am", "F", "C", "G", "F", "G", "C", "C",
    ],
    arpDiv: 4,
    arpPattern: [0, 2, 1, 2, 3, 2, 1, 0],
    arpOctave: 2,
    act2Bar: 4,
    act3Bar: 8,
    outroBar: 15,
    pulseEveryBeat: true,
    hatFromBar: 2,
    brightness: 1.0,
    padLevel: 0.09,
    warmthCutoff: 0.78,
  },
  // 欢快少儿木琴/尤克里里律动（英语启蒙 & 黏土/综艺/农场）
  playful: {
    bpm: 112,
    chords: [
      "C", "G", "Am", "F", "C", "F", "G", "C",
      "F", "C", "G", "Am", "F", "G", "C", "C",
    ],
    arpDiv: 2,
    arpPattern: [0, 2, 3, 2, 1, 2, 3, 1],
    arpOctave: 2,
    act2Bar: 2,
    act3Bar: 8,
    outroBar: 15,
    pulseEveryBeat: false,
    hatFromBar: 0,
    brightness: 0.85,
    padLevel: 0.12,
    warmthCutoff: 0.56,
  },
};

function buildTable(harmonics: number[]): Float32Array {
  const t = new Float32Array(TABLE_SIZE);
  let peak = 0;
  for (let i = 0; i < TABLE_SIZE; i++) {
    const ph = (i / TABLE_SIZE) * Math.PI * 2;
    let s = 0;
    harmonics.forEach((a, h) => {
      s += Math.sin(ph * (h + 1)) * a;
    });
    t[i] = s;
    peak = Math.max(peak, Math.abs(s));
  }
  for (let i = 0; i < TABLE_SIZE; i++) t[i] /= peak || 1;
  return t;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function addNote(
  buf: Float32Array,
  table: Float32Array,
  startSec: number,
  durSec: number,
  freq: number,
  amp: number,
  attack: number,
  release: number,
  decayRate = 0,
  vibrato = 0,
) {
  const len = buf.length;
  const start = Math.floor(startSec * SR);
  const total = Math.floor((durSec + release) * SR);
  const inc = (freq * TABLE_SIZE) / SR;
  let phase = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SR;
    let env = t < attack ? t / attack : 1;
    if (decayRate > 0) env *= Math.exp(-t * decayRate);
    if (t > durSec) env *= Math.max(0, 1 - (t - durSec) / release);
    if (env <= 0.0001 && t > attack) {
      if (t > durSec) break;
      continue;
    }
    const vib = vibrato > 0 ? 1 + vibrato * Math.sin(2 * Math.PI * 5.0 * t) * Math.min(1, t / 0.55) : 1;
    phase += inc * vib;
    const idx = phase & (TABLE_SIZE - 1);
    buf[(start + i) % len] += table[idx] * env * amp;
  }
}

function addDeepKick(buf: Float32Array, startSec: number, amp: number) {
  const len = buf.length;
  const start = Math.floor(startSec * SR);
  const n = Math.floor(0.55 * SR);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 38 + 68 * Math.exp(-t * 22);
    phase += (2 * Math.PI * f) / SR;
    const thump = Math.sin(phase) * Math.exp(-t * 6.2) * Math.min(1, t / 0.004);
    const sub = Math.sin(2 * Math.PI * 44 * t) * Math.exp(-t * 4.5) * 0.35;
    buf[(start + i) % len] += (thump + sub) * amp;
  }
}

function addHat(buf: Float32Array, startSec: number, amp: number, r: () => number) {
  const len = buf.length;
  const start = Math.floor(startSec * SR);
  const n = Math.floor(0.055 * SR);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const w = r() * 2 - 1;
    const hp = w - prev;
    prev = w;
    buf[(start + i) % len] += hp * Math.exp(-t * 75) * amp;
  }
}

function applyReverbAndWarmth(dry: Float32Array, wet: number, cutoff: number): Float32Array {
  const len = dry.length;
  const combDelays = [1116, 1188, 1277, 1356].map((d) => Math.floor((d * SR) / 44100));
  const apDelays = [556, 441].map((d) => Math.floor((d * SR) / 44100));
  const combs = combDelays.map((d) => ({ buf: new Float32Array(d), idx: 0, store: 0 }));
  const aps = apDelays.map((d) => ({ buf: new Float32Array(d), idx: 0 }));
  const feedback = 0.85;
  const damp = 0.34;
  const out = new Float32Array(len);
  let lp = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < len; i++) {
      const x = dry[i] * 0.28;
      let acc = 0;
      for (const c of combs) {
        const y = c.buf[c.idx];
        c.store = y * (1 - damp) + c.store * damp;
        c.buf[c.idx] = x + c.store * feedback;
        c.idx = (c.idx + 1) % c.buf.length;
        acc += y;
      }
      for (const a of aps) {
        const bufOut = a.buf[a.idx];
        const y = -acc + bufOut;
        a.buf[a.idx] = acc + bufOut * 0.5;
        a.idx = (a.idx + 1) % a.buf.length;
        acc = y;
      }
      if (pass === 1) {
        const raw = dry[i] * (1 - wet * 0.38) + acc * wet;
        lp += cutoff * (raw - lp);
        out[i] = lp;
      }
    }
  }
  return out;
}

export interface RenderedBgm {
  samples: Float32Array;
  durationSec: number;
}

export function renderBgmSamples(mood: BgmMood): RenderedBgm {
  const p = PRESETS[mood] || PRESETS.mystery;
  const beat = 60 / p.bpm;
  const bar = beat * 4;
  const bars = p.chords.length;
  const durationSec = bar * bars;
  const len = Math.floor(durationSec * SR);
  const dry = new Float32Array(len);
  const r = rng(mood.length * 7919 + p.bpm);

  const b = p.brightness;
  const isChip = mood === "chiptune";
  const isGuzheng = mood === "guzheng";
  // 温暖毛毡钢琴 + 柔和拉弦大提琴音色
  const padTable = isChip
    ? buildTable([1, 0, 0.33, 0, 0.2, 0, 0.14])
    : buildTable([1, 0.48 * b, 0.26 * b, 0.14 * b * b, 0.07 * b * b]);
  const pianoTable = isChip
    ? buildTable([1, 0, 0.45, 0, 0.25, 0, 0.16])
    : isGuzheng
      ? buildTable([1, 0.62, 0.38, 0.24, 0.14, 0.08])
      : buildTable([1, 0.34 * b + 0.08, 0.12, 0.05 * b]);
  const celloTable = buildTable([1, 0.58, 0.34, 0.18, 0.09, 0.04]);
  const melodyTable = isChip ? buildTable([1, 0, 0.5, 0, 0.28]) : buildTable([1, 0.24, 0.09, 0.03]);

  p.chords.forEach((name, bi) => {
    const notes = chordToMidi(name);
    const t0 = bi * bar;
    const inAct2 = bi >= p.act2Bar && bi < p.outroBar;
    const inAct3 = bi >= p.act3Bar && bi < p.outroBar;
    const inOutro = bi >= p.outroBar;

    // 1. 弦乐/大提琴铺底：Act 1 极轻，Act 2/3 饱满涌起！
    const padGain = inOutro ? p.padLevel * 0.65 : inAct3 ? p.padLevel * 1.45 : inAct2 ? p.padLevel * 1.15 : p.padLevel * 0.45;
    notes.forEach((m) => {
      const f = midiToFreq(m + 12);
      addNote(dry, padTable, t0, bar, f * 0.997, padGain / notes.length, 0.85, 1.3, 0, 0.0035);
      addNote(dry, padTable, t0, bar, f * 1.003, padGain / notes.length, 1.05, 1.3, 0, 0.0035);
    });

    // 2. 低音大提琴长音：Act 2 起双八度加厚
    const root = notes[0] - 12;
    const bassGain = inAct2 ? 0.28 : 0.16;
    addNote(dry, celloTable, t0, bar * 0.96, midiToFreq(root), bassGain, 0.18, 0.6, 0.25, 0.0025);
    if (inAct2) {
      addNote(dry, celloTable, t0, bar * 0.48, midiToFreq(root - 12), 0.14, 0.06, 0.45, 0.4);
    }

    // 3. 毛毡钢琴琶音：Act 1 稀疏克制（每拍 1 音），Act 2/3 全速推进！
    const activeDiv = inAct2 || isChip ? p.arpDiv : 1;
    const steps = 4 * activeDiv;
    const stepDur = beat / activeDiv;
    const arpNotes = [...notes, notes[0] + 12, notes[1] + 12];
    for (let s = 0; s < steps; s++) {
      const idx = p.arpPattern[s % p.arpPattern.length] % arpNotes.length;
      const m = arpNotes[idx] + 12 * p.arpOctave - 12;
      const vel = (s % activeDiv === 0 ? 0.13 : 0.085) * (inOutro ? 0.72 : 1) * (0.86 + r() * 0.28);
      addNote(dry, pianoTable, t0 + s * stepDur, stepDur * 1.15, midiToFreq(m), vel, 0.008, 1.1, 2.2);
    }

    // 4. Act 3 情感主旋律（高音区温柔抒情动机，直击泪点/起鸡皮疙瘩）
    if (inAct3) {
      const m1 = notes[(bi * 2) % notes.length] + 24;
      const m2 = notes[(bi + 1) % notes.length] + 24;
      addNote(dry, melodyTable, t0, beat * 1.85, midiToFreq(m1), 0.11, 0.04, 1.5, 0.9, 0.0045);
      addNote(dry, melodyTable, t0 + beat * 2.0, beat * 1.8, midiToFreq(m2), 0.085, 0.04, 1.4, 1.0, 0.004);
    }

    // 5. Act 2 37% 节点深沉电影脉冲大鼓切入！
    if (inAct2) {
      for (let k = 0; k < 4; k++) {
        if (p.pulseEveryBeat || k === 0 || k === 2) {
          addDeepKick(dry, t0 + k * beat, (k === 0 ? 0.38 : 0.24) * (inAct3 ? 1.15 : 1));
        }
      }
    }

    // 6. 高潮段细腻沙锤律动
    if (bi >= p.hatFromBar && !inOutro) {
      for (let k = 0; k < 8; k++) addHat(dry, t0 + k * (beat / 2), k % 2 === 1 ? 0.048 : 0.022, r);
    }
  });

  // 极轻微电影院空气感底噪（-52dB），让混音自然不干涩
  if (!isChip) {
    let air = 0;
    for (let i = 0; i < len; i++) {
      air += 0.04 * ((r() * 2 - 1) - air);
      dry[i] += air * 0.0055;
    }
  }

  const mixed = applyReverbAndWarmth(dry, 0.36, p.warmthCutoff);
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(mixed[i]));
  const gain = 0.86 / (peak || 1);
  for (let i = 0; i < len; i++) mixed[i] = Math.tanh(mixed[i] * gain * 1.15);
  return { samples: mixed, durationSec: len / SR };
}

function encodeWavBlob(samples: Float32Array): Blob {
  const dataSize = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const w = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  w(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  w(8, "WAVE");
  w(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SR, true);
  view.setUint32(28, SR * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  w(36, "data");
  view.setUint32(40, dataSize, true);
  let off = 44;
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(off, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
    off += 2;
  }
  return new Blob([buf], { type: "audio/wav" });
}

const cache: Partial<Record<BgmMood, { url: string; durationSec: number }>> = {};

export function getBgmTrack(mood: BgmMood): { url: string; durationSec: number } | null {
  if (typeof window === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) return null;
  if (!cache[mood]) {
    const { samples, durationSec } = renderBgmSamples(mood);
    cache[mood] = { url: URL.createObjectURL(encodeWavBlob(samples)), durationSec };
  }
  return cache[mood] || null;
}

export const BGM_MOODS: BgmMood[] = ["mystery", "wonder", "tension", "calm", "guzheng", "synthwave", "chiptune", "playful"];
