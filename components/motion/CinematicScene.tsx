"use client";

import React, { useMemo } from "react";
import katex from "katex";
import { AbsoluteFill, Easing, Img, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { CinematicAccent, CinematicProps, CinematicVisual, ComputedBeatRange, VibeStyleId } from "./types";
import { LATIN, resolveVibeStyle, SERIF, VibeBackdrop, type VibeStyleSpec } from "./vibeStyles";

/**
 * Vibe 知识大赏多风格渲染引擎（16 种视觉母版 × 8 套跨家族风格）
 * 每套风格共享统一语义 token 与专属画框/纹理/字体/动效语言，既支持暗调电影感也支持水墨宣纸/瑞士杂志等浅色纸本风格。
 */

export const CINE = {
  bg: "#0B0A09",
  gold: "#D4AF6A",
  goldLight: "#EBCF95",
  goldDeep: "#9C7A3F",
  cream: "#F1E7D3",
  muted: "#8C8273",
  red: "#C85A3A",
  redLight: "#E27A52",
};

const EASE_OUT = Easing.out(Easing.cubic);

function prog(frame: number, start: number, dur = 18): number {
  if (!Number.isFinite(start)) return 0;
  return interpolate(frame, [start, start + dur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT,
  });
}

function accentColor(spec: VibeStyleSpec, a?: CinematicAccent, fallback?: string): string {
  if (a === "red") return spec.accent2;
  if (a === "cream") return spec.ink;
  if (a === "gold") return spec.accent;
  return fallback || spec.accent;
}

function hasCjk(s: string): boolean {
  return /[\u3400-\u9fff]/.test(s);
}

function renderTex(latex: string, displayMode: boolean): string {
  const cleaned = String(latex || "").trim().replace(/^\$+|\$+$/g, "");
  if (!cleaned) return "";
  try {
    return katex.renderToString(cleaned, { displayMode, throwOnError: false, strict: false, trust: false });
  } catch {
    return cleaned.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
}

interface CountSpec {
  prefix: string;
  value: number;
  decimals: number;
  commas: boolean;
  suffix: string;
}

function parseCount(v: string): CountSpec | null {
  const m = String(v || "").trim().match(/^([^\d-]*)(-?[\d,]*\.?\d+)(.*)$/);
  if (!m) return null;
  const raw = m[2];
  const value = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  const decimals = raw.includes(".") ? raw.split(".")[1].length : 0;
  const suffix = m[3] || "";
  if (Math.abs(value) < 10 && !suffix.trim().startsWith("%") && decimals === 0) return null;
  return { prefix: m[1] || "", value, decimals, commas: raw.includes(",") || Math.abs(value) >= 10000, suffix };
}

function formatCount(spec: CountSpec, t: number): string {
  const v = spec.value * t;
  let s = v.toFixed(spec.decimals);
  if (spec.commas) {
    const [int, dec] = s.split(".");
    s = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (dec ? "." + dec : "");
  }
  return `${spec.prefix}${s}${spec.suffix}`;
}

function computeRevealFrames(beats: ComputedBeatRange[], count: number): number[] {
  const out: number[] = new Array(count).fill(Infinity);
  beats.forEach((b, bi) => {
    const r = b.beat.action?.reveal ?? Math.min(count, bi + 1);
    for (let i = 0; i < Math.min(count, r); i++) {
      if (!Number.isFinite(out[i])) out[i] = b.localStart;
    }
  });
  const seen: Record<number, number> = {};
  return out.map((f) => {
    if (!Number.isFinite(f)) return f;
    const k = seen[f] || 0;
    seen[f] = k + 1;
    return f + (f === 0 ? 12 : 4) + k * 7;
  });
}

interface VisualCtx {
  frame: number;
  fps: number;
  dur: number;
  beats: ComputedBeatRange[];
  curIdx: number;
  focus: number | null;
  spec: VibeStyleSpec;
  imageUrl?: string;
}

// Re-export legacy names cleanly backed by VibeBackdrop
export const CinematicBackdrop: React.FC<{ styleId?: VibeStyleId; sceneIndex?: number; topic?: string }> = ({
  styleId = "obsidian-gold",
  sceneIndex = 0,
  topic = "",
}) => <VibeBackdrop styleId={styleId} sceneIndex={sceneIndex} topic={topic} />;

export const CinematicWatermark: React.FC<{ styleId?: VibeStyleId }> = ({ styleId = "obsidian-gold" }) => {
  const spec = resolveVibeStyle(styleId);
  if (styleId === "ink-paper" || styleId === "blueprint") return null; // 自带印章/专利图签
  return (
    <div
      style={{
        position: "absolute",
        right: 72,
        bottom: 46,
        display: "flex",
        alignItems: "center",
        gap: 10,
        color: spec.muted,
        fontFamily: spec.bodyFont,
        fontSize: 19,
        letterSpacing: 4,
        opacity: 0.78,
      }}
    >
      <span
        style={{
          width: 22,
          height: 22,
          border: `1.5px solid ${spec.accent}`,
          borderRadius: styleId === "pixel" ? 0 : 4,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 12,
          color: spec.accent,
        }}
      >
        栈
      </span>
      栈知映
    </div>
  );
};

// ═════════════════════════════ Header & caption ═════════════════════════════

const EraHeader: React.FC<{ era?: string; place?: string; frame: number; spec: VibeStyleSpec }> = ({
  era,
  place,
  frame,
  spec,
}) => {
  if (!era && !place) return null;
  const p = prog(frame, 6, 24);
  const line = prog(frame, 12, 28);
  const cjk = era ? hasCjk(era) : false;
  const neonFlicker =
    spec.id === "neon-cyber" && frame < 14
      ? [0.2, 1, 0.3, 1, 0.4, 1][Math.floor(frame / 2.5) % 6]
      : 1;
  return (
    <div
      style={{
        position: "absolute",
        left: 96,
        top: spec.id === "editorial" || spec.id === "pixel" ? 84 : 68,
        opacity: p * neonFlicker,
        filter: spec.strokeFilter,
      }}
    >
      {era && (
        <div
          style={{
            fontFamily: cjk ? spec.displayFont : spec.latinFont,
            fontSize: cjk ? 52 : 74,
            fontWeight: cjk ? 700 : 600,
            color: spec.accent,
            letterSpacing: cjk ? 5 : 4,
            lineHeight: 1,
            textShadow:
              spec.id === "neon-cyber"
                ? `0 0 18px ${spec.accent}, 0 0 40px ${spec.accent}66`
                : spec.id === "pixel"
                  ? "4px 4px 0 #090714"
                  : spec.isLight
                    ? "none"
                    : `0 0 24px ${spec.accent}33`,
          }}
        >
          {era}
        </div>
      )}
      <div
        style={{
          width: 280 * line,
          height: spec.id === "editorial" || spec.id === "pixel" ? 3 : 1.5,
          background: `linear-gradient(90deg, ${spec.accent}, transparent)`,
          margin: "14px 0 10px",
        }}
      />
      {place && (
        <div
          style={{
            fontFamily: spec.bodyFont,
            fontSize: 23,
            color: spec.ink,
            opacity: 0.85,
            letterSpacing: 3,
          }}
        >
          {place}
        </div>
      )}
    </div>
  );
};

const SourceNote: React.FC<{ source?: string; sourceZh?: string; frame: number; spec: VibeStyleSpec }> = ({
  source,
  sourceZh,
  frame,
  spec,
}) => {
  if (!source && !sourceZh) return null;
  const p = prog(frame, 18, 26);
  return (
    <div
      style={{
        position: "absolute",
        right: 96,
        top: spec.id === "editorial" || spec.id === "pixel" ? 88 : 78,
        textAlign: "right",
        opacity: p * 0.9,
        maxWidth: 620,
      }}
    >
      {source && (
        <div
          style={{
            fontFamily: spec.latinFont,
            fontStyle: spec.id === "pixel" || spec.id === "blueprint" ? "normal" : "italic",
            fontSize: 20,
            color: spec.muted,
            letterSpacing: 1,
          }}
        >
          {source}
        </div>
      )}
      {sourceZh && (
        <div
          style={{
            fontFamily: spec.bodyFont,
            fontSize: 22,
            color: spec.accentLight,
            opacity: spec.isLight ? 0.95 : 0.88,
            marginTop: 6,
            letterSpacing: 2,
          }}
        >
          {sourceZh}
        </div>
      )}
    </div>
  );
};

function splitEmphasis(text: string, emphasis: string[]): Array<{ t: string; em: boolean }> {
  const words = emphasis.filter((w) => w && text.includes(w));
  if (!words.length) return [{ t: text, em: false }];
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return text
    .split(re)
    .filter(Boolean)
    .map((t) => ({ t, em: words.includes(t) }));
}

const Caption: React.FC<{ beat: ComputedBeatRange; frame: number; spec: VibeStyleSpec; big?: boolean }> = ({
  beat,
  frame,
  spec,
  big,
}) => {
  const text = beat.beat.narration || "";
  if (!text) return null;
  const local = frame - beat.localStart;
  const dur = beat.localEnd - beat.localStart;
  const out = interpolate(local, [dur - 10, dur], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const chars = Array.from(text);
  const perChar = Math.min(1.25, 24 / Math.max(1, chars.length));
  const segs = splitEmphasis(text, beat.beat.action?.emphasis || []);
  let k = 0;

  const isPillCaption = spec.id === "pixel" || spec.id === "investigation";
  return (
    <div
      style={{
        position: "absolute",
        left: 140,
        right: 140,
        bottom: big ? 136 : 106,
        display: "flex",
        justifyContent: "center",
        opacity: out,
      }}
    >
      <div
        style={{
          textAlign: "center",
          fontFamily: spec.displayFont,
          fontSize: big ? 56 : 44,
          fontWeight: spec.isLight || spec.id === "pixel" || spec.id === "neon-cyber" ? 700 : 500,
          letterSpacing: spec.id === "pixel" ? 2 : 3,
          lineHeight: 1.45,
          color: spec.ink,
          textShadow: spec.captionShadow,
          ...(isPillCaption
            ? {
                background: spec.surface,
                border: `${spec.id === "pixel" ? 3 : 1.5}px solid ${spec.border}`,
                padding: "14px 36px",
                boxShadow: spec.id === "pixel" ? "6px 6px 0 #090714" : "0 14px 40px rgba(0,0,0,0.65)",
              }
            : {}),
        }}
      >
        {segs.map((seg, si) => (
          <span
            key={si}
            style={{
              color: seg.em ? (spec.id === "investigation" ? "#111" : spec.accentLight) : undefined,
              background: seg.em && (spec.id === "investigation" || spec.id === "editorial")
                ? spec.id === "investigation"
                  ? "#FFD60A"
                  : spec.highlightFill
                : undefined,
              padding: seg.em && (spec.id === "investigation" || spec.id === "editorial") ? "0 8px" : undefined,
              borderRadius: seg.em && spec.id === "investigation" ? 4 : undefined,
              textShadow: seg.em && spec.id === "investigation" ? "none" : undefined,
            }}
          >
            {Array.from(seg.t).map((ch) => {
              const p = prog(local, 3 + k++ * perChar, 11);
              return (
                <span
                  key={k}
                  style={{
                    display: "inline-block",
                    opacity: p,
                    transform: `translateY(${(1 - p) * 9}px)`,
                    whiteSpace: "pre",
                  }}
                >
                  {ch}
                </span>
              );
            })}
          </span>
        ))}
      </div>
    </div>
  );
};

// ═════════════════════════════ NEW VIRAL VIBE KINDS ═════════════════════════════

/**
 * 1. HeroArtVisual：把 Qwen-Image 3.0 绘制的风格化插画放到视觉 C 位（配对应风格画框 + 动态标注点 + 胶片/卷轴/拍立得入场）
 */
const HeroArtVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "hero-art" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, fps, dur, beats, focus, spec, imageUrl } = ctx;
  const callouts = v.callouts || [];
  const rf = computeRevealFrames(beats, Math.max(1, callouts.length));
  const enter = spring({ frame: frame - 4, fps, config: { damping: 18, stiffness: 68 } });
  const kb = frame / Math.max(1, dur);

  // 风格化画框外观
  const isScroll = spec.id === "ink-paper";
  const isPolaroid = spec.id === "investigation";
  const isPixel = spec.id === "pixel";
  const isEditorial = spec.id === "editorial";
  const isNeon = spec.id === "neon-cyber";

  const boxW = isEditorial ? 920 : 1140;
  const boxH = isEditorial ? 540 : 570;
  const boxLeft = isEditorial ? 820 : (1920 - boxW) / 2;
  const boxTop = 215;

  const unroll = isScroll ? prog(frame, 6, 36) : 1;

  return (
    <AbsoluteFill>
      {/* Editorial 左侧大栏位标题；其他风格居中顶部/底部标签 */}
      {isEditorial && (
        <div
          style={{
            position: "absolute",
            left: 100,
            top: 250,
            width: 650,
            opacity: enter,
            transform: `translateY(${(1 - enter) * 24}px)`,
          }}
        >
          {v.tag && (
            <div
              style={{
                display: "inline-block",
                background: spec.accent,
                color: "#FFF",
                fontFamily: spec.monoFont,
                fontSize: 16,
                letterSpacing: 3,
                padding: "6px 14px",
                marginBottom: 22,
                fontWeight: 700,
              }}
            >
              {v.tag}
            </div>
          )}
          <div
            style={{
              fontFamily: spec.displayFont,
              fontSize: 72,
              fontWeight: 900,
              color: spec.ink,
              lineHeight: 1.2,
              letterSpacing: 3,
            }}
          >
            {v.headline}
          </div>
          <div style={{ width: 96, height: 5, background: spec.accent, margin: "28px 0" }} />
          {v.caption && (
            <div style={{ fontFamily: spec.bodyFont, fontSize: 28, color: spec.muted, lineHeight: 1.7 }}>
              {v.caption}
            </div>
          )}
        </div>
      )}

      {/* 主插画舞台框 */}
      <div
        style={{
          position: "absolute",
          left: boxLeft,
          top: boxTop,
          width: boxW,
          height: boxH,
          opacity: enter,
          transform: `scale(${0.94 + 0.06 * enter}) rotate(${isPolaroid ? -1.4 : 0}deg)`,
          background: isPolaroid ? "#EFE6D0" : spec.surface,
          padding: isPolaroid ? "18px 18px 54px 18px" : isPixel ? 6 : 0,
          border: isNeon
            ? `2px solid ${spec.accent}`
            : isPixel
              ? `4px solid ${spec.accent}`
              : `1.5px solid ${spec.border}`,
          boxShadow: isNeon
            ? `0 0 36px ${spec.accent}44, inset 0 0 24px ${spec.accent2}22`
            : isPixel
              ? "10px 10px 0 #090714"
              : isPolaroid
                ? "0 28px 70px rgba(0,0,0,0.75)"
                : "0 24px 64px rgba(0,0,0,0.45)",
          clipPath: isScroll ? `inset(0 0 0 ${(1 - unroll) * 100}%)` : undefined,
        }}
      >
        {/* 调查风格顶部半透明胶带 */}
        {isPolaroid && (
          <div
            style={{
              position: "absolute",
              left: "44%",
              top: -16,
              width: 130,
              height: 32,
              background: "rgba(235, 208, 132, 0.58)",
              transform: "rotate(2deg)",
              zIndex: 5,
            }}
          />
        )}

        <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", background: spec.bg }}>
          {imageUrl ? (
            <Img
              src={imageUrl}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: `scale(${1.08 - 0.06 * kb}) translate(${-10 + 20 * kb}px, ${5 - 10 * kb}px)`,
                filter: spec.imgFilter,
                imageRendering: isPixel ? "pixelated" : undefined,
              }}
            />
          ) : (
            /* 无图时渲染风格化几何主视觉，确保零留白 */
            <svg width="100%" height="100%" viewBox="0 0 1140 570" style={{ display: "block" }}>
              <defs>
                <radialGradient id="heroFallbackGlow" cx="50%" cy="48%" r="55%">
                  <stop offset="0%" stopColor={spec.accent} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={spec.bg} stopOpacity={0} />
                </radialGradient>
              </defs>
              <rect width={1140} height={570} fill="url(#heroFallbackGlow)" />
              {[130, 210, 290].map((r, i) => (
                <circle
                  key={r}
                  cx={570}
                  cy={285}
                  r={r}
                  fill="none"
                  stroke={i % 2 === 0 ? spec.accent : spec.accent2}
                  strokeOpacity={0.38}
                  strokeWidth={1.6}
                  strokeDasharray={i === 1 ? "6 10" : "none"}
                  transform={`rotate(${frame * (i % 2 === 0 ? 0.18 : -0.14)} 570 285)`}
                />
              ))}
              <text
                x={570}
                y={302}
                textAnchor="middle"
                fontFamily={spec.displayFont}
                fontSize={58}
                fontWeight={700}
                fill={spec.ink}
              >
                {v.headline}
              </text>
            </svg>
          )}

          {/* 底部轻微渐隐条，衬托画内标题 */}
          {!isEditorial && (
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                padding: "46px 34px 20px",
                background: spec.isLight
                  ? "linear-gradient(180deg, transparent 0%, rgba(243,236,220,0.88) 100%)"
                  : "linear-gradient(180deg, transparent 0%, rgba(10,10,12,0.86) 100%)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-end",
              }}
            >
              <div>
                {v.tag && (
                  <div style={{ fontFamily: spec.monoFont, fontSize: 15, color: spec.accent, letterSpacing: 3, marginBottom: 4 }}>
                    {v.tag}
                  </div>
                )}
                <div style={{ fontFamily: spec.displayFont, fontSize: 34, fontWeight: 700, color: spec.ink, letterSpacing: 2 }}>
                  {v.headline}
                </div>
              </div>
              {v.caption && (
                <div style={{ fontFamily: spec.bodyFont, fontSize: 20, color: spec.muted, maxWidth: 460, textAlign: "right" }}>
                  {v.caption}
                </div>
              )}
            </div>
          )}

          {/* 动态锚点标注（带脉冲环 / 红笔圈注） */}
          {callouts.map((c, i) => {
            const cp = prog(frame, rf[i], 20);
            if (cp <= 0) return null;
            const isFocus = focus === i;
            const leftPct = Math.max(12, Math.min(88, c.x));
            const topPct = Math.max(14, Math.min(82, c.y));
            const pulse = 0.5 + 0.5 * Math.sin(frame / 7 + i);
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  transform: `translate(-50%, -50%) scale(${0.8 + 0.2 * cp})`,
                  opacity: cp,
                  zIndex: 6,
                }}
              >
                {/* 脉冲圈 / 红笔调查圈 */}
                <div
                  style={{
                    width: isPolaroid ? 58 : 28,
                    height: isPolaroid ? 58 : 28,
                    borderRadius: "50%",
                    border: `${isPolaroid ? 3.5 : 2.5}px solid ${isFocus || isPolaroid ? spec.accent2 : spec.accent}`,
                    boxShadow: `0 0 ${14 + pulse * 14}px ${spec.accent2}88`,
                    transform: `scale(${1 + pulse * 0.14})`,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: leftPct > 62 ? -220 : 38,
                    top: -12,
                    width: 210,
                    padding: "8px 12px",
                    background: spec.isLight ? "rgba(246,241,231,0.94)" : "rgba(12,14,18,0.9)",
                    border: `1.5px solid ${isFocus ? spec.accent2 : spec.accent}`,
                    borderRadius: isPixel ? 0 : 6,
                    color: spec.ink,
                    fontFamily: spec.bodyFont,
                  }}
                >
                  <div style={{ fontSize: 17, fontWeight: 700, color: isFocus ? spec.accent2 : spec.accent }}>{c.label}</div>
                  {c.detail && <div style={{ fontSize: 14, color: spec.muted, marginTop: 3, lineHeight: 1.4 }}>{c.detail}</div>}
                </div>
              </div>
            );
          })}
        </div>

        {/* 调查模式底部拍立得手写标注条 */}
        {isPolaroid && (
          <div
            style={{
              position: "absolute",
              left: 24,
              right: 24,
              bottom: 12,
              display: "flex",
              justifyContent: "space-between",
              fontFamily: spec.monoFont,
              fontSize: 16,
              color: "#2A2420",
              fontWeight: 700,
            }}
          >
            <span>EXHIBIT · {v.headline}</span>
            <span style={{ color: "#B3261E" }}>● VERIFIED</span>
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

/**
 * 2. BalanceVisual：物理弹簧因果天平（两难、失衡、代价与翻转的杀手级隐喻）
 */
const BalanceVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "balance" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, fps, beats, curIdx, spec } = ctx;
  const cur = beats[curIdx];
  const prev = curIdx > 0 ? beats[curIdx - 1] : null;
  const defaultTiltFor = (i: number) => (i === 0 ? (v.initialTilt ?? -0.75) : i === beats.length - 1 ? 0.8 : 0);
  const targetTilt = typeof cur?.beat.action?.tilt === "number" ? cur.beat.action.tilt : defaultTiltFor(curIdx);
  const fromTilt =
    prev && typeof prev.beat.action?.tilt === "number"
      ? prev.beat.action.tilt
      : prev
        ? defaultTiltFor(curIdx - 1)
        : 0;
  const local = Math.max(0, frame - (cur?.localStart ?? 0));
  const sp = spring({ frame: local, fps, config: { damping: 11, stiffness: 55, mass: 1.2 } });
  const tilt = fromTilt + (targetTilt - fromTilt) * sp;
  const angleDeg = tilt * 15;
  const rad = (angleDeg * Math.PI) / 180;

  const cx = 960;
  const cy = 470;
  const arm = 370;
  const lx = cx - Math.cos(rad) * arm;
  const ly = cy - Math.sin(rad) * arm;
  const rx = cx + Math.cos(rad) * arm;
  const ry = cy + Math.sin(rad) * arm;
  const rope = 128;

  const enter = prog(frame, 4, 24);
  const leftHeavy = tilt < -0.15;
  const rightHeavy = tilt > 0.15;

  return (
    <AbsoluteFill style={{ opacity: enter, filter: spec.strokeFilter }}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {/* 支点底座 */}
        <line x1={cx - 180} y1={740} x2={cx + 180} y2={740} stroke={spec.accent} strokeWidth={3} strokeOpacity={0.65} />
        <polygon points={`${cx},${cy} ${cx - 46},740 ${cx + 46},740`} fill={spec.surface} stroke={spec.accent} strokeWidth={2.5} />
        {/* 杠杆横梁 */}
        <line x1={lx} y1={ly} x2={rx} y2={ry} stroke={spec.accent} strokeWidth={6} strokeLinecap="round" />
        <circle cx={cx} cy={cy} r={14} fill={spec.accent} stroke={spec.bg} strokeWidth={3} />
        {/* 左盘吊绳与托盘 */}
        <line x1={lx} y1={ly} x2={lx - 92} y2={ly + rope} stroke={spec.muted} strokeWidth={2} />
        <line x1={lx} y1={ly} x2={lx + 92} y2={ly + rope} stroke={spec.muted} strokeWidth={2} />
        <path
          d={`M ${lx - 130} ${ly + rope} Q ${lx} ${ly + rope + 34} ${lx + 130} ${ly + rope} Z`}
          fill={leftHeavy ? spec.accent2 : spec.accent}
          fillOpacity={0.28}
          stroke={leftHeavy ? spec.accent2 : spec.accent}
          strokeWidth={2.5}
        />
        {/* 右盘吊绳与托盘 */}
        <line x1={rx} y1={ry} x2={rx - 92} y2={ry + rope} stroke={spec.muted} strokeWidth={2} />
        <line x1={rx} y1={ry} x2={rx + 92} y2={ry + rope} stroke={spec.muted} strokeWidth={2} />
        <path
          d={`M ${rx - 130} ${ry + rope} Q ${rx} ${ry + rope + 34} ${rx + 130} ${ry + rope} Z`}
          fill={rightHeavy ? spec.accent : spec.accent2}
          fillOpacity={0.28}
          stroke={rightHeavy ? spec.accent : spec.accent2}
          strokeWidth={2.5}
        />
        {v.fulcrum && (
          <text x={cx} y={782} textAnchor="middle" fontFamily={spec.bodyFont} fontSize={26} fill={spec.muted} letterSpacing={4}>
            {v.fulcrum}
          </text>
        )}
      </svg>

      {/* 左托盘内容 */}
      <div
        style={{
          position: "absolute",
          left: lx - 175,
          top: ly + rope - 168,
          width: 350,
          textAlign: "center",
          transform: `scale(${leftHeavy ? 1.05 : 0.96})`,
        }}
      >
        <div style={{ fontFamily: spec.displayFont, fontSize: 34, fontWeight: 700, color: leftHeavy ? spec.accent2 : spec.ink }}>
          {v.left.label}
        </div>
        {v.left.value && (
          <div style={{ fontFamily: spec.latinFont, fontSize: 54, fontWeight: 700, color: leftHeavy ? spec.accent2 : spec.accent, marginTop: 4 }}>
            {v.left.value}
          </div>
        )}
        {v.left.sub && <div style={{ fontFamily: spec.bodyFont, fontSize: 21, color: spec.muted, marginTop: 6 }}>{v.left.sub}</div>}
      </div>

      {/* 右托盘内容 */}
      <div
        style={{
          position: "absolute",
          left: rx - 175,
          top: ry + rope - 168,
          width: 350,
          textAlign: "center",
          transform: `scale(${rightHeavy ? 1.05 : 0.96})`,
        }}
      >
        <div style={{ fontFamily: spec.displayFont, fontSize: 34, fontWeight: 700, color: rightHeavy ? spec.accentLight : spec.ink }}>
          {v.right.label}
        </div>
        {v.right.value && (
          <div style={{ fontFamily: spec.latinFont, fontSize: 54, fontWeight: 700, color: rightHeavy ? spec.accent : spec.muted, marginTop: 4 }}>
            {v.right.value}
          </div>
        )}
        {v.right.sub && <div style={{ fontFamily: spec.bodyFont, fontSize: 21, color: spec.muted, marginTop: 6 }}>{v.right.sub}</div>}
      </div>
    </AbsoluteFill>
  );
};

