"use client";

import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  getActiveBeat,
  resolveToneColor,
  type ThemeTokens,
} from "./primitives";
import type {
  ComputedBeatRange,
  VisualCalloutProps,
  VisualFocusBox,
  VisualMover,
} from "./types";

const CANVAS_W = 1280;
const CANVAS_H = 680;

interface CameraTransform {
  scale: number;
  tx: number;
  ty: number;
}

/** Compute clamped zoom-pan transform centered on a focusBox inside 1280x680 */
function computeFocusCamera(box?: VisualFocusBox | null): CameraTransform {
  if (!box) return { scale: 1, tx: 0, ty: 0 };
  const padX = Math.max(120, box.w * 0.55);
  const padY = Math.max(90, box.h * 0.55);
  const scaleX = CANVAS_W / Math.max(240, box.w + padX * 2);
  const scaleY = CANVAS_H / Math.max(180, box.h + padY * 2);
  const scale = Math.max(1.12, Math.min(2.1, Math.min(scaleX, scaleY)));

  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;

  // Translate so (cx, cy) moves toward canvas center, clamped to keep full backdrop visible
  const rawTx = CANVAS_W / 2 - cx * scale;
  const rawTy = CANVAS_H / 2 - cy * scale;
  const minTx = CANVAS_W - CANVAS_W * scale;
  const minTy = CANVAS_H - CANVAS_H * scale;
  return {
    scale,
    tx: Math.max(minTx, Math.min(0, rawTx)),
    ty: Math.max(minTy, Math.min(0, rawTy)),
  };
}

/** Sample position and tangent angle along a polyline of waypoints at t ∈ [0..1] */
function samplePolyline(
  waypoints: Array<[number, number]>,
  t: number,
): { x: number; y: number; angleDeg: number } {
  if (!waypoints.length) return { x: 0, y: 0, angleDeg: 0 };
  if (waypoints.length === 1) return { x: waypoints[0][0], y: waypoints[0][1], angleDeg: 0 };

  const segLens: number[] = [];
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const len = Math.hypot(waypoints[i + 1][0] - waypoints[i][0], waypoints[i + 1][1] - waypoints[i][1]);
    segLens.push(len);
    total += len;
  }
  if (total <= 0.001) return { x: waypoints[0][0], y: waypoints[0][1], angleDeg: 0 };

  const target = Math.max(0, Math.min(1, t)) * total;
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    const seg = segLens[i];
    if (acc + seg >= target || i === segLens.length - 1) {
      const localT = seg > 0 ? Math.max(0, Math.min(1, (target - acc) / seg)) : 0;
      const x1 = waypoints[i][0];
      const y1 = waypoints[i][1];
      const x2 = waypoints[i + 1][0];
      const y2 = waypoints[i + 1][1];
      return {
        x: x1 + (x2 - x1) * localT,
        y: y1 + (y2 - y1) * localT,
        angleDeg: (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI,
      };
    }
    acc += seg;
  }
  const last = waypoints[waypoints.length - 1];
  return { x: last[0], y: last[1], angleDeg: 0 };
}

/** Rough upper-bound stroke length for deterministic dashoffset draw animation */
function estimatePathDrawLength(d: string): number {
  const nums = d.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 4) return 900;
  let sum = 0;
  for (let i = 2; i < nums.length; i += 2) {
    const dx = Number(nums[i]) - Number(nums[i - 2]);
    const dy = Number(nums[i + 1] ?? nums[i - 1]) - Number(nums[i - 1]);
    if (Number.isFinite(dx) && Number.isFinite(dy)) sum += Math.hypot(dx, dy);
  }
  return Math.max(260, Math.min(4000, Math.round(sum * 1.25)));
}

