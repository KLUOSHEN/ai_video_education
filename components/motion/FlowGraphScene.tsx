"use client";

import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CameraRig,
  getActiveBeat,
  resolveToneColor,
  type ThemeTokens,
} from "./primitives";
import type { ComputedBeatRange, FlowEdge, FlowGraphProps, FlowNode } from "./types";

interface CurveGeom {
  path: string;
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  ex: number;
  ey: number;
  length: number;
  angleDeg: number;
  midX: number;
  midY: number;
}

function buildEdgeGeometry(from: FlowNode, to: FlowNode, edge: FlowEdge): CurveGeom {
  const fw = from.width ?? 340;
  const fh = from.height ?? 160;
  const tw = to.width ?? 340;
  const th = to.height ?? 160;

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const isMostlyHorizontal = Math.abs(dx) >= Math.abs(dy);

  let sx = from.x;
  let sy = from.y;
  let ex = to.x;
  let ey = to.y;
  const offset = edge.curveOffset ?? 0;

  if (isMostlyHorizontal) {
    const dir = dx >= 0 ? 1 : -1;
    sx = from.x + dir * (fw / 2 + 6);
    ex = to.x - dir * (tw / 2 + 10);
    // Offset vertically along the side of tall nodes (great for Client <-> Server handshakes!)
    const laneY = Math.max(-fh * 0.34, Math.min(fh * 0.34, offset * 0.45));
    sy = from.y + laneY;
    ey = to.y + laneY;
  } else {
    const dir = dy >= 0 ? 1 : -1;
    sy = from.y + dir * (fh / 2 + 6);
    ey = to.y - dir * (th / 2 + 10);
    sx = from.x + offset * 0.5;
    ex = to.x;
  }

  const cx = (sx + ex) / 2 + (isMostlyHorizontal ? 0 : offset * 1.4);
  const cy = (sy + ey) / 2 + (isMostlyHorizontal ? offset * 0.55 : 0);

  const path = `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`;
  // Approximate quadratic Bezier arc length using 12 chord samples
  let length = 0;
  let px = sx;
  let py = sy;
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    const u = 1 - t;
    const nx = u * u * sx + 2 * u * t * cx + t * t * ex;
    const ny = u * u * sy + 2 * u * t * cy + t * t * ey;
    length += Math.hypot(nx - px, ny - py);
    px = nx;
    py = ny;
  }

  const endTangentX = 2 * (ex - cx);
  const endTangentY = 2 * (ey - cy);
  const angleDeg = (Math.atan2(endTangentY, endTangentX) * 180) / Math.PI;

  const midX = 0.25 * sx + 0.5 * cx + 0.25 * ex;
  const midY = 0.25 * sy + 0.5 * cy + 0.25 * ey;

  return { path, sx, sy, cx, cy, ex, ey, length: Math.max(1, length), angleDeg, midX, midY };
}

function pointOnQuad(g: CurveGeom, t: number): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * g.sx + 2 * u * t * g.cx + t * t * g.ex,
    y: u * u * g.sy + 2 * u * t * g.cy + t * t * g.ey,
  };
}