/**
 * 3. KineticVisual：爆款节奏冲击大字卡（关键词荧光/红块/霓虹横扫）
 */
const KineticVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "kinetic" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, fps, beats, focus, spec } = ctx;
  const lines = v.lines || [];
  const rf = computeRevealFrames(beats, lines.length);
  const top = 510 - lines.length * 76;

  return (
    <AbsoluteFill style={{ filter: spec.strokeFilter }}>
      {v.kicker && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: top - 64,
            textAlign: "center",
            fontFamily: spec.monoFont,
            fontSize: 22,
            letterSpacing: 8,
            color: spec.accent,
            opacity: prog(frame, 4, 18),
          }}
        >
          {v.kicker}
        </div>
      )}
      {lines.map((ln, i) => {
        const sp = Number.isFinite(rf[i]) ? spring({ frame: frame - rf[i], fps, config: { damping: 14, stiffness: 120 } }) : 0;
        if (sp <= 0.01) return null;
        const isFocus = focus === i;
        const dim = focus != null && !isFocus ? 0.36 : 1;
        const hlColor = accentColor(spec, ln.accent, i === lines.length - 1 ? spec.accent2 : spec.accent);
        const segs = ln.highlight ? splitEmphasis(ln.text, [ln.highlight]) : [{ t: ln.text, em: false }];
        const sweep = prog(frame, rf[i] + 8, 18);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: 160,
              right: 160,
              top: top + i * 144,
              textAlign: "center",
              fontFamily: spec.displayFont,
              fontSize: ln.text.length > 14 ? 64 : 84,
              fontWeight: 800,
              letterSpacing: 6,
              color: spec.ink,
              opacity: sp * dim,
              transform: `scale(${0.86 + 0.14 * sp}) translateY(${(1 - sp) * 28}px)`,
              textShadow: spec.id === "pixel" ? "5px 5px 0 #090714" : spec.id === "neon-cyber" ? `0 0 24px ${hlColor}66` : "none",
            }}
          >
            {segs.map((s, si) =>
              s.em ? (
                <span key={si} style={{ position: "relative", display: "inline-block", padding: "0 16px", color: spec.isLight ? "#FFF" : spec.id === "investigation" ? "#111" : spec.bg }}>
                  <span
                    style={{
                      position: "absolute",
                      inset: "6px 0",
                      background: hlColor,
                      transformOrigin: "left center",
                      transform: `scaleX(${sweep})`,
                      borderRadius: spec.id === "pixel" ? 0 : 6,
                      zIndex: -1,
                    }}
                  />
                  {s.t}
                </span>
              ) : (
                <span key={si}>{s.t}</span>
              ),
            )}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

// ═════════════════════════════ EXISTING 13 VISUAL KINDS (STYLE-AWARE) ═════════════════════════════

const PIP_LAYOUT: Record<number, Array<[number, number]>> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

type Vec3 = [number, number, number];
function rotXY(v: Vec3, ax: number, ay: number): Vec3 {
  const [x, y, z] = v;
  const cy = Math.cos(ay), sy = Math.sin(ay);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cx = Math.cos(ax), sx = Math.sin(ax);
  const y2 = y * cx - z1 * sx;
  const z2 = y * sx + z1 * cx;
  return [x1, y2, z2];
}

const Cube: React.FC<{ frame: number; size: number; faces?: string[]; spec: VibeStyleSpec }> = ({ frame, size, faces, spec }) => {
  const ax = (-22 + 7 * Math.sin(frame / 50)) * (Math.PI / 180);
  const ay = (32 + frame * 0.55) * (Math.PI / 180);
  const half = size / 2;
  const light: Vec3 = [-0.45, -0.62, 0.64];
  const defs: Array<{ n: Vec3; tf: string; pips: number }> = [
    { n: [0, 0, 1], tf: `translateZ(${half}px)`, pips: 1 },
    { n: [0, 0, -1], tf: `rotateY(180deg) translateZ(${half}px)`, pips: 6 },
    { n: [1, 0, 0], tf: `rotateY(90deg) translateZ(${half}px)`, pips: 3 },
    { n: [-1, 0, 0], tf: `rotateY(-90deg) translateZ(${half}px)`, pips: 4 },
    { n: [0, -1, 0], tf: `rotateX(90deg) translateZ(${half}px)`, pips: 5 },
    { n: [0, 1, 0], tf: `rotateX(-90deg) translateZ(${half}px)`, pips: 2 },
  ];
  return (
    <div style={{ width: size, height: size, perspective: 1600 }}>
      <div
        style={{
          width: size,
          height: size,
          position: "relative",
          transformStyle: "preserve-3d",
          transform: `rotateX(${(ax * 180) / Math.PI}deg) rotateY(${(ay * 180) / Math.PI}deg)`,
        }}
      >
        {defs.map((d, i) => {
          const n = rotXY(d.n, ax, ay);
          const lit = Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
          const shade = 0.58 - lit * 0.58;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                inset: 0,
                transform: d.tf,
                borderRadius: spec.id === "pixel" ? 0 : size * 0.14,
                background:
                  spec.id === "neon-cyber"
                    ? "radial-gradient(circle at 35% 30%, #2B1055 0%, #12082A 65%, #070314 100%)"
                    : spec.id === "blueprint"
                      ? "radial-gradient(circle at 35% 30%, #1C5A9E 0%, #113B6C 70%, #0A2546 100%)"
                      : "radial-gradient(circle at 35% 30%, #FBF5E8 0%, #EADFC8 55%, #CDBF9F 100%)",
                border: spec.id === "neon-cyber" || spec.id === "blueprint" ? `2px solid ${spec.accent}` : "none",
                boxShadow: "inset 0 0 24px rgba(120, 96, 60, 0.4)",
                backfaceVisibility: "hidden",
                overflow: "hidden",
              }}
            >
              {faces && faces[i] ? (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: hasCjk(faces[i]) ? spec.displayFont : spec.latinFont,
                    fontSize: size * (faces[i].length > 2 ? 0.25 : 0.42),
                    fontWeight: 700,
                    color: i === 0 ? spec.accent2 : spec.id === "neon-cyber" || spec.id === "blueprint" ? spec.accent : "#3A2E22",
                  }}
                >
                  {faces[i]}
                </div>
              ) : (
                PIP_LAYOUT[d.pips].map(([gx, gy], k) => (
                  <div
                    key={k}
                    style={{
                      position: "absolute",
                      width: size * (d.pips === 1 ? 0.2 : 0.15),
                      height: size * (d.pips === 1 ? 0.2 : 0.15),
                      borderRadius: spec.id === "pixel" ? 0 : "50%",
                      left: size * (0.22 + gx * 0.28) - size * (d.pips === 1 ? 0.1 : 0.075),
                      top: size * (0.22 + gy * 0.28) - size * (d.pips === 1 ? 0.1 : 0.075),
                      background: d.pips === 1 ? spec.accent2 : spec.id === "neon-cyber" || spec.id === "blueprint" ? spec.accent : "#261E16",
                    }}
                  />
                ))
              )}
              <div style={{ position: "absolute", inset: 0, background: `rgba(18, 12, 6, ${shade * (spec.isLight ? 0.4 : 1)})` }} />
            </div>
          );
        })}
      </div>
    </div>
  );
};

