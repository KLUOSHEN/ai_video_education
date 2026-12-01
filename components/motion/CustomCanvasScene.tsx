"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { compileSandboxedCanvasFn, createBrowserCanvasHelpers, type CanvasState } from "./canvasHelpers";
import type { ComputedBeatRange, CustomCanvasProps, VibeStyleId } from "./types";
import { resolveVibeStyle, type VibeStyleSpec } from "./vibeStyles";

const EASE_OUT = Easing.out(Easing.cubic);

function prog(frame: number, start: number, dur = 16): number {
  return interpolate(frame, [start, start + dur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT,
  });
}

function hasCjk(s: string): boolean {
  return /[\u3400-\u9fff]/.test(s);
}

function splitEmphasis(text: string, emphasis: string[]): Array<{ t: string; em: boolean }> {
  const words = emphasis.filter((w) => w && text.includes(w));
  if (!words.length) return [{ t: text, em: false }];
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return text
    .split(re)
    .filter(Boolean)
    .map((t) => ({ t, em: words.includes(t) }));
}

const CanvasCaption: React.FC<{ beat: ComputedBeatRange; frame: number; spec: VibeStyleSpec }> = ({
  beat,
  frame,
  spec,
}) => {
  const text = beat.beat.narration || "";
  if (!text) return null;
  const local = frame - beat.localStart;
  const dur = beat.localEnd - beat.localStart;
  const out = interpolate(local, [dur - 10, dur], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const chars = Array.from(text);
  const perChar = Math.min(1.15, 22 / Math.max(1, chars.length));
  const segs = splitEmphasis(text, beat.beat.action?.emphasis || []);
  let k = 0;

  return (
    <div
      style={{
        position: "absolute",
        left: 130,
        right: 130,
        bottom: 66,
        display: "flex",
        justifyContent: "center",
        opacity: out,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          textAlign: "center",
          fontFamily: spec.displayFont,
          fontSize: 44,
          fontWeight: spec.isLight || spec.id === "pixel" || spec.id === "neon-cyber" ? 700 : 600,
          letterSpacing: 3,
          lineHeight: 1.42,
          color: spec.ink,
          textShadow: spec.captionShadow,
          padding: "10px 30px",
          borderRadius: spec.id === "pixel" ? 0 : 12,
          background: spec.isLight ? "rgba(246,241,231,0.78)" : "rgba(8,8,10,0.62)",
          backdropFilter: "blur(6px)",
          border: `1px solid ${spec.border}`,
        }}
      >
        {segs.map((seg, si) => (
          <span
            key={si}
            style={{
              color: seg.em ? (spec.id === "investigation" ? "#111" : spec.accentLight) : undefined,
              background: seg.em && spec.id === "investigation" ? "#FFD60A" : undefined,
              padding: seg.em && spec.id === "investigation" ? "0 8px" : undefined,
              borderRadius: seg.em && spec.id === "investigation" ? 4 : undefined,
              textShadow: seg.em && spec.id === "investigation" ? "none" : undefined,
            }}
          >
            {Array.from(seg.t).map((ch) => {
              const p = prog(local, 2 + k++ * perChar, 10);
              return (
                <span
                  key={k}
                  style={{
                    display: "inline-block",
                    opacity: p,
                    transform: `translateY(${(1 - p) * 8}px)`,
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

export const CustomCanvasScene: React.FC<{
  props: CustomCanvasProps;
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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgTick, setImgTick] = useState(0);

  const helpers = useMemo(() => createBrowserCanvasHelpers(), []);
  const renderFn = useMemo(() => compileSandboxedCanvasFn(props.code || ""), [props.code]);

  // Preload optional Qwen-Image 3.0 art for Canvas compositing via state.img
  useEffect(() => {
    if (!props.imageUrl || typeof Image === "undefined") {
      imgRef.current = null;
      return;
    }
    let cancelled = false;
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => {
      if (!cancelled) {
        imgRef.current = im;
        setImgTick((v) => v + 1);
      }
    };
    im.onerror = () => {
      if (!cancelled) imgRef.current = null;
    };
    im.src = props.imageUrl;
    return () => {
      cancelled = true;
    };
  }, [props.imageUrl]);

  let curIdx = beats.findIndex((b) => rawFrame >= b.localStart && rawFrame < b.localEnd);
  if (curIdx < 0) curIdx = rawFrame < (beats[0]?.localStart ?? 0) ? 0 : Math.max(0, beats.length - 1);
  const cur = beats[curIdx];
  const beatDur = cur ? Math.max(1, cur.localEnd - cur.localStart) : Math.max(1, durationInFrames);
  const beatProgress = cur ? Math.max(0, Math.min(1, (rawFrame - cur.localStart) / beatDur)) : 0;

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, 1920, 1080);

    if (!renderFn) return;
    const state: CanvasState = {
      W: 1920,
      H: 1080,
      t: Math.max(0, Math.min(1, frame / Math.max(1, durationInFrames - 1))),
      time: frame / Math.max(1, fps),
      frame,
      fps,
      duration: durationInFrames / Math.max(1, fps),
      beatIndex: curIdx,
      beatProgress,
      beatCount: Math.max(1, beats.length),
      palette: {
        bg: spec.bg,
        surface: spec.surface,
        border: spec.border,
        ink: spec.ink,
        muted: spec.muted,
        accent: spec.accent,
        accentLight: spec.accentLight,
        accentDeep: spec.accentDeep,
        accent2: spec.accent2,
        isLight: spec.isLight,
      },
      img: imgRef.current,
    };

    ctx.save();
    try {
      renderFn(ctx, state, helpers);
    } catch {
      // 安全降级：永不导致 Remotion 播放器白屏崩溃
    }
    ctx.restore();
  }, [beatProgress, beats.length, curIdx, durationInFrames, fps, frame, helpers, imgTick, renderFn, spec]);

  const fadeIn = interpolate(rawFrame, [0, 16], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_OUT });
  const fadeOut = interpolate(rawFrame, [durationInFrames - 14, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const headerP = prog(rawFrame, 6, 20);
  const cjkEra = props.era ? hasCjk(props.era) : false;

  return (
    <AbsoluteFill style={{ opacity: Math.min(fadeIn, fadeOut) }}>
      <canvas
        ref={canvasRef}
        width={1920}
        height={1080}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          display: "block",
          imageRendering: spec.id === "pixel" ? "pixelated" : undefined,
        }}
      />

      {/* Top-left era / act anchor */}
      {(props.era || props.place) && (
        <div
          style={{
            position: "absolute",
            left: 84,
            top: spec.id === "editorial" || spec.id === "pixel" ? 78 : 54,
            opacity: headerP,
            pointerEvents: "none",
          }}
        >
          {props.era && (
            <div
              style={{
                fontFamily: cjkEra ? spec.displayFont : spec.latinFont,
                fontSize: cjkEra ? 42 : 58,
                fontWeight: 700,
                color: spec.accent,
                letterSpacing: 4,
                lineHeight: 1,
                textShadow: spec.isLight ? "none" : `0 2px 18px rgba(0,0,0,0.85)`,
              }}
            >
              {props.era}
            </div>
          )}
          {props.place && (
            <div
              style={{
                fontFamily: spec.bodyFont,
                fontSize: 21,
                color: spec.ink,
                opacity: 0.85,
                marginTop: 8,
                letterSpacing: 3,
                textShadow: spec.isLight ? "none" : "0 2px 12px rgba(0,0,0,0.9)",
              }}
            >
              {props.place}
            </div>
          )}
        </div>
      )}

      {/* Top-right faint source citation */}
      {(props.source || props.sourceZh) && (
        <div
          style={{
            position: "absolute",
            right: 84,
            top: spec.id === "editorial" || spec.id === "pixel" ? 80 : 60,
            textAlign: "right",
            opacity: headerP * 0.88,
            pointerEvents: "none",
          }}
        >
          {props.source && (
            <div style={{ fontFamily: spec.latinFont, fontStyle: "italic", fontSize: 19, color: spec.muted }}>
              {props.source}
            </div>
          )}
          {props.sourceZh && (
            <div style={{ fontFamily: spec.bodyFont, fontSize: 20, color: spec.accentLight, marginTop: 4 }}>
              {props.sourceZh}
            </div>
          )}
        </div>
      )}

      {/* Cinematic bottom captions */}
      {showCaptions && cur && <CanvasCaption key={cur.beat.id} beat={cur} frame={rawFrame} spec={spec} />}
    </AbsoluteFill>
  );
};
