"use client";

import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type {
  CameraTarget,
  ComputedBeatRange,
  ComputedSceneRange,
  MotionThemeId,
  WordTiming,
} from "./types";

export interface ThemeTokens {
  id: MotionThemeId;
  name: string;
  bg: string;
  bgGradient: string;
  gridColor: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryGlow: string;
  secondary: string;
  success: string;
  warn: string;
  danger: string;
  codeBg: string;
  subtitleBg: string;
  subtitleBorder: string;
}

export const MOTION_THEMES: Record<MotionThemeId, ThemeTokens> = {
  "dark-tech": {
    id: "dark-tech",
    name: "深色科技",
    bg: "#070B14",
    bgGradient:
      "radial-gradient(circle at 18% 20%, rgba(56, 189, 248, 0.16), transparent 46%), radial-gradient(circle at 82% 76%, rgba(129, 140, 248, 0.16), transparent 50%), linear-gradient(180deg, #070B14 0%, #0B1224 100%)",
    gridColor: "rgba(148, 163, 184, 0.08)",
    surface: "rgba(15, 23, 42, 0.78)",
    surfaceElevated: "rgba(22, 33, 58, 0.92)",
    border: "rgba(148, 163, 184, 0.18)",
    borderStrong: "rgba(56, 189, 248, 0.55)",
    textPrimary: "#F8FAFC",
    textSecondary: "#CBD5E1",
    textMuted: "#94A3B8",
    primary: "#38BDF8",
    primaryGlow: "rgba(56, 189, 248, 0.35)",
    secondary: "#818CF8",
    success: "#34D399",
    warn: "#FBBF24",
    danger: "#FB7185",
    codeBg: "#0D1426",
    subtitleBg: "rgba(7, 11, 20, 0.84)",
    subtitleBorder: "rgba(56, 189, 248, 0.28)",
  },
  "fresh-edu": {
    id: "fresh-edu",
    name: "教学清新",
    bg: "#F4F7FC",
    bgGradient:
      "radial-gradient(circle at 15% 18%, rgba(37, 99, 235, 0.10), transparent 45%), radial-gradient(circle at 85% 80%, rgba(16, 185, 129, 0.10), transparent 45%), linear-gradient(180deg, #F8FAFE 0%, #EEF4FC 100%)",
    gridColor: "rgba(37, 99, 235, 0.06)",
    surface: "rgba(255, 255, 255, 0.9)",
    surfaceElevated: "#FFFFFF",
    border: "rgba(30, 64, 175, 0.12)",
    borderStrong: "rgba(37, 99, 235, 0.45)",
    textPrimary: "#0F172A",
    textSecondary: "#334155",
    textMuted: "#64748B",
    primary: "#2563EB",
    primaryGlow: "rgba(37, 99, 235, 0.24)",
    secondary: "#6366F1",
    success: "#059669",
    warn: "#D97706",
    danger: "#E11D48",
    codeBg: "#0F172A",
    subtitleBg: "rgba(15, 23, 42, 0.90)",
    subtitleBorder: "rgba(59, 130, 246, 0.35)",
  },
  "minimal-white": {
    id: "minimal-white",
    name: "极简白",
    bg: "#FAFAFA",
    bgGradient:
      "radial-gradient(circle at 50% 0%, rgba(15, 23, 42, 0.04), transparent 55%), linear-gradient(180deg, #FFFFFF 0%, #F4F4F5 100%)",
    gridColor: "rgba(15, 23, 42, 0.05)",
    surface: "rgba(255, 255, 255, 0.94)",
    surfaceElevated: "#FFFFFF",
    border: "rgba(24, 24, 27, 0.12)",
    borderStrong: "rgba(24, 24, 27, 0.42)",
    textPrimary: "#18181B",
    textSecondary: "#3F3F46",
    textMuted: "#71717A",
    primary: "#1D4ED8",
    primaryGlow: "rgba(29, 78, 216, 0.22)",
    secondary: "#4F46E5",
    success: "#15803D",
    warn: "#B45309",
    danger: "#BE123C",
    codeBg: "#18181B",
    subtitleBg: "rgba(24, 24, 27, 0.92)",
    subtitleBorder: "rgba(255, 255, 255, 0.16)",
  },
};