const Coin: React.FC<{ frame: number; size: number; faces?: string[]; spec: VibeStyleSpec }> = ({ frame, size, faces, spec }) => {
  const ay = frame * 1.6;
  const front = faces?.[0] || "1";
  const back = faces?.[1] || "0";
  const layers = 12;
  const cosA = Math.cos((ay * Math.PI) / 180);
  return (
    <div style={{ width: size, height: size, perspective: 1400 }}>
      <div
        style={{
          width: size,
          height: size,
          position: "relative",
          transformStyle: "preserve-3d",
          transform: `rotateX(${12 + 6 * Math.sin(frame / 40)}deg) rotateY(${ay}deg)`,
        }}
      >
        {Array.from({ length: layers }, (_, i) => {
          const z = -9 + (18 * i) / (layers - 1);
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: "50%",
                transform: `translateZ(${z}px)`,
                background: spec.accentDeep,
              }}
            />
          );
        })}
        {[
          { label: front, tf: "translateZ(9.5px)", lit: Math.max(0, cosA) },
          { label: back, tf: "rotateY(180deg) translateZ(9.5px)", lit: Math.max(0, -cosA) },
        ].map((f, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: "50%",
              transform: f.tf,
              backfaceVisibility: "hidden",
              background: `radial-gradient(circle at 35% 30%, ${spec.accentLight} 0%, ${spec.accent} 52%, ${spec.accentDeep} 100%)`,
              border: `6px solid ${spec.accentDeep}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: hasCjk(f.label) ? spec.displayFont : spec.latinFont,
              fontWeight: 800,
              fontSize: size * (f.label.length > 2 ? 0.22 : 0.4),
              color: spec.bg,
              filter: `brightness(${0.78 + f.lit * 0.35})`,
            }}
          >
            {f.label}
          </div>
        ))}
      </div>
    </div>
  );
};

const Orb: React.FC<{ frame: number; size: number; spec: VibeStyleSpec }> = ({ frame, size, spec }) => {
  const c = size / 2 + 80;
  const W = size + 160;
  const orbits = [
    { rx: size * 0.82, ry: size * 0.22, rot: -18, speed: 0.9, color: spec.accentLight },
    { rx: size * 0.72, ry: size * 0.3, rot: 34, speed: -0.65, color: spec.accent2 },
    { rx: size * 0.92, ry: size * 0.14, rot: 76, speed: 0.5, color: spec.accent },
  ];
  const arc = (o: (typeof orbits)[number], front: boolean) => {
    const pts: string[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = front ? (Math.PI * i) / 40 : Math.PI + (Math.PI * i) / 40;
      pts.push(`${(o.rx * Math.cos(t)).toFixed(1)},${(o.ry * Math.sin(t)).toFixed(1)}`);
    }
    return `M ${pts.join(" L ")}`;
  };
  return (
    <svg width={W} height={W} style={{ overflow: "visible" }}>
      <defs>
        <radialGradient id={`orbFill-${spec.id}`} cx="36%" cy="30%" r="70%">
          <stop offset="0%" stopColor={spec.accentLight} />
          <stop offset="40%" stopColor={spec.accent} />
          <stop offset="80%" stopColor={spec.accentDeep} />
          <stop offset="100%" stopColor={spec.bg} />
        </radialGradient>
      </defs>
      {orbits.map((o, i) => (
        <path key={`b${i}`} d={arc(o, false)} transform={`translate(${c} ${c}) rotate(${o.rot})`} fill="none" stroke={o.color} strokeOpacity={0.28} strokeWidth={1.6} />
      ))}
      <circle cx={c} cy={c} r={size * 0.35} fill={`url(#orbFill-${spec.id})`} />
      {orbits.map((o, i) => {
        const t = (frame * o.speed * Math.PI) / 90 + i;
        const x = o.rx * Math.cos(t);
        const y = o.ry * Math.sin(t);
        const front = Math.sin(t) > 0;
        return (
          <g key={`f${i}`} transform={`translate(${c} ${c}) rotate(${o.rot})`}>
            <path d={arc(o, true)} fill="none" stroke={o.color} strokeOpacity={0.65} strokeWidth={1.8} />
            <circle cx={x} cy={y} r={front ? 7 : 4.5} fill={o.color} opacity={front ? 1 : 0.35} />
          </g>
        );
      })}
    </svg>
  );
};

const HookVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "hook" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, fps, spec } = ctx;
  const enter = spring({ frame: frame - 6, fps, config: { damping: 18, stiffness: 60, mass: 1.1 } });
  const float = Math.sin(frame / 22) * 14;
  const size = v.object === "orb" ? 280 : v.object === "glyph" ? 280 : 230;
  let obj: React.ReactNode;
  if (v.object === "cube") obj = <Cube frame={frame} size={size} faces={v.faces} spec={spec} />;
  else if (v.object === "coin") obj = <Coin frame={frame} size={size + 20} faces={v.faces} spec={spec} />;
  else if (v.object === "orb") obj = <Orb frame={frame} size={size} spec={spec} />;
  else {
    const g = v.glyph || "?";
    obj = (
      <div
        style={{
          fontFamily: hasCjk(g) ? spec.displayFont : spec.latinFont,
          fontSize: g.length > 2 ? 170 : 280,
          fontWeight: 700,
          lineHeight: 1,
          color: spec.accent,
          transform: `perspective(1200px) rotateY(${Math.sin(frame / 45) * 20}deg)`,
          textShadow: spec.id === "pixel" ? "8px 8px 0 #090714" : spec.isLight ? "none" : `0 0 36px ${spec.accent}66`,
        }}
      >
        {g}
      </div>
    );
  }
  const shadowScale = 1 - float / 140;
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: 260,
          right: 260,
          top: 696,
          height: 1.5,
          background: `linear-gradient(90deg, transparent, ${spec.accent}66, transparent)`,
          opacity: enter,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 960 - 165 * shadowScale,
          top: 678,
          width: 330 * shadowScale,
          height: 34,
          borderRadius: "50%",
          background: spec.isLight
            ? "radial-gradient(ellipse, rgba(35,30,26,0.24) 0%, transparent 70%)"
            : "radial-gradient(ellipse, rgba(0,0,0,0.72) 0%, transparent 70%)",
          opacity: enter,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 396 - size / 2 + float,
          display: "flex",
          justifyContent: "center",
          opacity: enter,
          transform: `scale(${0.72 + 0.28 * enter})`,
        }}
      >
        {obj}
      </div>
      {v.label && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 730,
            textAlign: "center",
            fontFamily: hasCjk(v.label) ? spec.bodyFont : spec.latinFont,
            fontSize: 23,
            letterSpacing: 11,
            color: spec.muted,
            opacity: prog(frame, 28, 28),
          }}
        >
          {v.label}
        </div>
      )}
    </AbsoluteFill>
  );
};

const TimelineVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "timeline" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, beats, focus, spec } = ctx;
  const n = v.events.length;
  const rf = computeRevealFrames(beats, n);
  const x0 = 220;
  const x1 = 1700;
  const y = 500;
  const xs = v.events.map((_, i) => (n === 1 ? 960 : x0 + 60 + ((x1 - x0 - 120) * i) / (n - 1)));
  const axis = prog(frame, 4, 36);
  let lit = -1;
  rf.forEach((f, i) => {
    if (frame >= f) lit = i;
  });
  const litX = lit >= 0 ? xs[lit] : x0;
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible", filter: spec.strokeFilter }}>
      <line x1={x0} y1={y} x2={x0 + (x1 - x0) * axis} y2={y} stroke={spec.accent} strokeOpacity={0.32} strokeWidth={2} />
      <line x1={x0} y1={y} x2={litX} y2={y} stroke={spec.accent} strokeWidth={3} />
      {v.events.map((e, i) => {
        const p = prog(frame, rf[i], 20);
        if (p <= 0) return null;
        const isFocus = focus === i;
        const dim = focus != null && !isFocus ? 0.42 : 1;
        const pulse = isFocus ? 0.5 + 0.5 * Math.sin(frame / 8) : 0;
        const cjkYear = hasCjk(e.year);
        return (
          <g key={i} opacity={p * dim} transform={`translate(0 ${(1 - p) * 16})`}>
            <line x1={xs[i]} y1={y - 68} x2={xs[i]} y2={y - 14} stroke={spec.accent} strokeOpacity={0.45} strokeWidth={1.4} />
            {isFocus && <circle cx={xs[i]} cy={y} r={20 + pulse * 10} fill="none" stroke={spec.accent2} strokeOpacity={0.6 - pulse * 0.3} strokeWidth={2} />}
            <circle cx={xs[i]} cy={y} r={isFocus ? 10 : 7} fill={isFocus ? spec.accent2 : spec.accent} stroke={spec.bg} strokeWidth={2} />
            <text
              x={xs[i]}
              y={y - 90}
              textAnchor="middle"
              fontFamily={cjkYear ? spec.displayFont : spec.latinFont}
              fontSize={cjkYear ? 38 : 54}
              fontWeight={700}
              fill={isFocus ? spec.accent2 : spec.accent}
            >
              {e.year}
            </text>
            <text x={xs[i]} y={y + 56} textAnchor="middle" fontFamily={spec.displayFont} fontSize={29} fontWeight={600} fill={spec.ink}>
              {e.label}
            </text>
            {e.sub && (
              <text x={xs[i]} y={y + 94} textAnchor="middle" fontFamily={spec.bodyFont} fontSize={21} fill={spec.muted}>
                {e.sub}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
};

const CompareVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "compare" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, beats, focus, curIdx, spec } = ctx;
  const n = v.items.length;
  const rf = computeRevealFrames(beats, n);
  const colW = n === 3 ? 500 : 620;
  const showVerdict = Boolean(v.verdict) && curIdx === beats.length - 1 && beats.length > 1;
  const vp = showVerdict ? prog(frame, beats[beats.length - 1].localStart + 6, 24) : 0;
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, top: 245, display: "flex", justifyContent: "center" }}>
        {v.items.map((it, i) => {
          const p = prog(frame, rf[i], 22);
          const isFocus = focus === i;
          const dim = focus != null && !isFocus ? 0.36 : 1;
          const countSpec = parseCount(it.value);
          const countT = prog(frame, rf[i] + 4, 34);
          const color = accentColor(spec, it.accent, i === 1 && n === 2 ? spec.accent2 : spec.accent);
          return (
            <React.Fragment key={i}>
              {i > 0 && (
                <div
                  style={{
                    width: 1.5,
                    height: 370 * p,
                    marginTop: 28,
                    background: `linear-gradient(180deg, transparent, ${spec.border}, transparent)`,
                  }}
                />
              )}
              <div
                style={{
                  width: colW,
                  textAlign: "center",
                  opacity: p * dim,
                  transform: `translateY(${(1 - p) * 24}px) scale(${isFocus ? 1.05 : 1})`,
                }}
              >
                <div style={{ fontFamily: spec.displayFont, fontSize: 33, fontWeight: 600, color: spec.ink, letterSpacing: 5, opacity: 0.88 }}>
                  {it.label}
                </div>
                <div
                  style={{
                    fontFamily: hasCjk(it.value) ? spec.displayFont : spec.latinFont,
                    fontSize: it.value.length > 6 ? 88 : 122,
                    fontWeight: 700,
                    color,
                    margin: "18px 0 14px",
                    lineHeight: 1.05,
                    textShadow: spec.id === "pixel" ? "5px 5px 0 #090714" : spec.isLight ? "none" : `0 0 32px ${color}44`,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {countSpec ? formatCount(countSpec, countT) : it.value}
                </div>
                {it.sub && (
                  <div style={{ fontFamily: spec.bodyFont, fontSize: 25, color: spec.muted, lineHeight: 1.6, padding: "0 28px" }}>
                    {it.sub}
                  </div>
                )}
              </div>
            </React.Fragment>
          );
        })}
      </div>
      {showVerdict && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 745,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 26,
            opacity: vp,
          }}
        >
          <div style={{ width: 110 * vp, height: 1.5, background: spec.accent }} />
          <div style={{ fontFamily: spec.displayFont, fontSize: 33, fontWeight: 700, color: spec.accentLight, letterSpacing: 4 }}>
            {v.verdict}
          </div>
          <div style={{ width: 110 * vp, height: 1.5, background: spec.accent }} />
        </div>
      )}
    </AbsoluteFill>
  );
};