export const FlowGraphScene: React.FC<{
  title: string;
  props: FlowGraphProps;
  beats: ComputedBeatRange[];
  theme: ThemeTokens;
}> = ({ title, props, beats, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { current, prev, beatFrame } = getActiveBeat(frame, beats);
  const action = current.beat.action || {};

  const nodeMap = new Map(props.nodes.map((n) => [n.id, n]));
  const completedSet = new Set(action.completedEdges || []);
  const pulseSet = new Set(action.pulseNodes || []);

  // Accumulate latest badge overrides across beats up to current
  const mergedBadges: Record<string, string> = {};
  props.nodes.forEach((n) => {
    if (n.initialBadge) mergedBadges[n.id] = n.initialBadge;
  });
  for (let i = 0; i <= current.beatIndex; i++) {
    const nb = beats[i]?.beat.action?.nodeBadges;
    if (nb) Object.assign(mergedBadges, nb);
  }

  const drawProgress = interpolate(beatFrame, [6, 52], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  // Glowing packet flies repeatedly or cleanly across the active edge
  const packetT = interpolate(beatFrame, [10, 68], [0.06, 0.94], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.quad),
  });
  const packetOpacity = interpolate(beatFrame, [8, 16, 62, 74], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const titleEnter = spring({ frame, fps, config: { damping: 22, stiffness: 110 } });
  const annEnter = spring({ frame: Math.max(0, beatFrame - 10), fps, config: { damping: 20, stiffness: 120 } });

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: "var(--font-tight)" }}>
      {/* Fixed scene header outside camera rig so title stays anchored and crisp */}
      <div
        style={{
          position: "absolute",
          top: 96,
          left: 64,
          right: 64,
          zIndex: 25,
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          opacity: titleEnter,
          transform: `translate3d(0, ${interpolate(titleEnter, [0, 1], [16, 0])}px, 0)`,
        }}
      >
        <h2
          style={{
            margin: 0,
            fontSize: 44,
            fontWeight: 800,
            color: theme.textPrimary,
            letterSpacing: "-0.015em",
          }}
        >
          {title}
        </h2>
        {props.canvasHint && (
          <span style={{ fontSize: 20, color: theme.textMuted }}>{props.canvasHint}</span>
        )}
      </div>

      {/* Continuous Spatial Camera Stage */}
      <CameraRig
        from={prev?.beat.action?.camera}
        to={action.camera}
        beatFrame={beatFrame}
      >
        {/* SVG Edges Layer */}
        <svg
          width={1920}
          height={1080}
          viewBox="0 0 1920 1080"
          style={{ position: "absolute", inset: 0, overflow: "visible" }}
        >
          <defs>
            <filter id="edgeGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {props.edges.map((edge) => {
            const from = nodeMap.get(edge.from);
            const to = nodeMap.get(edge.to);
            if (!from || !to) return null;

            const isDrawing = action.drawEdge === edge.id;
            const isCompleted = completedSet.has(edge.id);
            const geom = buildEdgeGeometry(from, to, edge);
            const color = resolveToneColor(theme, edge.tone);

            const prog = isCompleted ? 1 : isDrawing ? drawProgress : 0;
            const showGhost = !isCompleted && !isDrawing;

            // Arrowhead visibility once line nears target
            const arrowOpacity = isCompleted
              ? 0.85
              : isDrawing
                ? interpolate(prog, [0.78, 0.98], [0, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  })
                : 0;

            const labelOpacity = isCompleted
              ? 0.78
              : isDrawing
                ? interpolate(prog, [0.25, 0.65], [0, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  })
                : 0;

            const pkt = isDrawing ? pointOnQuad(geom, packetT) : null;

            return (
              <g key={edge.id}>
                {/* Faint guide track before edge activates */}
                <path
                  d={geom.path}
                  fill="none"
                  stroke={theme.border}
                  strokeWidth={2}
                  strokeDasharray="6 8"
                  opacity={showGhost ? 0.5 : 0.2}
                />

                {/* Active / completed drawn stroke */}
                {prog > 0 && (
                  <path
                    d={geom.path}
                    fill="none"
                    stroke={color}
                    strokeWidth={isDrawing ? 5 : 3.5}
                    strokeLinecap="round"
                    strokeDasharray={geom.length}
                    strokeDashoffset={geom.length * (1 - prog)}
                    opacity={isDrawing ? 1 : 0.72}
                    filter={isDrawing ? "url(#edgeGlow)" : undefined}
                  />
                )}

                {/* Arrowhead */}
                {arrowOpacity > 0 && (
                  <g
                    transform={`translate(${geom.ex}, ${geom.ey}) rotate(${geom.angleDeg})`}
                    opacity={arrowOpacity}
                  >
                    <polygon points="0,0 -18,-9 -14,0 -18,9" fill={color} />
                  </g>
                )}

                {/* Edge label pill */}
                {labelOpacity > 0 && (
                  <g transform={`translate(${geom.midX}, ${geom.midY - 12})`} opacity={labelOpacity}>
                    <rect
                      x={-230}
                      y={-28}
                      width={460}
                      height={edge.subLabel && isDrawing ? 62 : 42}
                      rx={14}
                      fill={theme.surfaceElevated}
                      stroke={isDrawing ? color : theme.border}
                      strokeWidth={isDrawing ? 2 : 1.2}
                    />
                    <text
                      x={0}
                      y={-2}
                      textAnchor="middle"
                      fill={isDrawing ? color : theme.textPrimary}
                      fontSize={20}
                      fontWeight={700}
                      fontFamily="var(--font-tight)"
                    >
                      {edge.label}
                    </text>
                    {edge.subLabel && isDrawing && (
                      <text
                        x={0}
                        y={22}
                        textAnchor="middle"
                        fill={theme.textSecondary}
                        fontSize={15}
                        fontWeight={500}
                        fontFamily="var(--font-tight)"
                      >
                        {edge.subLabel}
                      </text>
                    )}
                  </g>
                )}

                {/* Glowing animated packet traveling along curve */}
                {isDrawing && pkt && packetOpacity > 0 && (
                  <g transform={`translate(${pkt.x}, ${pkt.y})`} opacity={packetOpacity}>
                    <circle r={16} fill={color} opacity={0.28} />
                    <circle r={8} fill="#FFFFFF" stroke={color} strokeWidth={3} />
                    {action.packetLabel && (
                      <g transform="translate(0, -34)">
                        <rect
                          x={-92}
                          y={-18}
                          width={184}
                          height={32}
                          rx={999}
                          fill={color}
                        />
                        <text
                          x={0}
                          y={4}
                          textAnchor="middle"
                          fill="#070B14"
                          fontSize={16}
                          fontWeight={800}
                          fontFamily="var(--font-tight)"
                        >
                          {action.packetLabel}
                        </text>
                      </g>
                    )}
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {/* HTML Node Cards Layer */}
        {props.nodes.map((node, i) => {
          const w = node.width ?? 340;
          const h = node.height ?? 160;
          const toneColor = resolveToneColor(theme, node.tone);
          const isPulsing = pulseSet.has(node.id);
          const enter = spring({
            frame: Math.max(0, frame - i * 5),
            fps,
            config: { damping: 18, stiffness: 120 },
          });
          const pulseWave = isPulsing ? 1 + Math.sin(beatFrame / 7) * 0.024 : 1;
          const badgeText = mergedBadges[node.id];

          return (
            <div
              key={node.id}
              style={{
                position: "absolute",
                left: node.x - w / 2,
                top: node.y - h / 2,
                width: w,
                height: h,
                borderRadius: 24,
                background: theme.surfaceElevated,
                border: `2px solid ${isPulsing ? toneColor : theme.border}`,
                boxShadow: isPulsing
                  ? `0 20px 55px rgba(0, 0, 0, 0.35), 0 0 0 6px ${toneColor}24`
                  : "0 14px 36px rgba(0, 0, 0, 0.22)",
                padding: "24px 28px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                gap: 10,
                opacity: enter,
                transform: `scale(${interpolate(enter, [0, 1], [0.9, 1]) * pulseWave})`,
              }}
            >
              {/* Live status badge pill */}
              {badgeText && (
                <div
                  style={{
                    alignSelf: "flex-start",
                    padding: "5px 14px",
                    borderRadius: 999,
                    background: `${toneColor}22`,
                    border: `1px solid ${toneColor}`,
                    color: toneColor,
                    fontSize: 16,
                    fontWeight: 800,
                    letterSpacing: "0.06em",
                  }}
                >
                  {badgeText}
                </div>
              )}
              <div
                style={{
                  fontSize: 30,
                  fontWeight: 800,
                  color: theme.textPrimary,
                  lineHeight: 1.25,
                }}
              >
                {node.label}
              </div>
              {node.sub && (
                <div
                  style={{
                    fontSize: 19,
                    color: theme.textSecondary,
                    lineHeight: 1.45,
                  }}
                >
                  {node.sub}
                </div>
              )}
            </div>
          );
        })}
      </CameraRig>

      {/* Floating teaching insight pill above subtitle safe zone */}
      {action.annotation && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 138,
            display: "flex",
            justifyContent: "center",
            zIndex: 30,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              opacity: annEnter,
              transform: `translate3d(0, ${interpolate(annEnter, [0, 1], [14, 0])}px, 0)`,
              padding: "12px 28px",
              borderRadius: 999,
              background:
                theme.id === "dark-tech"
                  ? "rgba(56, 189, 248, 0.14)"
                  : "rgba(37, 99, 235, 0.1)",
              border: `1.5px solid ${theme.borderStrong}`,
              color: theme.textPrimary,
              fontSize: 22,
              fontWeight: 700,
              backdropFilter: "blur(10px)",
            }}
          >
            ✦ {action.annotation}
          </div>
        </div>
      )}
    </div>
  );
};