export const VisualCalloutScene: React.FC<{
  title: string;
  props: VisualCalloutProps;
  beats: ComputedBeatRange[];
  theme: ThemeTokens;
}> = ({ title, props, beats, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { current, prev, beatFrame } = getActiveBeat(frame, beats);
  const action = current.beat.action || {};

  const revealStage = Math.max(1, action.revealStage ?? current.beatIndex + 1);
  const prevStage = prev ? Math.max(1, prev.beat.action?.revealStage ?? prev.beatIndex + 1) : 0;
  const highlightSet = new Set(action.highlightIds || []);
  const activeMoverSet = new Set(action.activeMovers || []);

  // Smooth spring camera pan/zoom from previous beat's focusBox to current beat's focusBox
  const camFrom = computeFocusCamera(prev?.beat.action?.focusBox);
  const camTo = computeFocusCamera(action.focusBox);
  const camSpring = spring({
    frame: beatFrame,
    fps,
    config: { damping: 24, stiffness: 86, mass: 1.1 },
  });
  const camScale = interpolate(camSpring, [0, 1], [camFrom.scale, camTo.scale]);
  const camTx = interpolate(camSpring, [0, 1], [camFrom.tx, camTo.tx]);
  const camTy = interpolate(camSpring, [0, 1], [camFrom.ty, camTo.ty]);

  const titleEnter = spring({ frame, fps, config: { damping: 22, stiffness: 110 } });
  const cardSpring = spring({ frame: beatFrame, fps, config: { damping: 20, stiffness: 120 } });

  const focusBox = action.focusBox || null;
  const focusAlpha = focusBox
    ? interpolate(beatFrame, [4, 22], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : 0;
  const focusTone = resolveToneColor(theme, focusBox?.tone || "primary");

  // Ken Burns slow micro-motion when optional realistic backdrop image is attached (Mode B)
  const kenBurnsScale = interpolate(frame, [0, 480], [1.0, 1.06], { extrapolateRight: "clamp" });

  // Latest callout note (fallback to previous beats if omitted on current beat)
  let activeCallout = action.calloutCard;
  if (!activeCallout) {
    for (let i = current.beatIndex; i >= 0; i--) {
      if (beats[i]?.beat.action?.calloutCard) {
        activeCallout = beats[i].beat.action?.calloutCard;
        break;
      }
    }
  }

  const beatDur = Math.max(45, current.localEnd - current.localStart);
  const maskId = `vc-spot-mask-${current.sceneIndex}`;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        padding: "100px 64px 146px",
        display: "flex",
        flexDirection: "column",
        gap: 22,
        fontFamily: "var(--font-tight)",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 18,
          opacity: titleEnter,
          transform: `translate3d(0, ${interpolate(titleEnter, [0, 1], [14, 0])}px, 0)`,
        }}
      >
        <h2 style={{ margin: 0, fontSize: 42, fontWeight: 800, color: theme.textPrimary }}>
          {title}
        </h2>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {props.subtitle && (
            <span style={{ fontSize: 20, color: theme.textMuted }}>{props.subtitle}</span>
          )}
          <span
            style={{
              padding: "4px 12px",
              borderRadius: 999,
              background: `${theme.primary}1F`,
              border: `1px solid ${theme.borderStrong}`,
              color: theme.primary,
              fontSize: 15,
              fontWeight: 800,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {focusBox ? `🔍 局部聚焦 ${camScale.toFixed(2)}×` : props.imageUrl ? "🖼️ 写实图解" : "✦ 动态矢量原理图"}
          </span>
        </div>
      </div>

      {/* Main Split Stage: 1280x680 Dynamic Visual Canvas (Left) + Callout & Legend Inspector (Right) */}
      <div
        style={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: "1.42fr 0.58fr",
          gap: 28,
          minHeight: 0,
          alignItems: "stretch",
        }}
      >
        {/* Left: Framed 1280x680 Camera Viewport */}
        <div
          style={{
            position: "relative",
            borderRadius: 24,
            overflow: "hidden",
            background:
              theme.id === "dark-tech"
                ? "radial-gradient(circle at 50% 45%, #0F1A34 0%, #070D1C 100%)"
                : theme.surfaceElevated,
            border: `2px solid ${focusBox ? focusTone : theme.borderStrong}`,
            boxShadow: "0 24px 64px rgba(0, 0, 0, 0.36)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {/* SVG Canvas with smooth spring zoom-pan camera */}
          <svg
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            preserveAspectRatio="xMidYMid meet"
            style={{ width: "100%", height: "100%", display: "block" }}
          >
            <defs>
              <filter id="vcGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              {(["primary", "secondary", "success", "warn", "danger", "neutral"] as const).map((tn) => {
                const col = resolveToneColor(theme, tn);
                return (
                  <marker
                    key={tn}
                    id={`vc-arrow-${tn}`}
                    markerWidth="10"
                    markerHeight="10"
                    refX="8"
                    refY="3.5"
                    orient="auto"
                  >
                    <polygon points="0 0, 9 3.5, 0 7" fill={col} />
                  </marker>
                );
              })}

              {focusBox && (
                <mask id={maskId}>
                  <rect x={0} y={0} width={CANVAS_W} height={CANVAS_H} fill="white" />
                  <rect
                    x={focusBox.x}
                    y={focusBox.y}
                    width={focusBox.w}
                    height={focusBox.h}
                    rx={16}
                    fill="black"
                  />
                </mask>
              )}
            </defs>

            <g transform={`translate(${camTx.toFixed(2)}, ${camTy.toFixed(2)}) scale(${camScale.toFixed(4)})`}>
              {/* Optional Mode B realistic backdrop image (Ken Burns motion) */}
              {props.imageUrl && (
                <image
                  href={props.imageUrl}
                  x={0}
                  y={0}
                  width={CANVAS_W}
                  height={CANVAS_H}
                  preserveAspectRatio="xMidYMid slice"
                  style={{
                    transformOrigin: `${CANVAS_W / 2}px ${CANVAS_H / 2}px`,
                    transform: `scale(${kenBurnsScale.toFixed(4)})`,
                  }}
                />
              )}

              {/* Subtle technical background grid */}
              {props.showGrid !== false && !props.imageUrl && (
                <g opacity={theme.id === "dark-tech" ? 0.16 : 0.09}>
                  {Array.from({ length: 16 }, (_, gx) => (
                    <line
                      key={`gx-${gx}`}
                      x1={gx * 80}
                      y1={0}
                      x2={gx * 80}
                      y2={CANVAS_H}
                      stroke={theme.primary}
                      strokeWidth={1}
                    />
                  ))}
                  {Array.from({ length: 9 }, (_, gy) => (
                    <line
                      key={`gy-${gy}`}
                      x1={0}
                      y1={gy * 80}
                      x2={CANVAS_W}
                      y2={gy * 80}
                      stroke={theme.primary}
                      strokeWidth={1}
                    />
                  ))}
                </g>
              )}

              {/* Declarative Animated SVG Elements */}
              {props.elements.map((el, idx) => {
                const elStage = el.stage ?? 1;
                if (elStage > revealStage) return null;

                const isNew = elStage > prevStage && prev !== null;
                const localF = isNew ? Math.max(0, beatFrame - (idx % 4) * 3) : Math.max(0, frame - idx * 3);
                const elSpring = spring({ frame: localF, fps, config: { damping: 20, stiffness: 120 } });
                const drawProg = interpolate(localF, [0, 36], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                  easing: Easing.out(Easing.cubic),
                });

                const isHl = highlightSet.has(el.id);
                const pulse = isHl ? 1 + Math.sin(beatFrame / 6) * 0.03 : 1;

                if (el.type === "grid") {
                  const ox = el.origin?.[0] ?? 120;
                  const oy = el.origin?.[1] ?? 570;
                  return (
                    <g key={el.id} opacity={elSpring}>
                      <line
                        x1={ox}
                        y1={oy}
                        x2={CANVAS_W - 80}
                        y2={oy}
                        stroke={theme.textMuted}
                        strokeWidth={2.5}
                        markerEnd="url(#vc-arrow-neutral)"
                      />
                      <line
                        x1={ox}
                        y1={oy}
                        x2={ox}
                        y2={68}
                        stroke={theme.textMuted}
                        strokeWidth={2.5}
                        markerEnd="url(#vc-arrow-neutral)"
                      />
                      {el.xLabel && (
                        <text
                          x={CANVAS_W - 88}
                          y={oy + 34}
                          textAnchor="end"
                          fill={theme.textSecondary}
                          fontSize={20}
                          fontWeight={700}
                        >
                          {el.xLabel}
                        </text>
                      )}
                      {el.yLabel && (
                        <text
                          x={ox + 16}
                          y={84}
                          textAnchor="start"
                          fill={theme.textSecondary}
                          fontSize={20}
                          fontWeight={700}
                        >
                          {el.yLabel}
                        </text>
                      )}
                    </g>
                  );
                }

                if (el.type === "rect") {
                  const col = resolveToneColor(theme, el.tone || "primary");
                  const fillOp = el.fillOpacity ?? (isHl ? 0.24 : 0.14);
                  const cx = el.x + el.w / 2;
                  const cy = el.y + el.h / 2;
                  return (
                    <g
                      key={el.id}
                      opacity={elSpring}
                      transform={isHl ? `translate(${cx},${cy}) scale(${pulse}) translate(${-cx},${-cy})` : undefined}
                    >
                      <rect
                        x={el.x}
                        y={el.y}
                        width={el.w}
                        height={el.h}
                        rx={el.rx ?? 14}
                        fill={col}
                        fillOpacity={fillOp}
                        stroke={col}
                        strokeWidth={isHl ? 3.5 : 2}
                        strokeDasharray={el.dashed ? "8 6" : undefined}
                        filter={isHl ? "url(#vcGlow)" : undefined}
                      />
                      {el.label && (
                        <text
                          x={cx}
                          y={el.subLabel ? cy - 6 : cy + 7}
                          textAnchor="middle"
                          fill={theme.textPrimary}
                          fontSize={21}
                          fontWeight={800}
                        >
                          {el.label}
                        </text>
                      )}
                      {el.subLabel && (
                        <text
                          x={cx}
                          y={cy + 20}
                          textAnchor="middle"
                          fill={theme.textSecondary}
                          fontSize={16}
                          fontWeight={600}
                        >
                          {el.subLabel}
                        </text>
                      )}
                    </g>
                  );
                }

                if (el.type === "circle") {
                  const col = resolveToneColor(theme, el.tone || "primary");
                  const fillOp = el.fillOpacity ?? (isHl ? 0.3 : 0.16);
                  return (
                    <g key={el.id} opacity={elSpring}>
                      {isHl && (
                        <circle
                          cx={el.cx}
                          cy={el.cy}
                          r={el.r * (1.18 + Math.sin(beatFrame / 6) * 0.08)}
                          fill="none"
                          stroke={col}
                          strokeWidth={2}
                          opacity={0.45}
                        />
                      )}
                      <circle
                        cx={el.cx}
                        cy={el.cy}
                        r={el.r * interpolate(elSpring, [0, 1], [0.6, 1])}
                        fill={col}
                        fillOpacity={fillOp}
                        stroke={col}
                        strokeWidth={isHl ? 3.5 : 2.2}
                        strokeDasharray={el.dashed ? "7 5" : undefined}
                        filter={isHl ? "url(#vcGlow)" : undefined}
                      />
                      {el.label && (
                        <text
                          x={el.cx}
                          y={el.cy + 7}
                          textAnchor="middle"
                          fill={theme.textPrimary}
                          fontSize={19}
                          fontWeight={800}
                        >
                          {el.label}
                        </text>
                      )}
                    </g>
                  );
                }

                if (el.type === "line") {
                  const toneKey = el.tone || "primary";
                  const col = resolveToneColor(theme, toneKey);
                  const len = Math.max(1, Math.hypot(el.x2 - el.x1, el.y2 - el.y1));
                  const mx = (el.x1 + el.x2) / 2;
                  const my = (el.y1 + el.y2) / 2;
                  return (
                    <g key={el.id}>
                      <line
                        x1={el.x1}
                        y1={el.y1}
                        x2={el.x2}
                        y2={el.y2}
                        stroke={col}
                        strokeWidth={el.strokeWidth ?? (isHl ? 4.5 : 3)}
                        strokeLinecap="round"
                        strokeDasharray={el.dashed ? "9 7" : len}
                        strokeDashoffset={el.dashed ? 0 : len * (1 - drawProg)}
                        opacity={el.dashed ? drawProg : 1}
                        markerEnd={el.arrow && drawProg > 0.7 ? `url(#vc-arrow-${toneKey})` : undefined}
                        filter={isHl ? "url(#vcGlow)" : undefined}
                      />
                      {el.label && drawProg > 0.45 && (
                        <g opacity={interpolate(drawProg, [0.45, 0.85], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}>
                          <rect
                            x={mx - Math.max(60, el.label.length * 10)}
                            y={my - 28}
                            width={Math.max(120, el.label.length * 20)}
                            height={30}
                            rx={8}
                            fill={theme.surfaceElevated}
                            stroke={col}
                            strokeWidth={1.2}
                          />
                          <text
                            x={mx}
                            y={my - 7}
                            textAnchor="middle"
                            fill={col}
                            fontSize={16}
                            fontWeight={700}
                          >
                            {el.label}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                }

                if (el.type === "path") {
                  const toneKey = el.tone || "primary";
                  const col = resolveToneColor(theme, toneKey);
                  const estLen = estimatePathDrawLength(el.d);
                  return (
                    <g key={el.id}>
                      <path
                        d={el.d}
                        fill={el.fillOpacity ? col : "none"}
                        fillOpacity={el.fillOpacity ? el.fillOpacity * drawProg : 0}
                        stroke={col}
                        strokeWidth={el.strokeWidth ?? (isHl ? 5 : 3.8)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={el.dashed ? "10 8" : estLen}
                        strokeDashoffset={el.dashed ? 0 : estLen * (1 - drawProg)}
                        opacity={el.dashed ? drawProg : 1}
                        markerEnd={el.arrow && drawProg > 0.75 ? `url(#vc-arrow-${toneKey})` : undefined}
                        filter={isHl ? "url(#vcGlow)" : undefined}
                      />
                      {el.label && el.labelPos && drawProg > 0.5 && (
                        <text
                          x={el.labelPos[0]}
                          y={el.labelPos[1]}
                          textAnchor="middle"
                          fill={col}
                          fontSize={19}
                          fontWeight={800}
                          opacity={interpolate(drawProg, [0.5, 0.9], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
                        >
                          {el.label}
                        </text>
                      )}
                    </g>
                  );
                }

                if (el.type === "text") {
                  const col = el.tone ? resolveToneColor(theme, el.tone) : theme.textPrimary;
                  return (
                    <text
                      key={el.id}
                      x={el.x}
                      y={el.y}
                      textAnchor={el.align || "middle"}
                      fill={col}
                      fontSize={el.size || 20}
                      fontWeight={700}
                      opacity={elSpring}
                    >
                      {el.text}
                    </text>
                  );
                }
                return null;
              })}

              {/* Animated Waypoint Movers (Balls, Laser Beams, Sliding Kernels) */}
              {(props.movers || []).map((mover: VisualMover) => {
                const isActive = activeMoverSet.has(mover.id);
                if (!isActive || !mover.waypoints?.length) return null;
                const col = resolveToneColor(theme, mover.tone || "warn");
                const rawT = mover.loop
                  ? ((beatFrame % 75) / 75)
                  : interpolate(beatFrame, [6, Math.max(36, beatDur * 0.8)], [0, 1], {
                      extrapolateLeft: "clamp",
                      extrapolateRight: "clamp",
                      easing: Easing.inOut(Easing.cubic),
                    });
                const pos = samplePolyline(mover.waypoints, rawT);

                if (mover.shape === "box") {
                  const bw = mover.w || 110;
                  const bh = mover.h || 110;
                  return (
                    <g key={mover.id} transform={`translate(${pos.x - bw / 2}, ${pos.y - bh / 2})`}>
                      <rect
                        width={bw}
                        height={bh}
                        rx={12}
                        fill={col}
                        fillOpacity={0.22}
                        stroke={col}
                        strokeWidth={4}
                        filter="url(#vcGlow)"
                      />
                      {mover.label && (
                        <g transform={`translate(${bw / 2}, -14)`}>
                          <rect x={-64} y={-20} width={128} height={26} rx={999} fill={col} />
                          <text x={0} y={-2} textAnchor="middle" fill="#070B14" fontSize={14} fontWeight={800}>
                            {mover.label}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                }

                if (mover.shape === "beam") {
                  return (
                    <g key={mover.id} transform={`translate(${pos.x}, ${pos.y}) rotate(${pos.angleDeg})`}>
                      <rect
                        x={-36}
                        y={-5}
                        width={42}
                        height={10}
                        rx={5}
                        fill={col}
                        opacity={0.55}
                        filter="url(#vcGlow)"
                      />
                      <circle r={9} fill="#FFFFFF" stroke={col} strokeWidth={3.5} filter="url(#vcGlow)" />
                      {mover.label && (
                        <g transform={`rotate(${-pos.angleDeg}) translate(0, -28)`}>
                          <rect x={-74} y={-16} width={148} height={28} rx={999} fill={col} />
                          <text x={0} y={3} textAnchor="middle" fill="#070B14" fontSize={15} fontWeight={800}>
                            {mover.label}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                }

                // Default: glowing dot / ball (e.g., Gradient Descent ball)
                const r = mover.r || 14;
                return (
                  <g key={mover.id} transform={`translate(${pos.x}, ${pos.y})`}>
                    <circle r={r * 1.9} fill={col} opacity={0.25} />
                    <circle r={r} fill="#FFFFFF" stroke={col} strokeWidth={4} filter="url(#vcGlow)" />
                    {mover.label && (
                      <g transform={`translate(0, ${-r - 24})`}>
                        <rect x={-72} y={-16} width={144} height={28} rx={999} fill={col} />
                        <text x={0} y={3} textAnchor="middle" fill="#070B14" fontSize={15} fontWeight={800}>
                          {mover.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Spotlight FocusBox Vignette Mask + Tech Corner-Bracket Reticle */}
              {focusBox && focusAlpha > 0 && (
                <g opacity={focusAlpha}>
                  <rect
                    x={0}
                    y={0}
                    width={CANVAS_W}
                    height={CANVAS_H}
                    fill="rgba(4, 8, 18, 0.56)"
                    mask={`url(#${maskId})`}
                  />
                  {/* Corner bracket scanner frame */}
                  <rect
                    x={focusBox.x}
                    y={focusBox.y}
                    width={focusBox.w}
                    height={focusBox.h}
                    rx={16}
                    fill="none"
                    stroke={focusTone}
                    strokeWidth={3}
                    strokeDasharray="24 14"
                    filter="url(#vcGlow)"
                  />
                  {focusBox.label && (
                    <g transform={`translate(${focusBox.x + focusBox.w / 2}, ${Math.max(36, focusBox.y - 22)})`}>
                      <rect
                        x={-Math.max(90, focusBox.label.length * 12)}
                        y={-18}
                        width={Math.max(180, focusBox.label.length * 24)}
                        height={34}
                        rx={999}
                        fill={focusTone}
                      />
                      <text x={0} y={5} textAnchor="middle" fill="#070B14" fontSize={17} fontWeight={800}>
                        {focusBox.label}
                      </text>
                    </g>
                  )}
                </g>
              )}
            </g>
          </svg>
        </div>

        {/* Right: Live Callout Detail & Legend Panel */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Active Beat Callout Card */}
          <div
            style={{
              borderRadius: 24,
              background: theme.surfaceElevated,
              border: `2px solid ${activeCallout ? resolveToneColor(theme, activeCallout.tone || "primary") : theme.borderStrong}`,
              boxShadow: "0 18px 46px rgba(0, 0, 0, 0.28)",
              padding: "26px 28px",
              display: "flex",
              flexDirection: "column",
              gap: 14,
              opacity: cardSpring,
              transform: `translate3d(0, ${interpolate(cardSpring, [0, 1], [16, 0])}px, 0)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <span
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  padding: "4px 12px",
                  borderRadius: 999,
                  background: `${resolveToneColor(theme, activeCallout?.tone || "primary")}22`,
                  color: resolveToneColor(theme, activeCallout?.tone || "primary"),
                }}
              >
                当前焦点拆解 · 第 {current.beatIndex + 1}/{beats.length} 步
              </span>
              {activeCallout?.metric && (
                <span
                  style={{
                    fontSize: 17,
                    fontWeight: 800,
                    fontFamily: "Consolas, monospace",
                    color: resolveToneColor(theme, activeCallout.tone || "primary"),
                  }}
                >
                  {activeCallout.metric}
                </span>
              )}
            </div>

            <div style={{ fontSize: 28, fontWeight: 800, color: theme.textPrimary, lineHeight: 1.3 }}>
              {activeCallout?.title || title}
            </div>
            <div style={{ fontSize: 21, lineHeight: 1.55, color: theme.textSecondary }}>
              {activeCallout?.detail || current.beat.narration}
            </div>
          </div>

          {/* Component / Diagram Legend */}
          {props.legend && props.legend.length > 0 && (
            <div
              style={{
                flex: 1,
                borderRadius: 24,
                background: theme.surfaceElevated,
                border: `1.5px solid ${theme.border}`,
                padding: "22px 26px",
                display: "flex",
                flexDirection: "column",
                gap: 14,
                justifyContent: "center",
              }}
            >
              <div style={{ fontSize: 18, fontWeight: 800, color: theme.textMuted }}>
                核心构件与图例说明
              </div>
              {props.legend.map((item, li) => {
                const lCol = resolveToneColor(theme, item.tone || "primary");
                return (
                  <div
                    key={li}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 14,
                      padding: "10px 14px",
                      borderRadius: 14,
                      background:
                        theme.id === "dark-tech"
                          ? "rgba(15, 23, 42, 0.58)"
                          : "rgba(15, 23, 42, 0.04)",
                      borderLeft: `4px solid ${lCol}`,
                    }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <span style={{ fontSize: 19, fontWeight: 800, color: theme.textPrimary }}>
                        {item.label}
                      </span>
                      <span style={{ fontSize: 16, lineHeight: 1.4, color: theme.textSecondary }}>
                        {item.detail}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