interface TreeLayoutNode {
  id: string;
  label: string;
  parent?: string;
  depth: number;
  x: number;
  y: number;
  leaf: boolean;
  accent?: CinematicAccent;
}

function layoutTree(nodes: Extract<CinematicVisual, { kind: "tree" }>["nodes"]): { list: TreeLayoutNode[]; maxDepth: number } {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const children = new Map<string, string[]>();
  const roots: string[] = [];
  nodes.forEach((n) => {
    if (n.parent && byId.has(n.parent) && n.parent !== n.id) {
      const arr = children.get(n.parent) || [];
      arr.push(n.id);
      children.set(n.parent, arr);
    } else roots.push(n.id);
  });
  const out = new Map<string, TreeLayoutNode>();
  let leafCursor = 0;
  let maxDepth = 0;
  const visit = (id: string, depth: number, guard: Set<string>) => {
    if (guard.has(id)) return;
    guard.add(id);
    const n = byId.get(id)!;
    maxDepth = Math.max(maxDepth, depth);
    const kids = (children.get(id) || []).filter((k) => !guard.has(k));
    const node: TreeLayoutNode = { id, label: n.label, parent: n.parent, depth, x: 0, y: 0, leaf: kids.length === 0, accent: n.accent };
    out.set(id, node);
    if (!kids.length) node.y = leafCursor++;
    else {
      kids.forEach((k) => visit(k, depth + 1, guard));
      const ys = kids.map((k) => out.get(k)?.y ?? 0);
      node.y = (Math.min(...ys) + Math.max(...ys)) / 2;
    }
  };
  const guard = new Set<string>();
  roots.forEach((r) => visit(r, 0, guard));
  const leaves = Math.max(1, leafCursor);
  const top = 230;
  const bottom = 775;
  const list = Array.from(out.values());
  list.forEach((n) => {
    n.x = 440 + (maxDepth === 0 ? 0 : ((1480 - 440) * n.depth) / maxDepth);
    n.y = leaves === 1 ? 500 : top + ((bottom - top) * n.y) / (leaves - 1);
  });
  return { list, maxDepth };
}

const TreeVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "tree" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, beats, curIdx, spec } = ctx;
  const { list, maxDepth } = useMemo(() => layoutTree(v.nodes), [v.nodes]);
  const levels = maxDepth + 1;
  const rf = computeRevealFrames(beats, levels);
  const byId = new Map(list.map((n) => [n.id, n]));
  const pathSet = new Set(beats[curIdx]?.beat.action?.path || []);
  const pathP = prog(frame, (beats[curIdx]?.localStart ?? 0) + 8, 28);
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible", filter: spec.strokeFilter }}>
      {list.map((n) => {
        if (!n.parent || !byId.has(n.parent)) return null;
        const p = byId.get(n.parent)!;
        const draw = prog(frame, rf[n.depth], 24);
        if (draw <= 0) return null;
        const mx = (p.x + n.x) / 2;
        const d = `M ${p.x} ${p.y} C ${mx} ${p.y}, ${mx} ${n.y}, ${n.x} ${n.y}`;
        const onPath = pathSet.has(n.id) && pathSet.has(p.id);
        const len = Math.hypot(n.x - p.x, n.y - p.y) * 1.25;
        return (
          <g key={`e-${n.id}`}>
            <path d={d} fill="none" stroke={spec.accent} strokeOpacity={0.55} strokeWidth={1.8} strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
            {onPath && <path d={d} fill="none" stroke={spec.accent2} strokeWidth={3.6} strokeDasharray={len} strokeDashoffset={len * (1 - pathP)} />}
          </g>
        );
      })}
      {list.map((n) => {
        const p = prog(frame, rf[n.depth] + 10, 18);
        if (p <= 0) return null;
        const onPath = pathSet.has(n.id);
        const color = onPath ? spec.accent2 : accentColor(spec, n.accent, spec.accent);
        const isRoot = n.depth === 0;
        const lx = isRoot ? n.x - 22 : n.leaf ? n.x + 22 : n.x;
        const ly = isRoot || n.leaf ? n.y + 9 : n.y - 18;
        const anchor = isRoot ? "end" : n.leaf ? "start" : "middle";
        return (
          <g key={`n-${n.id}`} opacity={p}>
            <circle cx={n.x} cy={n.y} r={onPath ? 9 : isRoot ? 8 : 6} fill={color} stroke={spec.bg} strokeWidth={2} />
            <text
              x={lx}
              y={ly}
              textAnchor={anchor}
              fontFamily={hasCjk(n.label) ? spec.bodyFont : spec.latinFont}
              fontSize={isRoot ? 31 : n.leaf ? 25 : 22}
              fontWeight={onPath ? 700 : 500}
              fill={onPath ? spec.accent2 : n.leaf ? spec.ink : spec.muted}
            >
              {n.label}
            </text>
          </g>
        );
      })}
      {v.note && (
        <text x={960} y={845} textAnchor="middle" fontFamily={spec.bodyFont} fontSize={25} fill={spec.muted} opacity={prog(frame, rf[levels - 1] + 18, 22)}>
          {v.note}
        </text>
      )}
    </svg>
  );
};

