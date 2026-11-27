"use client";

import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CameraRig,
  getActiveBeat,
  resolveToneColor,
  type ThemeTokens,
} from "./primitives";
import type { ComputedBeatRange, TitleHeroProps } from "./types";

export const TitleHeroScene: React.FC<{
  kicker: string;
  props: TitleHeroProps;
  beats: ComputedBeatRange[];
  theme: ThemeTokens;
}> = ({ props, beats, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { current, prev, beatFrame } = getActiveBeat(frame, beats);

  const badgeSpring = spring({ frame, fps, config: { damping: 20, stiffness: 120 } });
  const titleSpring = spring({ frame: Math.max(0, frame - 6), fps, config: { damping: 20, stiffness: 100 } });
  const subSpring = spring({ frame: Math.max(0, frame - 14), fps, config: { damping: 22, stiffness: 110 } });

  const revealCount = current.beat.action?.revealCount ?? props.tags.length;
  const focusTag = current.beat.action?.focusTag;

  // Subtle decorative rotating ring in background
  const ringDeg = interpolate(frame, [0, 300], [0, 45], { extrapolateRight: "extend" });
  const accentLineW = interpolate(frame, [8, 34], [0, 140], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  return (
    <CameraRig
      from={prev?.beat.action?.camera}
      to={current.beat.action?.camera}
      beatFrame={beatFrame}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "110px 120px 150px",
          fontFamily: "var(--font-tight)",
        }}
      >
        {/* Subtle decorative orbital geometry behind headline */}
        <svg
          width="760"
          height="760"
          viewBox="0 0 760 760"
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: `translate(-50%, -54%) rotate(${ringDeg}deg)`,
            opacity: theme.id === "dark-tech" ? 0.24 : 0.14,
            pointerEvents: "none",
          }}
        >
          <circle
            cx="380"
            cy="380"
            r="320"
            fill="none"
            stroke={theme.primary}
            strokeWidth="1.5"
            strokeDasharray="10 14"
          />
          <circle
            cx="380"
            cy="380"
            r="245"
            fill="none"
            stroke={theme.secondary}
            strokeWidth="1"
            strokeDasharray="4 10"
          />
          <circle cx="380" cy="60" r="6" fill={theme.primary} />
          <circle cx="700" cy="380" r="5" fill={theme.secondary} />
        </svg>

        {/* Top badge */}
        {props.badge && (
          <div
            style={{
              opacity: badgeSpring,
              transform: `translate3d(0, ${interpolate(badgeSpring, [0, 1], [18, 0])}px, 0)`,
              padding: "9px 24px",
              borderRadius: 999,
              background:
                props.mode === "summary"
                  ? "rgba(52, 211, 153, 0.14)"
                  : theme.id === "dark-tech"
                    ? "rgba(56, 189, 248, 0.14)"
                    : "rgba(37, 99, 235, 0.1)",
              border: `1px solid ${props.mode === "summary" ? theme.success : theme.borderStrong}`,
              color: props.mode === "summary" ? theme.success : theme.primary,
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: "0.14em",
              marginBottom: 28,
            }}
          >
            {props.badge}
          </div>
        )}

        {/* Headline */}
        <h1
          style={{
            margin: 0,
            textAlign: "center",
            fontSize: 96,
            lineHeight: 1.12,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            color: theme.textPrimary,
            opacity: titleSpring,
            transform: `translate3d(0, ${interpolate(titleSpring, [0, 1], [32, 0])}px, 0) scale(${interpolate(titleSpring, [0, 1], [0.96, 1])})`,
            textShadow:
              theme.id === "dark-tech" ? "0 14px 48px rgba(56, 189, 248, 0.2)" : "none",
          }}
        >
          {props.headline}
        </h1>

        {/* Animated divider */}
        <div
          style={{
            width: accentLineW,
            height: 5,
            borderRadius: 999,
            background: `linear-gradient(90deg, ${theme.primary}, ${theme.secondary})`,
            margin: "28px 0 26px",
          }}
        />

        {/* Subheadline */}
        <p
          style={{
            margin: 0,
            maxWidth: 1220,
            textAlign: "center",
            fontSize: 34,
            lineHeight: 1.5,
            fontWeight: 500,
            color: theme.textSecondary,
            opacity: subSpring,
            transform: `translate3d(0, ${interpolate(subSpring, [0, 1], [20, 0])}px, 0)`,
            marginBottom: 52,
          }}
        >
          {props.subheadline}
        </p>

        {/* Staggered kinetic highlight cards */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, props.tags.length))}, minmax(0, 1fr))`,
            gap: 28,
            width: "100%",
            maxWidth: 1480,
          }}
        >
          {props.tags.map((tag, i) => {
            const isRevealed = i < revealCount;
            const localDelay = i === 0 ? 18 : i * 9;
            // Anchor spring to beatFrame for newly revealed tags, or frame for initial
            const prevReveal = prev?.beat.action?.revealCount ?? 0;
            const justRevealed = isRevealed && i >= prevReveal && prev !== null;
            const animFrame = justRevealed
              ? Math.max(0, beatFrame - (i - prevReveal) * 8)
              : isRevealed
                ? Math.max(0, frame - localDelay)
                : 0;

            const cardSpring = isRevealed
              ? spring({ frame: animFrame, fps, config: { damping: 18, stiffness: 125 } })
              : 0;

            const toneColor = resolveToneColor(theme, tag.accent);
            const isFocused = focusTag === i;

            return (
              <div
                key={i}
                style={{
                  opacity: cardSpring,
                  transform: `translate3d(0, ${interpolate(cardSpring, [0, 1], [34, 0])}px, 0) scale(${isFocused ? 1.035 : 1})`,
                  background: theme.surfaceElevated,
                  border: `1.5px solid ${isFocused ? toneColor : theme.border}`,
                  boxShadow: isFocused
                    ? `0 20px 50px rgba(0, 0, 0, 0.28), 0 0 0 1px ${toneColor}44`
                    : "0 12px 32px rgba(0, 0, 0, 0.16)",
                  borderRadius: 24,
                  padding: "28px 32px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  transition: "border-color 220ms ease, transform 220ms ease",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 12,
                      background: `${toneColor}22`,
                      border: `1.5px solid ${toneColor}`,
                      color: toneColor,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 20,
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    0{i + 1}
                  </div>
                  <div
                    style={{
                      fontSize: 28,
                      fontWeight: 700,
                      color: theme.textPrimary,
                    }}
                  >
                    {tag.label}
                  </div>
                </div>
                {tag.detail && (
                  <div
                    style={{
                      fontSize: 22,
                      lineHeight: 1.5,
                      color: theme.textSecondary,
                      paddingLeft: 52,
                    }}
                  >
                    {tag.detail}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer hint */}
        {props.footerHint && (
          <div
            style={{
              marginTop: 42,
              fontSize: 21,
              color: theme.textMuted,
              opacity: interpolate(frame, [26, 48], [0, 0.9], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
            }}
          >
            {props.footerHint}
          </div>
        )}
      </div>
    </CameraRig>
  );
};