export function resolveToneColor(
  theme: ThemeTokens,
  tone?: "primary" | "secondary" | "success" | "warn" | "danger" | "neutral",
): string {
  switch (tone) {
    case "secondary":
      return theme.secondary;
    case "success":
      return theme.success;
    case "warn":
      return theme.warn;
    case "danger":
      return theme.danger;
    case "neutral":
      return theme.textMuted;
    case "primary":
    default:
      return theme.primary;
  }
}

export function getActiveBeat(
  localFrame: number,
  beats: ComputedBeatRange[],
): { current: ComputedBeatRange; prev: ComputedBeatRange | null; beatFrame: number; beatProgress: number } {
  let idx = beats.length - 1;
  for (let i = 0; i < beats.length; i++) {
    if (localFrame < beats[i].localEnd) {
      idx = i;
      break;
    }
  }
  const current = beats[Math.max(0, idx)];
  const prev = idx > 0 ? beats[idx - 1] : null;
  const beatFrame = Math.max(0, localFrame - current.localStart);
  const beatDur = Math.max(1, current.localEnd - current.localStart);
  const beatProgress = Math.max(0, Math.min(1, beatFrame / beatDur));
  return { current, prev, beatFrame, beatProgress };
}

/** Ambient motion grid + slow breathing aurora orbs */
export const AmbientBackdrop: React.FC<{ theme: ThemeTokens }> = ({ theme }) => {
  const frame = useCurrentFrame();
  const driftX = Math.sin(frame / 110) * 32;
  const driftY = Math.cos(frame / 140) * 24;
  const gridShift = (frame * 0.35) % 64;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: theme.bgGradient,
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      {/* Animated technical dot/line grid */}
      <div
        style={{
          position: "absolute",
          inset: -64,
          backgroundImage: `linear-gradient(${theme.gridColor} 1px, transparent 1px), linear-gradient(90deg, ${theme.gridColor} 1px, transparent 1px)`,
          backgroundSize: "64px 64px",
          transform: `translate3d(${gridShift}px, ${gridShift * 0.5}px, 0)`,
        }}
      />
      {/* Soft orbital highlights */}
      <div
        style={{
          position: "absolute",
          left: 160 + driftX,
          top: 90 + driftY,
          width: 520,
          height: 520,
          borderRadius: "50%",
          background: theme.primaryGlow,
          filter: "blur(140px)",
          opacity: theme.id === "dark-tech" ? 0.5 : 0.25,
        }}
      />
      <div
        style={{
          position: "absolute",
          right: 120 - driftX,
          bottom: 80 - driftY,
          width: 480,
          height: 480,
          borderRadius: "50%",
          background: theme.secondary,
          filter: "blur(160px)",
          opacity: theme.id === "dark-tech" ? 0.22 : 0.12,
        }}
      />
    </div>
  );
};