function smoothPath(pts: Array<[number, number]>): string {
  if (pts.length < 2) return "";
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

const BarsVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "bars" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, fps, beats, focus, spec } = ctx;
  const n = v.bars.length;
  const rf = computeRevealFrames(beats, n);
  const left = 380;
  const right = 1540;
  const base = 755;
  const maxH = 390;
  const maxV = Math.max(1, ...v.bars.map((b) => b.value));
  const slot = (right - left) / n;
  const bw = Math.min(110, slot * 0.62);
  const tops: Array<[number, number]> = [];
  const lastStart = beats[beats.length - 1]?.localStart ?? 0;
  const curveP = v.curve ? prog(frame, Math.max(lastStart, (rf[n - 1] || 0) + 18) + 4, 44) : 0;
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible", filter: spec.strokeFilter }}>
      <defs>
        <linearGradient id={`barA-${spec.id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={spec.accentLight} />
          <stop offset="100%" stopColor={spec.accentDeep} />
        </linearGradient>
        <linearGradient id={`barB-${spec.id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={spec.accent2} />
          <stop offset="100%" stopColor={spec.accentDeep} />
        </linearGradient>
      </defs>
      {v.title && (
        <text x={960} y={248} textAnchor="middle" fontFamily={spec.displayFont} fontSize={32} fontWeight={600} fill={spec.accent} letterSpacing={4} opacity={prog(frame, 8, 22)}>
          {v.title}
        </text>
      )}
      <line x1={left - 30} y1={base} x2={left - 30 + (right - left + 60) * prog(frame, 4, 28)} y2={base} stroke={spec.accent} strokeOpacity={0.55} strokeWidth={2} />
      {v.bars.map((b, i) => {
        const g = Number.isFinite(rf[i]) ? spring({ frame: frame - rf[i], fps, config: { damping: 16, stiffness: 70 } }) : 0;
        const h = (Math.max(0, b.value) / maxV) * maxH;
        const cx = left + slot * (i + 0.5);
        tops.push([cx, base - h]);
        if (g <= 0.001) return null;
        const isFocus = focus === i;
        const dim = focus != null && !isFocus ? 0.42 : 1;
        return (
          <g key={i} opacity={dim}>
            <rect
              x={cx - bw / 2}
              y={base - h * g}
              width={bw}
              height={h * g}
              fill={isFocus ? `url(#barB-${spec.id})` : `url(#barA-${spec.id})`}
              rx={spec.id === "pixel" ? 0 : 2}
            />
            <text x={cx} y={base + 38} textAnchor="middle" fontFamily={hasCjk(b.label) ? spec.bodyFont : spec.latinFont} fontSize={23} fill={spec.muted}>
              {b.label}
            </text>
            <text
              x={cx}
              y={base - h * g - 14}
              textAnchor="middle"
              fontFamily={spec.latinFont}
              fontSize={27}
              fontWeight={700}
              fill={isFocus ? spec.accent2 : spec.ink}
              opacity={Math.min(1, g)}
            >
              {b.display || `${b.value}${v.unit || ""}`}
            </text>
          </g>
        );
      })}
      {v.curve && curveP > 0 && tops.length > 1 && (
        <path
          d={smoothPath(tops.map(([x, y]) => [x, y - 6]))}
          fill="none"
          stroke={spec.accent2}
          strokeWidth={3.2}
          strokeDasharray={3000}
          strokeDashoffset={3000 * (1 - curveP)}
        />
      )}
    </svg>
  );
};

const QuoteVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "quote" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, spec } = ctx;
  const segs = splitEmphasis(v.text, v.keywords || []);
  const chars = Array.from(v.text);
  const per = Math.min(1.5, 48 / Math.max(1, chars.length));
  let k = 0;
  const authorP = prog(frame, 12 + chars.length * per + 8, 22);
  return (
    <AbsoluteFill>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, opacity: spec.isLight ? 0.1 : 0.16 }}>
        <g transform={`rotate(${frame * 0.06} 960 470)`}>
          {[180, 300, 430].map((r, i) => (
            <ellipse key={r} cx={960} cy={470} rx={r * 1.6} ry={r * 0.55} fill="none" stroke={spec.accent} strokeWidth={1.2} transform={`rotate(${i * 28} 960 470)`} />
          ))}
        </g>
      </svg>
      <div
        style={{
          position: "absolute",
          left: 240,
          top: 210,
          fontFamily: LATIN,
          fontSize: 240,
          color: spec.accent,
          opacity: 0.16 * prog(frame, 4, 28),
          lineHeight: 1,
        }}
      >
        “
      </div>
      <div
        style={{
          position: "absolute",
          left: 290,
          right: 290,
          top: 325,
          textAlign: "center",
          fontFamily: spec.displayFont,
          fontSize: v.text.length > 30 ? 48 : 58,
          lineHeight: 1.65,
          letterSpacing: 4,
          color: spec.ink,
        }}
      >
        {segs.map((seg, si) => (
          <span
            key={si}
            style={{
              color: seg.em ? (spec.id === "investigation" ? "#111" : spec.accent) : undefined,
              background: seg.em && spec.id === "investigation" ? "#FFD60A" : undefined,
              padding: seg.em && spec.id === "investigation" ? "0 8px" : undefined,
              fontWeight: seg.em ? 800 : 500,
            }}
          >
            {Array.from(seg.t).map((ch) => {
              const p = prog(frame, 12 + k++ * per, 12);
              return (
                <span key={k} style={{ display: "inline-block", opacity: p, whiteSpace: "pre" }}>
                  {ch}
                </span>
              );
            })}
          </span>
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 635,
          textAlign: "center",
          fontFamily: spec.bodyFont,
          fontSize: 27,
          color: spec.muted,
          letterSpacing: 4,
          opacity: authorP,
        }}
      >
        —— {v.author}
      </div>
    </AbsoluteFill>
  );
};

const ROMAN = ["I", "II", "III", "IV", "V"];

const ListVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "list" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, beats, focus, spec } = ctx;
  const n = v.items.length;
  const rf = computeRevealFrames(beats, n);
  const rowH = n >= 4 ? 130 : 154;
  const top = 530 - (rowH * n) / 2 - 20;
  return (
    <AbsoluteFill>
      {v.items.map((it, i) => {
        const p = prog(frame, rf[i], 22);
        if (p <= 0) return null;
        const isFocus = focus === i;
        const dim = focus != null && !isFocus ? 0.4 : 1;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: 490,
              width: 980,
              top: top + i * rowH,
              height: rowH - 16,
              display: "flex",
              alignItems: "center",
              gap: 38,
              opacity: p * dim,
              transform: `translateX(${(1 - p) * -36}px)`,
            }}
          >
            <div
              style={{
                width: 88,
                height: 88,
                flex: "0 0 88px",
                borderRadius: spec.id === "pixel" ? 0 : "50%",
                border: `2px solid ${isFocus ? spec.accent2 : spec.accent}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: spec.latinFont,
                fontSize: 38,
                fontWeight: 700,
                color: isFocus ? spec.accent2 : spec.accent,
                background: isFocus ? spec.highlightFill : "transparent",
              }}
            >
              {ROMAN[i] || i + 1}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: spec.displayFont, fontSize: 38, fontWeight: 700, color: spec.ink, letterSpacing: 3 }}>{it.title}</div>
              {it.detail && <div style={{ fontFamily: spec.bodyFont, fontSize: 24, color: spec.muted, marginTop: 8, lineHeight: 1.5 }}>{it.detail}</div>}
              <div style={{ width: `${p * 100}%`, height: 1.5, marginTop: 14, background: `linear-gradient(90deg, ${spec.border}, transparent)` }} />
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

const FlowVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "flow" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, beats, focus, spec } = ctx;
  const n = v.nodes.length;
  const rf = computeRevealFrames(beats, n);
  const y = 470;
  const xs = v.nodes.map((_, i) => (n === 1 ? 960 : 300 + ((1620 - 300) * i) / (n - 1)));
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible", filter: spec.strokeFilter }}>
      {v.nodes.map((_, i) => {
        if (i === 0) return null;
        const draw = prog(frame, rf[i] - 2, 24);
        if (draw <= 0) return null;
        const xa = xs[i - 1] + 30;
        const xb = xs[i] - 30;
        const xm = xa + (xb - xa) * draw;
        return (
          <g key={`c${i}`}>
            <line x1={xa} y1={y} x2={xm} y2={y} stroke={spec.accent} strokeOpacity={0.7} strokeWidth={2.2} />
            {draw >= 1 && <path d={`M ${xb - 12} ${y - 7} L ${xb} ${y} L ${xb - 12} ${y + 7}`} fill="none" stroke={spec.accent} strokeWidth={2.2} />}
          </g>
        );
      })}
      {v.nodes.map((nd, i) => {
        const p = prog(frame, rf[i], 20);
        if (p <= 0) return null;
        const isFocus = focus === i;
        const dim = focus != null && !isFocus ? 0.42 : 1;
        return (
          <g key={`n${i}`} opacity={p * dim}>
            <rect
              x={xs[i] - 18}
              y={y - 18}
              width={36}
              height={36}
              transform={`rotate(${spec.id === "pixel" ? 0 : 45} ${xs[i]} ${y})`}
              fill={isFocus ? spec.accent2 : spec.highlightFill}
              stroke={isFocus ? spec.accent2 : spec.accent}
              strokeWidth={2.2}
            />
            <text x={xs[i]} y={y + 76} textAnchor="middle" fontFamily={spec.displayFont} fontSize={32} fontWeight={700} fill={spec.ink} letterSpacing={2}>
              {nd.label}
            </text>
            {nd.sub && (
              <text x={xs[i]} y={y + 114} textAnchor="middle" fontFamily={spec.bodyFont} fontSize={21} fill={spec.muted}>
                {nd.sub}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
};

const SequenceVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "sequence" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, beats, focus, spec } = ctx;
  const n = v.messages.length;
  const rf = computeRevealFrames(beats, n);
  const ax = [600, 1320];
  const top = 250;
  const lifeTop = 300;
  const lifeBottom = 820;
  const hp = prog(frame, 6, 24);
  const step = n <= 1 ? 0 : Math.min(126, (lifeBottom - lifeTop - 120) / (n - 1));
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible", filter: spec.strokeFilter }}>
      {v.actors.map((a, i) => (
        <g key={a + i} opacity={hp}>
          <text x={ax[i]} y={top} textAnchor="middle" fontFamily={spec.displayFont} fontSize={35} fontWeight={700} fill={spec.ink} letterSpacing={4}>
            {a}
          </text>
          <line x1={ax[i] - 72} y1={top + 20} x2={ax[i] + 72} y2={top + 20} stroke={spec.accent} strokeWidth={2} />
          <line
            x1={ax[i]}
            y1={lifeTop}
            x2={ax[i]}
            y2={lifeTop + (lifeBottom - lifeTop) * prog(frame, 10, 36)}
            stroke={spec.accent}
            strokeOpacity={0.42}
            strokeWidth={1.6}
            strokeDasharray="5 8"
          />
        </g>
      ))}
      {v.messages.map((m, i) => {
        const draw = prog(frame, rf[i], 28);
        if (draw <= 0) return null;
        const y = lifeTop + 60 + i * step;
        const from = ax[m.from];
        const to = ax[m.from === 0 ? 1 : 0];
        const dir = to > from ? 1 : -1;
        const xa = from + dir * 8;
        const xb = to - dir * 8;
        const xm = xa + (xb - xa) * draw;
        const isFocus = focus === i;
        const dim = focus != null && !isFocus ? 0.48 : 1;
        const color = isFocus ? spec.accent2 : spec.accent;
        const labelP = prog(frame, rf[i] + 8, 18);
        return (
          <g key={i} opacity={dim}>
            <line x1={xa} y1={y} x2={xm} y2={y} stroke={color} strokeWidth={isFocus ? 3 : 2} />
            {draw >= 1 && <path d={`M ${xb - dir * 16} ${y - 8} L ${xb} ${y} L ${xb - dir * 16} ${y + 8}`} fill="none" stroke={color} strokeWidth={2.2} />}
            <text x={(from + to) / 2} y={y - 16} textAnchor="middle" fontFamily={hasCjk(m.label) ? spec.bodyFont : spec.latinFont} fontSize={29} fontWeight={700} fill={color} opacity={labelP}>
              {m.label}
            </text>
            {m.sub && (
              <text x={(from + to) / 2} y={y + 34} textAnchor="middle" fontFamily={spec.bodyFont} fontSize={21} fill={spec.muted} opacity={labelP}>
                {m.sub}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
};

const FormulaVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "formula" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, beats, focus, spec } = ctx;
  const terms = v.terms || [];
  const rf = computeRevealFrames(beats, 1 + terms.length);
  const html = useMemo(() => renderTex(v.latex, true), [v.latex]);
  const termHtml = useMemo(() => terms.map((t) => renderTex(t.tex, false)), [terms]);
  const p = prog(frame, rf[0], 32);
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: 160,
          right: 160,
          top: terms.length ? 255 : 325,
          textAlign: "center",
          color: spec.ink,
          fontSize: 64,
          clipPath: `inset(0 ${(1 - p) * 100}% 0 0)`,
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {v.caption && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: terms.length ? 435 : 535,
            textAlign: "center",
            fontFamily: spec.displayFont,
            fontSize: 29,
            fontWeight: 600,
            color: spec.accent,
            letterSpacing: 4,
            opacity: prog(frame, rf[0] + 22, 22),
          }}
        >
          {v.caption}
        </div>
      )}
      {terms.length > 0 && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 535, display: "flex", justifyContent: "center", gap: 52 }}>
          {terms.map((t, i) => {
            const tp = prog(frame, rf[i + 1], 20);
            const isFocus = focus === i;
            const dim = focus != null && !isFocus ? 0.4 : 1;
            return (
              <div
                key={i}
                style={{
                  width: 350,
                  padding: "20px 18px",
                  borderTop: `2px solid ${isFocus ? spec.accent2 : spec.accent}`,
                  textAlign: "center",
                  opacity: tp * dim,
                  transform: `translateY(${(1 - tp) * 18}px)`,
                }}
              >
                <div style={{ color: isFocus ? spec.accent2 : spec.accent, fontSize: 38 }} dangerouslySetInnerHTML={{ __html: termHtml[i] }} />
                <div style={{ fontFamily: spec.bodyFont, fontSize: 23, color: spec.muted, marginTop: 10, lineHeight: 1.5 }}>{t.meaning}</div>
              </div>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
};

const CODE_KW =
  /\b(def|return|if|else|elif|for|while|in|class|function|const|let|var|int|void|import|from|new|public|private|static|async|await|try|catch|lambda|struct|fn|func|SELECT|FROM|WHERE|JOIN|INSERT|UPDATE|null|None|True|False|true|false)\b/;

function tintCode(line: string, spec: VibeStyleSpec): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const cands = [line.indexOf("//"), line.indexOf("#"), line.indexOf("--")].filter((x) => x >= 0);
  const commentIdx = cands.length ? Math.min(...cands) : -1;
  const code = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
  const comment = commentIdx >= 0 ? line.slice(commentIdx) : "";
  code.split(/(\s+|[()[\]{},.:;=+\-*/<>!]|"[^"]*"|'[^']*')/).forEach((tok, i) => {
    if (!tok) return;
    let color = spec.ink;
    if (CODE_KW.test(tok) && tok.match(CODE_KW)?.[0] === tok) color = spec.accent;
    else if (/^["']/.test(tok)) color = spec.accent2;
    else if (/^\d+(\.\d+)?$/.test(tok)) color = spec.accentLight;
    else if (/^[()[\]{},.:;=+\-*/<>!]$/.test(tok)) color = spec.muted;
    out.push(<span key={i} style={{ color }}>{tok}</span>);
  });
  if (comment) out.push(<span key="c" style={{ color: spec.muted, fontStyle: "italic" }}>{comment}</span>);
  return out;
}

const CodeVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "code" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, beats, focus, spec } = ctx;
  const lines = v.code.split("\n");
  const n = lines.length;
  const rf = computeRevealFrames(beats, n);
  const panelP = prog(frame, 4, 24);
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: 390,
          right: 390,
          top: 220,
          padding: "28px 42px 32px",
          background: spec.surface,
          border: `${spec.id === "pixel" ? 3 : 1.5}px solid ${spec.border}`,
          boxShadow: spec.id === "pixel" ? "8px 8px 0 #090714" : "0 26px 70px rgba(0,0,0,0.35)",
          opacity: panelP,
          transform: `translateY(${(1 - panelP) * 18}px)`,
        }}
      >
        <div style={{ fontFamily: spec.monoFont, fontSize: 20, color: spec.accent, letterSpacing: 3, marginBottom: 16, fontWeight: 700 }}>
          {v.language.toUpperCase()}
        </div>
        {lines.map((ln, i) => {
          const p = prog(frame, rf[i], 14);
          const isFocus = focus === i;
          const dim = focus != null && !isFocus ? 0.44 : 1;
          return (
            <div
              key={i}
              style={{
                display: "flex",
                fontFamily: spec.monoFont,
                fontSize: n > 8 ? 25 : 29,
                lineHeight: 1.6,
                opacity: p * dim,
                background: isFocus ? spec.highlightFill : "transparent",
                borderLeft: `3px solid ${isFocus ? spec.accent : "transparent"}`,
                paddingLeft: 14,
                whiteSpace: "pre",
                clipPath: `inset(0 ${(1 - p) * 100}% 0 0)`,
              }}
            >
              <span style={{ color: spec.muted, opacity: 0.65, width: 42, flex: "0 0 42px" }}>{i + 1}</span>
              <span>{tintCode(ln, spec)}</span>
            </div>
          );
        })}
      </div>
      {v.note && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 260 + n * 48 + 86,
            textAlign: "center",
            fontFamily: spec.bodyFont,
            fontSize: 27,
            color: spec.accent,
            letterSpacing: 3,
            opacity: prog(frame, (rf[n - 1] || 0) + 14, 22),
          }}
        >
          {v.note}
        </div>
      )}
    </AbsoluteFill>
  );
};

const BigNumberVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "bignumber" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, fps, spec } = ctx;
  const countSpec = parseCount(v.value);
  const t = prog(frame, 14, 50);
  const enter = spring({ frame: frame - 8, fps, config: { damping: 20, stiffness: 70 } });
  const ring = prog(frame, 10, 48);
  const display = countSpec ? formatCount(countSpec, t) : v.value;
  return (
    <AbsoluteFill>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        <circle cx={960} cy={475} r={160 + ring * 250} fill="none" stroke={spec.accent} strokeOpacity={0.35 * (1 - ring)} strokeWidth={2} />
        <circle cx={960} cy={475} r={120 + ring * 135} fill="none" stroke={spec.accent2} strokeOpacity={0.22 * (1 - ring)} strokeWidth={1.5} />
      </svg>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 268,
          textAlign: "center",
          fontFamily: spec.displayFont,
          fontSize: 33,
          fontWeight: 600,
          color: spec.ink,
          letterSpacing: 8,
          opacity: prog(frame, 6, 22),
        }}
      >
        {v.label}
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 335,
          textAlign: "center",
          fontFamily: hasCjk(v.value) ? spec.displayFont : spec.latinFont,
          fontSize: display.length > 9 ? 142 : 204,
          fontWeight: 800,
          lineHeight: 1.1,
          color: spec.accent,
          opacity: enter,
          transform: `scale(${0.86 + 0.14 * enter})`,
          textShadow: spec.id === "pixel" ? "8px 8px 0 #090714" : spec.isLight ? "none" : `0 0 42px ${spec.accent}55`,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {display}
      </div>
      {v.sub && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 632,
            textAlign: "center",
            fontFamily: spec.bodyFont,
            fontSize: 27,
            color: spec.muted,
            letterSpacing: 4,
            opacity: prog(frame, 44, 22),
          }}
        >
          {v.sub}
        </div>
      )}
    </AbsoluteFill>
  );
};

const TitleVisual: React.FC<{ v: Extract<CinematicVisual, { kind: "title" }>; ctx: VisualCtx }> = ({ v, ctx }) => {
  const { frame, spec } = ctx;
  const latinP = prog(frame, 8, 28);
  const titleP = prog(frame, 16, 36);
  const curveP = prog(frame, 36, 46);
  const tagP = prog(frame, 58, 28);
  const creditP = prog(frame, 76, 28);
  const refP = prog(frame, 92, 32);
  const bell: string[] = [];
  for (let i = 0; i <= 60; i++) {
    const x = -1 + (2 * i) / 60;
    const y = Math.exp(-(x * x) / 0.09);
    bell.push(`${(600 + 720 * ((x + 1) / 2)).toFixed(1)},${(608 - y * 68).toFixed(1)}`);
  }
  const refs = v.references || [];
  return (
    <AbsoluteFill>
      {v.latin && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 295,
            textAlign: "center",
            fontFamily: spec.latinFont,
            fontSize: 26,
            letterSpacing: 14,
            color: spec.muted,
            opacity: latinP * 0.85,
          }}
        >
          {v.latin}
        </div>
      )}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 365,
          textAlign: "center",
          fontFamily: spec.displayFont,
          fontSize: v.title.length > 7 ? 112 : 144,
          fontWeight: 800,
          letterSpacing: 16,
          lineHeight: 1.1,
          color: spec.accent,
          opacity: titleP,
          textShadow: spec.id === "pixel" ? "8px 8px 0 #090714" : spec.isLight ? "none" : `0 0 36px ${spec.accent}44`,
          transform: `scale(${1.05 - 0.05 * titleP})`,
        }}
      >
        {v.title}
      </div>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        <path d={`M ${bell.join(" L ")}`} fill="none" stroke={spec.accent} strokeWidth={2} strokeDasharray={1600} strokeDashoffset={1600 * (1 - curveP)} opacity={0.85} />
      </svg>
      {v.tagline && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 646, textAlign: "center", fontFamily: spec.bodyFont, fontSize: 38, color: spec.ink, letterSpacing: 9, opacity: tagP }}>
          {v.tagline}
        </div>
      )}
      <div style={{ position: "absolute", left: 0, right: 0, top: 726, display: "flex", alignItems: "center", justifyContent: "center", gap: 22, opacity: creditP }}>
        <div style={{ width: 80, height: 1.5, background: spec.accent }} />
        <div style={{ fontFamily: spec.bodyFont, fontSize: 25, color: spec.accent, letterSpacing: 8 }}>{v.credit || "栈知映 出品"}</div>
        <div style={{ width: 80, height: 1.5, background: spec.accent }} />
      </div>
      {refs.length > 0 && (
        <div style={{ position: "absolute", left: 280, right: 280, top: 794, textAlign: "center", opacity: refP }}>
          <div style={{ fontFamily: spec.bodyFont, fontSize: 18, color: spec.accent, letterSpacing: 6, marginBottom: 8, opacity: 0.85 }}>
            文献与查证线索
          </div>
          <div style={{ fontFamily: spec.bodyFont, fontSize: 17, color: spec.muted, lineHeight: 1.8 }}>{refs.join("　·　")}</div>
        </div>
      )}
    </AbsoluteFill>
  );
};

// ═════════════════════════════ Main Scene ═════════════════════════════

export const CinematicScene: React.FC<{
  props: CinematicProps;
  beats: ComputedBeatRange[];
  durationInFrames: number;
  vibeStyle?: VibeStyleId;
  showCaptions?: boolean;
}> = ({ props, beats, durationInFrames, vibeStyle = "obsidian-gold", showCaptions = true }) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const spec = resolveVibeStyle(vibeStyle);
  const frame = spec.steppedFps
    ? Math.floor(rawFrame / Math.max(1, Math.round(fps / spec.steppedFps))) * Math.round(fps / spec.steppedFps)
    : rawFrame;
  const dur = durationInFrames;

  let curIdx = beats.findIndex((b) => rawFrame >= b.localStart && rawFrame < b.localEnd);
  if (curIdx < 0) curIdx = rawFrame < (beats[0]?.localStart ?? 0) ? 0 : beats.length - 1;
  const cur = beats[curIdx];
  const focusRaw = cur?.beat.action?.focus;
  const focus = typeof focusRaw === "number" && focusRaw >= 0 ? focusRaw : null;
  const ctx: VisualCtx = { frame, fps, dur, beats, curIdx, focus, spec, imageUrl: props.imageUrl };
  const v = props.visual;

  const fadeIn = interpolate(rawFrame, [0, 18], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_OUT });
  const fadeOut = interpolate(rawFrame, [dur - 14, dur], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const push = 1 + 0.03 * (frame / Math.max(1, dur));
  const isTitle = v.kind === "title";
  const isHeroArt = v.kind === "hero-art";

  let visual: React.ReactNode = null;
  switch (v.kind) {
    case "hook":
      visual = <HookVisual v={v} ctx={ctx} />;
      break;
    case "hero-art":
      visual = <HeroArtVisual v={v} ctx={ctx} />;
      break;
    case "balance":
      visual = <BalanceVisual v={v} ctx={ctx} />;
      break;
    case "kinetic":
      visual = <KineticVisual v={v} ctx={ctx} />;
      break;
    case "timeline":
      visual = <TimelineVisual v={v} ctx={ctx} />;
      break;
    case "compare":
      visual = <CompareVisual v={v} ctx={ctx} />;
      break;
    case "tree":
      visual = <TreeVisual v={v} ctx={ctx} />;
      break;
    case "bars":
      visual = <BarsVisual v={v} ctx={ctx} />;
      break;
    case "quote":
      visual = <QuoteVisual v={v} ctx={ctx} />;
      break;
    case "list":
      visual = <ListVisual v={v} ctx={ctx} />;
      break;
    case "flow":
      visual = <FlowVisual v={v} ctx={ctx} />;
      break;
    case "sequence":
      visual = <SequenceVisual v={v} ctx={ctx} />;
      break;
    case "formula":
      visual = <FormulaVisual v={v} ctx={ctx} />;
      break;
    case "code":
      visual = <CodeVisual v={v} ctx={ctx} />;
      break;
    case "bignumber":
      visual = <BigNumberVisual v={v} ctx={ctx} />;
      break;
    case "title":
      visual = <TitleVisual v={v} ctx={ctx} />;
      break;
  }

  const kb = frame / Math.max(1, dur);
  // 非 hero-art 幕如果有 imageUrl，仍做轻度氛围底图铺衬（浅色纸本风格低透明叠底，暗色风格电影压暗）
  const showAmbientImg = Boolean(props.imageUrl) && !isHeroArt;

  return (
    <AbsoluteFill style={{ opacity: Math.min(fadeIn, fadeOut) }}>
      {showAmbientImg && props.imageUrl && (
        <AbsoluteFill style={{ overflow: "hidden" }}>
          <Img
            src={props.imageUrl}
            style={{
              position: "absolute",
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${1.1 - 0.06 * kb}) translate(${-10 + 20 * kb}px, ${5 - 10 * kb}px)`,
              filter: spec.imgFilter,
              opacity: spec.isLight ? 0.24 : v.kind === "hook" ? 0.56 : 0.36,
            }}
          />
          <AbsoluteFill
            style={{
              background: spec.isLight
                ? "radial-gradient(ellipse 75% 70% at 50% 45%, rgba(244,237,222,0.35) 0%, rgba(244,237,222,0.88) 85%)"
                : "radial-gradient(ellipse 75% 70% at 50% 45%, rgba(11,10,9,0.08) 0%, rgba(11,10,9,0.62) 68%, rgba(11,10,9,0.94) 100%)",
            }}
          />
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: "50% 48%" }}>{visual}</AbsoluteFill>
      {!isTitle && <EraHeader era={props.era} place={props.place} frame={frame} spec={spec} />}
      {!isTitle && <SourceNote source={props.source} sourceZh={props.sourceZh} frame={frame} spec={spec} />}
      {showCaptions && !isTitle && cur && <Caption key={cur.beat.id} beat={cur} frame={rawFrame} spec={spec} big={v.kind === "hook"} />}
    </AbsoluteFill>
  );
};
