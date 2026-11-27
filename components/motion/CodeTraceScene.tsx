"use client";

import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { getActiveBeat, type ThemeTokens } from "./primitives";
import type { CodeTraceProps, ComputedBeatRange } from "./types";

const CODE_LINE_HEIGHT = 54;
const CODE_TOP_PADDING = 26;

/** Lightweight zero-dependency syntax coloring for Python / JS / C-like code */
function highlightLine(line: string): React.ReactNode {
  const commentIdx = line.indexOf("#");
  const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
  const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : "";

  const tokens = codePart.split(
    /(\b(?:def|return|for|in|if|else|elif|while|range|len|const|let|var|function|true|false|True|False|None)\b|\b\d+\b)/g,
  );

  return (
    <>
      {tokens.map((tok, i) => {
        if (
          /^(def|return|for|in|if|else|elif|while|const|let|var|function)$/.test(tok)
        ) {
          return (
            <span key={i} style={{ color: "#C084FC", fontWeight: 700 }}>
              {tok}
            </span>
          );
        }
        if (/^(range|len|True|False|None|true|false)$/.test(tok)) {
          return (
            <span key={i} style={{ color: "#38BDF8" }}>
              {tok}
            </span>
          );
        }
        if (/^\d+$/.test(tok)) {
          return (
            <span key={i} style={{ color: "#FBBF24" }}>
              {tok}
            </span>
          );
        }
        return (
          <span key={i} style={{ color: "#E2E8F0" }}>
            {tok}
          </span>
        );
      })}
      {commentPart && (
        <span style={{ color: "#64748B", fontStyle: "italic" }}>{commentPart}</span>
      )}
    </>
  );
}