/** Continuous Spatial Camera Rig (inspired by remotion-code-motion-explainer) */
export const CameraRig: React.FC<{
  from?: CameraTarget;
  to?: CameraTarget;
  beatFrame: number;
  children: React.ReactNode;
}> = ({ from, to, beatFrame, children }) => {
  const { fps } = useVideoConfig();
  const baseFrom = from || { x: 0, y: 0, scale: 1 };
  const baseTo = to || { x: 0, y: 0, scale: 1 };

  const t = spring({
    frame: beatFrame,
    fps,
    config: { damping: 24, stiffness: 90, mass: 1.1 },
  });

  const x = interpolate(t, [0, 1], [baseFrom.x, baseTo.x]);
  const y = interpolate(t, [0, 1], [baseFrom.y, baseTo.y]);
  const scale = interpolate(t, [0, 1], [baseFrom.scale, baseTo.scale]);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transformOrigin: "50% 50%",
        transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`,
        willChange: "transform",
      }}
    >
      {children}
    </div>
  );
};

/** Scene-level entrance / exit wrapper */
export const SceneFrame: React.FC<{
  durationInFrames: number;
  transition?: "fade" | "slide" | "zoom";
  children: React.ReactNode;
}> = ({ durationInFrames, transition = "fade", children }) => {
  const frame = useCurrentFrame();
  const enterFrames = 16;
  const exitFrames = 14;

  const enter = interpolate(frame, [0, enterFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const exit = interpolate(
    frame,
    [Math.max(enterFrames, durationInFrames - exitFrames), durationInFrames],
    [1, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.in(Easing.cubic),
    },
  );

  const opacity = Math.min(enter, exit);
  let transform = "none";
  if (transition === "slide") {
    const tx = interpolate(enter, [0, 1], [48, 0]);
    transform = `translate3d(${tx}px, 0, 0)`;
  } else if (transition === "zoom") {
    const sc = interpolate(enter, [0, 1], [0.965, 1]);
    transform = `scale(${sc})`;
  } else {
    const ty = interpolate(enter, [0, 1], [14, 0]);
    transform = `translate3d(0, ${ty}px, 0)`;
  }

  return (
    <div style={{ position: "absolute", inset: 0, opacity, transform }}>
      {children}
    </div>
  );
};

/** Persistent top chapter progress bar (inspired by Fioon-Studio/remotion-video-skill) */
export const ChapterBar: React.FC<{
  topic: string;
  scenes: ComputedSceneRange[];
  totalFrames: number;
  theme: ThemeTokens;
}> = ({ topic, scenes, totalFrames, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const currentSceneIdx = Math.max(
    0,
    scenes.findIndex((s) => frame >= s.startFrame && frame < s.endFrame),
  );
  const activeScene = scenes[currentSceneIdx] || scenes[scenes.length - 1];

  const curSec = Math.floor(frame / fps);
  const totalSec = Math.floor(totalFrames / fps);
  const fmt = (sec: number) =>
    `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        padding: "26px 56px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
        zIndex: 40,
        pointerEvents: "none",
      }}
    >
      {/* Segmented chapter bars */}
      <div style={{ display: "flex", gap: 10, width: "100%" }}>
        {scenes.map((sc, i) => {
          const weight = sc.durationInFrames / Math.max(1, totalFrames);
          const pct = interpolate(
            frame,
            [sc.startFrame, sc.endFrame],
            [0, 100],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
          );
          return (
            <div
              key={sc.scene.id}
              style={{
                flex: weight,
                height: 5,
                borderRadius: 999,
                background:
                  theme.id === "dark-tech"
                    ? "rgba(148, 163, 184, 0.2)"
                    : "rgba(15, 23, 42, 0.1)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${pct}%`,
                  height: "100%",
                  borderRadius: 999,
                  background:
                    i === currentSceneIdx
                      ? `linear-gradient(90deg, ${theme.primary}, ${theme.secondary})`
                      : theme.primary,
                  opacity: i <= currentSceneIdx ? 1 : 0.3,
                }}
              />
            </div>
          );
        })}
      </div>

      {/* Metadata strip */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontFamily: "var(--font-tight)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span
            style={{
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: "0.08em",
              padding: "5px 14px",
              borderRadius: 999,
              background:
                theme.id === "dark-tech"
                  ? "rgba(56, 189, 248, 0.14)"
                  : "rgba(37, 99, 235, 0.1)",
              border: `1px solid ${theme.borderStrong}`,
              color: theme.primary,
            }}
          >
            栈知映 · AI 动画课堂
          </span>
          <span style={{ fontSize: 20, fontWeight: 600, color: theme.textSecondary }}>
            {topic}
          </span>
          <span style={{ fontSize: 18, color: theme.textMuted }}>
            / {activeScene?.scene.kicker}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            fontSize: 18,
            fontVariantNumeric: "tabular-nums",
            color: theme.textMuted,
          }}
        >
          <span>
            第 {currentSceneIdx + 1} / {scenes.length} 幕
          </span>
          <span
            style={{
              padding: "4px 12px",
              borderRadius: 8,
              background: theme.surface,
              border: `1px solid ${theme.border}`,
              color: theme.textPrimary,
              fontWeight: 600,
            }}
          >
            {fmt(curSec)} / {fmt(totalSec)}
          </span>
        </div>
      </div>
    </div>
  );
};

