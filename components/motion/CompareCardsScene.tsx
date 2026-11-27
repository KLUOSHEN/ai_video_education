"use client";

import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { getActiveBeat, resolveToneColor, type ThemeTokens } from "./primitives";
import type { CompareCardsProps, ComputedBeatRange } from "./types";

export const CompareCardsScene: React.FC<{
  title: string;
  props: CompareCardsProps;
  beats: ComputedBeatRange[];
  theme: ThemeTokens;
}> = ({ title, props, beats, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { current, prev, beatFrame } = getActiveBeat(frame, beats);
  const action = current.beat.action || {};

  const revealCards = action.revealCards ?? props.cards.length;
  const focusCard = action.focusCard;
  const hasFocus = typeof focusCard === "number" && focusCard >= 0;

  // Determine the earliest beat where animateChart became true so bars animate smoothly once
  const chartStartBeat = beats.find((b) => b.beat.action?.animateChart);
  const chartActive = Boolean(
    action.animateChart ||
      (chartStartBeat && current.beatIndex >= chartStartBeat.beatIndex),
  );
  const chartElapsed =
    chartActive && chartStartBeat
      ? Math.max(0, frame - chartStartBeat.localStart)
      : 0;

  const titleEnter = spring({ frame, fps, config: { damping: 22, stiffness: 110 } });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        padding: "102px 64px 144px",
        display: "flex",
        flexDirection: "column",
        gap: 24,
        fontFamily: "var(--font-tight)",
      }}
    >
      {/* Header */}
      <h2
        style={{
          margin: 0,
          fontSize: 42,
          fontWeight: 800,
          color: theme.textPrimary,
          opacity: titleEnter,
          transform: `translate3d(0, ${interpolate(titleEnter, [0, 1], [14, 0])}px, 0)`,
        }}
      >
        {title}
      </h2>

      {/* Top Row: Staggered Knowledge Comparison Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${props.cards.length}, minmax(0, 1fr))`,
          gap: 24,
        }}
      >
        {props.cards.map((card, i) => {
          const isVisible = i < revealCards;
          const prevReveal = prev?.beat.action?.revealCards ?? 0;
          const justRevealed = isVisible && i >= prevReveal && prev !== null;
          const animFrame = justRevealed
            ? Math.max(0, beatFrame - (i - prevReveal) * 7)
            : isVisible
              ? Math.max(0, frame - i * 8)
              : 0;

          const cardSpring = isVisible
            ? spring({ frame: animFrame, fps, config: { damping: 18, stiffness: 120 } })
            : 0;

          const toneColor = resolveToneColor(theme, card.tone);
          const isFocused = focusCard === i;
          const dimOpacity = hasFocus && !isFocused ? 0.45 : 1;

          return (
            <div
              key={i}
              style={{
                borderRadius: 24,
                background: theme.surfaceElevated,
                border: `2px solid ${isFocused ? toneColor : theme.border}`,
                borderTop: `6px solid ${toneColor}`,
                boxShadow: isFocused
                  ? `0 22px 54px rgba(0, 0, 0, 0.34), 0 0 0 4px ${toneColor}22`
                  : "0 12px 30px rgba(0, 0, 0, 0.16)",
                padding: "24px 28px",
                display: "flex",
                flexDirection: "column",
                gap: 14,
                opacity: cardSpring * dimOpacity,
                transform: `translate3d(0, ${interpolate(cardSpring, [0, 1], [28, 0])}px, 0) scale(${isFocused ? 1.025 : 1})`,
                transition: "opacity 220ms ease, transform 220ms ease",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <span
                  style={{
                    padding: "4px 12px",
                    borderRadius: 999,
                    background: `${toneColor}20`,
                    color: toneColor,
                    fontSize: 15,
                    fontWeight: 800,
                  }}
                >
                  {card.tag}
                </span>
                {card.metric && (
                  <span
                    style={{
                      fontSize: 18,
                      fontWeight: 800,
                      color: toneColor,
                      fontFamily: "Consolas, monospace",
                    }}
                  >
                    {card.metric}
                  </span>
                )}
              </div>

              <div style={{ fontSize: 28, fontWeight: 800, color: theme.textPrimary }}>
                {card.title}
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 4 }}>
                {card.points.map((pt, pi) => (
                  <div
                    key={pi}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      fontSize: 20,
                      lineHeight: 1.48,
                      color: theme.textSecondary,
                    }}
                  >
                    <span style={{ color: toneColor, fontWeight: 900, marginTop: 1 }}>▸</span>
                    <span>{pt}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Row: Frame-Driven Animated Metric Bars */}
      {props.bars && props.bars.length > 0 && (
        <div
          style={{
            flex: 1,
            borderRadius: 24,
            background: theme.surfaceElevated,
            border: `1.5px solid ${theme.border}`,
            padding: "22px 30px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 21, fontWeight: 800, color: theme.textPrimary }}>
              {props.chartTitle || "核心指标量化对比"}
            </span>
            {props.verdict && (
              <span
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  color: theme.primary,
                  opacity: chartActive ? 1 : 0.4,
                }}
              >
                ✦ {props.verdict}
              </span>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {props.bars.map((bar, bi) => {
              const barGrow = chartActive
                ? interpolate(chartElapsed, [bi * 6, bi * 6 + 32], [0, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                    easing: Easing.out(Easing.cubic),
                  })
                : 0;
              const pct = (bar.value / Math.max(1, bar.maxValue)) * 100 * barGrow;
              const toneColor = resolveToneColor(theme, bar.tone);
              const isHighlighted = action.highlightBar === bi;

              return (
                <div
                  key={bi}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "340px 1fr 260px",
                    alignItems: "center",
                    gap: 20,
                    padding: "6px 12px",
                    borderRadius: 12,
                    background: isHighlighted ? `${toneColor}14` : "transparent",
                  }}
                >
                  <span
                    style={{
                      fontSize: 19,
                      fontWeight: isHighlighted ? 800 : 600,
                      color: isHighlighted ? theme.textPrimary : theme.textSecondary,
                    }}
                  >
                    {bar.label}
                  </span>
                  <div
                    style={{
                      height: 22,
                      borderRadius: 999,
                      background:
                        theme.id === "dark-tech"
                          ? "rgba(148, 163, 184, 0.14)"
                          : "rgba(15, 23, 42, 0.08)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.max(2, pct)}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: `linear-gradient(90deg, ${toneColor}CC, ${toneColor})`,
                        boxShadow: isHighlighted ? `0 0 18px ${toneColor}` : "none",
                      }}
                    />
                  </div>
                  <span
                    style={{
                      fontSize: 19,
                      fontWeight: 800,
                      color: toneColor,
                      textAlign: "right",
                      fontFamily: "Consolas, monospace",
                      opacity: barGrow,
                    }}
                  >
                    {bar.displayValue}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