export const CodeTraceScene: React.FC<{
  title: string;
  props: CodeTraceProps;
  beats: ComputedBeatRange[];
  theme: ThemeTokens;
}> = ({ title, props, beats, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { current, prev, beatFrame } = getActiveBeat(frame, beats);
  const action = current.beat.action || {};

  const lines = props.code.split("\n");
  const curFocus = action.focusLines || [1, 1];
  const prevFocus = prev?.beat.action?.focusLines || curFocus;

  // Smooth spring-driven spotlight band sliding between code line ranges
  const focusSpring = spring({
    frame: beatFrame,
    fps,
    config: { damping: 22, stiffness: 120 },
  });

  const fromTop = CODE_TOP_PADDING + (prevFocus[0] - 1) * CODE_LINE_HEIGHT;
  const toTop = CODE_TOP_PADDING + (curFocus[0] - 1) * CODE_LINE_HEIGHT;
  const fromHeight = (prevFocus[1] - prevFocus[0] + 1) * CODE_LINE_HEIGHT;
  const toHeight = (curFocus[1] - curFocus[0] + 1) * CODE_LINE_HEIGHT;

  const bandTop = interpolate(focusSpring, [0, 1], [fromTop, toTop]);
  const bandHeight = interpolate(focusSpring, [0, 1], [fromHeight, toHeight]);

  const enter = spring({ frame, fps, config: { damping: 20, stiffness: 110 } });
  const stateSpring = spring({ frame: beatFrame, fps, config: { damping: 18, stiffness: 130 } });

  const variables = action.variables || [];
  const arrayState = action.arrayState;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        padding: "102px 64px 144px",
        display: "flex",
        flexDirection: "column",
        gap: 26,
        fontFamily: "var(--font-tight)",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          opacity: enter,
          transform: `translate3d(0, ${interpolate(enter, [0, 1], [16, 0])}px, 0)`,
        }}
      >
        <h2 style={{ margin: 0, fontSize: 42, fontWeight: 800, color: theme.textPrimary }}>
          {title}
        </h2>
        <span
          style={{
            padding: "6px 16px",
            borderRadius: 10,
            background: theme.surface,
            border: `1px solid ${theme.border}`,
            fontSize: 18,
            color: theme.primary,
            fontWeight: 700,
          }}
        >
          {props.filename}
        </span>
      </div>

      {/* Main Split Stage: IDE Left + Live Execution Monitor Right */}
      <div
        style={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: "1.12fr 0.88fr",
          gap: 32,
          minHeight: 0,
        }}
      >
        {/* Left: Code Editor with animated spotlight bar */}
        <div
          style={{
            borderRadius: 24,
            background: theme.codeBg,
            border: `1.5px solid ${theme.borderStrong}`,
            boxShadow: "0 24px 60px rgba(0, 0, 0, 0.35)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            opacity: enter,
          }}
        >
          {/* Mac-style window bar */}
          <div
            style={{
              height: 48,
              padding: "0 22px",
              borderBottom: "1px solid rgba(148, 163, 184, 0.14)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: "rgba(255, 255, 255, 0.03)",
            }}
          >
            <div style={{ display: "flex", gap: 9 }}>
              <span style={{ width: 12, height: 12, borderRadius: "50%", background: "#FB7185" }} />
              <span style={{ width: 12, height: 12, borderRadius: "50%", background: "#FBBF24" }} />
              <span style={{ width: 12, height: 12, borderRadius: "50%", background: "#34D399" }} />
            </div>
            <span style={{ fontSize: 16, color: "#94A3B8", fontFamily: "Consolas, monospace" }}>
              {props.filename} · {props.language.toUpperCase()}
            </span>
          </div>

          {/* Code lines container */}
          <div
            style={{
              position: "relative",
              flex: 1,
              padding: `${CODE_TOP_PADDING}px 0`,
              fontFamily: "Consolas, 'JetBrains Mono', 'Fira Code', monospace",
              fontSize: 25,
            }}
          >
            {/* Smooth sliding highlight bar */}
            <div
              style={{
                position: "absolute",
                left: 14,
                right: 14,
                top: bandTop,
                height: bandHeight,
                borderRadius: 14,
                background: "rgba(56, 189, 248, 0.15)",
                borderLeft: `5px solid ${theme.primary}`,
                boxShadow: "0 0 28px rgba(56, 189, 248, 0.18)",
                pointerEvents: "none",
              }}
            />

            {lines.map((line, idx) => {
              const lineNo = idx + 1;
              const isFocused = lineNo >= curFocus[0] && lineNo <= curFocus[1];
              return (
                <div
                  key={lineNo}
                  style={{
                    position: "relative",
                    height: CODE_LINE_HEIGHT,
                    display: "flex",
                    alignItems: "center",
                    padding: "0 28px",
                    opacity: isFocused ? 1 : 0.42,
                    transform: isFocused ? "translate3d(4px, 0, 0)" : "none",
                    transition: "opacity 180ms ease, transform 180ms ease",
                  }}
                >
                  <span
                    style={{
                      width: 44,
                      fontSize: 18,
                      color: isFocused ? theme.primary : "#475569",
                      fontWeight: isFocused ? 700 : 500,
                      userSelect: "none",
                      flexShrink: 0,
                    }}
                  >
                    {lineNo}
                  </span>
                  <span style={{ whiteSpace: "pre" }}>{highlightLine(line)}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Live Execution State + Array Visualizer + Teacher Callout */}
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          {/* Variables panel */}
          <div
            style={{
              borderRadius: 24,
              background: theme.surfaceElevated,
              border: `1.5px solid ${theme.border}`,
              padding: "24px 28px",
              display: "flex",
              flexDirection: "column",
              gap: 18,
            }}
          >
            <div style={{ fontSize: 20, fontWeight: 700, color: theme.textMuted }}>
              {props.panelTitle || "实时变量状态"}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
              {variables.map((v, i) => {
                const pop = v.changed ? interpolate(stateSpring, [0, 0.5, 1], [0.94, 1.06, 1]) : 1;
                return (
                  <div
                    key={i}
                    style={{
                      borderRadius: 16,
                      padding: "16px 18px",
                      background: v.changed
                        ? "rgba(251, 191, 36, 0.12)"
                        : theme.id === "dark-tech"
                          ? "rgba(15, 23, 42, 0.65)"
                          : "rgba(15, 23, 42, 0.04)",
                      border: `1.5px solid ${v.changed ? theme.warn : theme.border}`,
                      transform: `scale(${pop})`,
                    }}
                  >
                    <div style={{ fontSize: 16, color: theme.textMuted, fontFamily: "Consolas, monospace" }}>
                      {v.name}
                    </div>
                    <div
                      style={{
                        fontSize: 32,
                        fontWeight: 800,
                        color: v.changed ? theme.warn : theme.textPrimary,
                        marginTop: 4,
                        fontFamily: "Consolas, monospace",
                      }}
                    >
                      {v.value}
                    </div>
                    {v.hint && (
                      <div style={{ fontSize: 14, color: theme.textSecondary, marginTop: 4 }}>
                        {v.hint}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Array & Pointers Visualizer */}
          {arrayState && (
            <div
              style={{
                flex: 1,
                borderRadius: 24,
                background: theme.surfaceElevated,
                border: `1.5px solid ${theme.border}`,
                padding: "26px 28px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 20, fontWeight: 700, color: theme.textMuted }}>
                  数组内存视图
                </span>
                {arrayState.caption && (
                  <span style={{ fontSize: 18, fontWeight: 600, color: theme.primary }}>
                    {arrayState.caption}
                  </span>
                )}
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 16,
                  padding: "36px 0 42px",
                }}
              >
                {arrayState.values.map((val, idx) => {
                  const isPivot = arrayState.pivotIndex === idx;
                  const isSorted = (arrayState.sortedIndices || []).includes(idx);
                  const isSwapped =
                    arrayState.swapped &&
                    (arrayState.swapped[0] === idx || arrayState.swapped[1] === idx);

                  const bounceY = isSwapped
                    ? interpolate(stateSpring, [0, 0.45, 1], [-22, -6, 0])
                    : 0;

                  const borderColor = isSorted
                    ? theme.success
                    : isPivot
                      ? theme.warn
                      : isSwapped
                        ? theme.primary
                        : theme.border;

                  const bgColor = isSorted
                    ? "rgba(52, 211, 153, 0.18)"
                    : isPivot
                      ? "rgba(251, 191, 36, 0.18)"
                      : isSwapped
                        ? "rgba(56, 189, 248, 0.2)"
                        : theme.surface;

                  const cellPointers = (arrayState.pointers || []).filter((p) => p.index === idx);

                  return (
                    <div
                      key={idx}
                      style={{
                        position: "relative",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        transform: `translate3d(0, ${bounceY}px, 0)`,
                      }}
                    >
                      {/* Index label on top */}
                      <div style={{ fontSize: 15, color: theme.textMuted, marginBottom: 8 }}>
                        [{idx}]
                      </div>

                      {/* Value cell */}
                      <div
                        style={{
                          width: 96,
                          height: 96,
                          borderRadius: 18,
                          background: bgColor,
                          border: `2.5px solid ${borderColor}`,
                          boxShadow: isSwapped || isSorted ? `0 0 24px ${borderColor}44` : "none",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 38,
                          fontWeight: 800,
                          color: theme.textPrimary,
                          fontFamily: "Consolas, monospace",
                        }}
                      >
                        {val}
                      </div>

                      {/* Pointers below cell */}
                      <div
                        style={{
                          position: "absolute",
                          top: 132,
                          display: "flex",
                          gap: 6,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {cellPointers.map((ptr, pi) => (
                          <span
                            key={pi}
                            style={{
                              padding: "4px 12px",
                              borderRadius: 999,
                              background: ptr.color || theme.primary,
                              color: "#070B14",
                              fontSize: 15,
                              fontWeight: 800,
                            }}
                          >
                            ↑ {ptr.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Teacher Callout Bubble */}
          {action.callout && (
            <div
              style={{
                borderRadius: 20,
                padding: "20px 26px",
                background:
                  theme.id === "dark-tech"
                    ? "rgba(56, 189, 248, 0.12)"
                    : "rgba(37, 99, 235, 0.08)",
                border: `1.5px solid ${theme.borderStrong}`,
                fontSize: 22,
                lineHeight: 1.45,
                fontWeight: 700,
                color: theme.textPrimary,
                opacity: stateSpring,
                transform: `translate3d(0, ${interpolate(stateSpring, [0, 1], [10, 0])}px, 0)`,
              }}
            >
              💡 {action.callout}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