/** Split Chinese/English narration into natural karaoke segments when VTT wordTimings aren't supplied */
export function deriveWordTimings(text: string, custom?: WordTiming[]): WordTiming[] {
  if (custom && custom.length > 0) return custom;
  // Split into tokens: English/numbers as whole words, Chinese chars individually, punctuation attached
  const tokens = text.match(/[A-Za-z0-9_().+\-/]+|[\u4e00-\u9fa5][，。、；：！？）】》]*|[^\s]/g) || [text];
  const weights = tokens.map((tok) => {
    let w = tok.length > 2 ? 1.8 : 1;
    if (/[，、；：]/.test(tok)) w += 0.9;
    if (/[。！？]/.test(tok)) w += 1.2;
    return w;
  });
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return tokens.map((tok, i) => {
    const startRatio = acc / sum;
    acc += weights[i];
    const endRatio = acc / sum;
    return { text: tok, startRatio, endRatio };
  });
}

/** Word-level karaoke subtitle dock (inspired by Fioon-Studio timing.json alignment) */
export const KaraokeSubtitle: React.FC<{
  flatBeats: ComputedBeatRange[];
  theme: ThemeTokens;
  visible: boolean;
}> = ({ flatBeats, theme, visible }) => {
  const frame = useCurrentFrame();
  if (!visible || !flatBeats.length) return null;

  let active = flatBeats[flatBeats.length - 1];
  for (let i = 0; i < flatBeats.length; i++) {
    if (frame < flatBeats[i].globalEnd) {
      active = flatBeats[i];
      break;
    }
  }

  const localFrame = Math.max(0, frame - active.globalStart);
  const dur = Math.max(1, active.globalEnd - active.globalStart);
  // Leave a slight trailing hold at 92% so last words are clearly highlighted before beat cut
  const progress = Math.max(0, Math.min(1, localFrame / (dur * 0.9)));
  const enterOpacity = interpolate(localFrame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const enterY = interpolate(localFrame, [0, 10], [10, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  const tokens = deriveWordTimings(active.beat.narration, active.beat.wordTimings);

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 34,
        display: "flex",
        justifyContent: "center",
        padding: "0 110px",
        zIndex: 50,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          maxWidth: 1520,
          padding: "16px 34px",
          borderRadius: 18,
          background: theme.subtitleBg,
          border: `1px solid ${theme.subtitleBorder}`,
          boxShadow: "0 18px 44px rgba(0, 0, 0, 0.35)",
          backdropFilter: "blur(14px)",
          opacity: enterOpacity,
          transform: `translate3d(0, ${enterY}px, 0)`,
          textAlign: "center",
          lineHeight: 1.5,
          fontSize: 30,
          fontWeight: 600,
          fontFamily: "var(--font-tight)",
          letterSpacing: "0.02em",
        }}
      >
        {tokens.map((tok, i) => {
          const isSpoken = progress >= tok.startRatio;
          const isCurrent = progress >= tok.startRatio && progress <= tok.endRatio + 0.03;
          return (
            <span
              key={i}
              style={{
                color: isCurrent
                  ? "#38BDF8"
                  : isSpoken
                    ? "#F8FAFC"
                    : "rgba(226, 232, 240, 0.42)",
                textShadow: isCurrent ? "0 0 18px rgba(56, 189, 248, 0.55)" : "none",
                transition: "color 80ms linear",
                marginRight: /^[A-Za-z0-9]/.test(tok.text) ? 4 : 0,
              }}
            >
              {tok.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};
