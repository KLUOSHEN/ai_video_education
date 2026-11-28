"use client";

import React, { useMemo } from "react";
import katex from "katex";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CameraRig,
  getActiveBeat,
  resolveToneColor,
  type ThemeTokens,
} from "./primitives";
import type { ComputedBeatRange, FormulaDeriveProps } from "./types";

function renderLatexHtml(latex: string, displayMode: boolean): string {
  const cleaned = String(latex || "")
    .trim()
    .replace(/^\$\$|\$\$$/g, "")
    .replace(/^\$|\$$/g, "");
  if (!cleaned) return "";
  try {
    return katex.renderToString(cleaned, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return cleaned.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
}

export const FormulaDeriveScene: React.FC<{
  title: string;
  props: FormulaDeriveProps;
  beats: ComputedBeatRange[];
  theme: ThemeTokens;
}> = ({ title, props, beats, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { current, prev, beatFrame } = getActiveBeat(frame, beats);
  const action = current.beat.action || {};

  const stepCount = props.steps.length;
  const revealSteps = Math.max(
    1,
    Math.min(stepCount, action.revealSteps ?? Math.min(stepCount, current.beatIndex + 1)),
  );
  const focusStep =
    typeof action.focusStep === "number"
      ? Math.max(0, Math.min(stepCount - 1, action.focusStep))
      : revealSteps - 1;
  const focusSymbol =
    typeof action.focusSymbol === "number" ? action.focusSymbol : null;

  const hasMatrix = Boolean(
    props.matrix &&
      Array.isArray(props.matrix.values) &&
      props.matrix.values.length > 0,
  );
  const matrixStartBeat = beats.find((b) => b.beat.action?.showMatrix);
  const matrixActive = Boolean(
    hasMatrix &&
      (action.showMatrix ||
        (matrixStartBeat && current.beatIndex >= matrixStartBeat.beatIndex) ||
        current.beatIndex >= beats.length - 1),
  );
  const matrixElapsed =
    matrixActive && matrixStartBeat
      ? Math.max(0, frame - matrixStartBeat.localStart)
      : matrixActive
        ? beatFrame
        : 0;

  const titleEnter = spring({ frame, fps, config: { damping: 22, stiffness: 110 } });
  const insightSpring = spring({
    frame: Math.max(0, beatFrame - 8),
    fps,
    config: { damping: 20, stiffness: 125 },
  });

  // Pre-render KaTeX HTML strings deterministically
  const renderedSteps = useMemo(
    () => props.steps.map((s) => renderLatexHtml(s.latex, true)),
    [props.steps],
  );
  const renderedSymbols = useMemo(
    () => props.symbols.map((s) => renderLatexHtml(s.sym, false)),
    [props.symbols],
  );

  // Compute min/max for heatmap normalization
  const matrixRange = useMemo(() => {
    if (!props.matrix?.values?.length) return { min: 0, max: 1 };
    const flat = props.matrix.values.flat().filter((v) => Number.isFinite(v));
    if (!flat.length) return { min: 0, max: 1 };
    const min = Math.min(...flat);
    const max = Math.max(...flat);
    return { min, max: max === min ? min + 1 : max };
  }, [props.matrix]);

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: "var(--font-tight)" }}>
      {/* Fixed Header */}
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
          gap: 20,
          opacity: titleEnter,
          transform: `translate3d(0, ${interpolate(titleEnter, [0, 1], [16, 0])}px, 0)`,
        }}
      >
        <h2
          style={{
            margin: 0,
            fontSize: 42,
            fontWeight: 800,
            color: theme.textPrimary,
            letterSpacing: "-0.015em",
          }}
        >
          {title}
        </h2>
        {props.subtitle && (
          <span style={{ fontSize: 20, color: theme.textMuted }}>{props.subtitle}</span>
        )}
      </div>

      {/* Camera-controlled derivation & visual analysis workspace */}
      <CameraRig
        from={prev?.beat.action?.camera}
        to={action.camera}
        beatFrame={beatFrame}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            padding: "168px 64px 150px",
            display: "grid",
            gridTemplateColumns: "1.14fr 0.86fr",
            gap: 32,
            alignItems: "stretch",
          }}
        >
          {/* Left Column: Progressive Step-by-Step KaTeX Derivation Chain */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 18,
            }}
          >
            {props.steps.map((step, idx) => {
              const isRevealed = idx < revealSteps;
              const prevRevealed = prev?.beat.action?.revealSteps ?? 0;
              const justRevealed = isRevealed && idx >= prevRevealed && prev !== null;
              const animFrame = justRevealed
                ? Math.max(0, beatFrame - (idx - prevRevealed) * 8)
                : isRevealed
                  ? Math.max(0, frame - idx * 10)
                  : 0;

              const stepSpring = isRevealed
                ? spring({ frame: animFrame, fps, config: { damping: 19, stiffness: 120 } })
                : 0;

              const isFocused = isRevealed && idx === focusStep;
              const toneColor = resolveToneColor(theme, step.tone || "primary");
              const baseOpacity = !isRevealed ? 0 : isFocused ? 1 : 0.62;

              return (
                <div
                  key={step.id || idx}
                  style={{
                    position: "relative",
                    borderRadius: 22,
                    padding: stepCount >= 4 ? "18px 26px" : "24px 30px",
                    background: isFocused ? theme.surfaceElevated : theme.surface,
                    border: `2px solid ${isFocused ? toneColor : theme.border}`,
                    borderLeft: `7px solid ${isFocused ? toneColor : theme.borderStrong}`,
                    boxShadow: isFocused
                      ? `0 22px 54px rgba(0, 0, 0, 0.34), 0 0 0 4px ${toneColor}20`
                      : "0 10px 26px rgba(0, 0, 0, 0.14)",
                    opacity: stepSpring * baseOpacity,
                    transform: `translate3d(${interpolate(stepSpring, [0, 1], [-26, 0])}px, ${interpolate(stepSpring, [0, 1], [14, 0])}px, 0) scale(${isFocused ? 1.018 : 0.99})`,
                    transition: "border-color 220ms ease, background 220ms ease",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 16,
                        fontWeight: 800,
                        letterSpacing: "0.06em",
                        padding: "3px 12px",
                        borderRadius: 999,
                        background: `${toneColor}22`,
                        color: toneColor,
                      }}
                    >
                      {step.label || `推导步骤 0${idx + 1}`}
                    </span>
                    {step.note && (
                      <span
                        style={{
                          fontSize: 17,
                          fontWeight: 600,
                          color: isFocused ? theme.textPrimary : theme.textSecondary,
                        }}
                      >
                        {step.note}
                      </span>
                    )}
                  </div>

                  {/* KaTeX Equation Display */}
                  <div
                    style={{
                      fontSize: stepCount >= 4 ? 31 : 36,
                      color: theme.textPrimary,
                      overflow: "hidden",
                      padding: "4px 6px",
                    }}
                    dangerouslySetInnerHTML={{ __html: renderedSteps[idx] }}
                  />
                </div>
              );
            })}
          </div>

          {/* Right Column: Symbol Legend Callouts + Optional Live Matrix / Attention Heatmap */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 20,
            }}
          >
            {/* Symbol Callouts Box */}
            {props.symbols.length > 0 && (
              <div
                style={{
                  borderRadius: 24,
                  background: theme.surfaceElevated,
                  border: `1.5px solid ${theme.border}`,
                  padding: hasMatrix ? "20px 24px" : "26px 28px",
                  display: "flex",
                  flexDirection: "column",
                  gap: hasMatrix ? 12 : 16,
                }}
              >
                <div style={{ fontSize: 19, fontWeight: 800, color: theme.textMuted }}>
                  关键符号物理与数学含义拆解
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      hasMatrix && props.symbols.length >= 3 ? "repeat(2, minmax(0, 1fr))" : "1fr",
                    gap: 12,
                  }}
                >
                  {props.symbols.map((sym, si) => {
                    const symColor = resolveToneColor(
                      theme,
                      sym.tone || (["primary", "secondary", "success", "warn"][si % 4] as "primary"),
                    );
                    const isSymFocused = focusSymbol === si;
                    const symEnter = spring({
                      frame: Math.max(0, frame - 8 - si * 6),
                      fps,
                      config: { damping: 18, stiffness: 125 },
                    });

                    return (
                      <div
                        key={si}
                        style={{
                          borderRadius: 16,
                          padding: hasMatrix ? "12px 14px" : "16px 18px",
                          background: isSymFocused
                            ? `${symColor}1A`
                            : theme.id === "dark-tech"
                              ? "rgba(15, 23, 42, 0.65)"
                              : "rgba(15, 23, 42, 0.04)",
                          border: `1.5px solid ${isSymFocused ? symColor : theme.border}`,
                          boxShadow: isSymFocused ? `0 0 22px ${symColor}38` : "none",
                          display: "flex",
                          alignItems: "center",
                          gap: 14,
                          opacity: symEnter,
                          transform: `scale(${isSymFocused ? 1.03 : 1})`,
                        }}
                      >
                        <div
                          style={{
                            minWidth: 74,
                            padding: "8px 12px",
                            borderRadius: 12,
                            background: `${symColor}20`,
                            border: `1px solid ${symColor}`,
                            color: theme.textPrimary,
                            fontSize: 22,
                            textAlign: "center",
                            flexShrink: 0,
                          }}
                          dangerouslySetInnerHTML={{ __html: renderedSymbols[si] }}
                        />
                        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                          <span style={{ fontSize: 19, fontWeight: 800, color: theme.textPrimary }}>
                            {sym.name}
                          </span>
                          <span style={{ fontSize: 16, lineHeight: 1.4, color: theme.textSecondary }}>
                            {sym.meaning}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Optional Animated Matrix / Attention Weight Heatmap */}
            {hasMatrix && props.matrix && (
              <div
                style={{
                  flex: 1,
                  borderRadius: 24,
                  background: theme.surfaceElevated,
                  border: `1.5px solid ${matrixActive ? theme.borderStrong : theme.border}`,
                  padding: "20px 26px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 19, fontWeight: 800, color: theme.textPrimary }}>
                    {props.matrix.title}
                  </span>
                  {props.matrix.caption && (
                    <span style={{ fontSize: 16, fontWeight: 600, color: theme.primary }}>
                      {props.matrix.caption}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    padding: "4px 0",
                  }}
                >
                  {/* Column headers */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 92 }} />
                    {props.matrix.colLabels.map((cl, ci) => (
                      <div
                        key={ci}
                        style={{
                          width: 112,
                          textAlign: "center",
                          fontSize: 16,
                          fontWeight: 700,
                          color: theme.textMuted,
                        }}
                      >
                        {cl}
                      </div>
                    ))}
                  </div>

                  {/* Matrix rows */}
                  {props.matrix.values.map((row, ri) => {
                    const isRowFocused = action.focusMatrixRow === ri;
                    return (
                      <div
                        key={ri}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "4px 8px",
                          borderRadius: 14,
                          background: isRowFocused ? "rgba(56, 189, 248, 0.10)" : "transparent",
                          border: isRowFocused
                            ? `1.5px solid ${theme.primary}`
                            : "1.5px solid transparent",
                        }}
                      >
                        <div
                          style={{
                            width: 84,
                            textAlign: "right",
                            paddingRight: 8,
                            fontSize: 17,
                            fontWeight: isRowFocused ? 800 : 700,
                            color: isRowFocused ? theme.primary : theme.textSecondary,
                          }}
                        >
                          {props.matrix?.rowLabels[ri] ?? `R${ri + 1}`}
                        </div>
                        {row.map((val, ci) => {
                          const revealCell = matrixActive
                            ? interpolate(
                                matrixElapsed,
                                [(ri * row.length + ci) * 3, (ri * row.length + ci) * 3 + 22],
                                [0, 1],
                                {
                                  extrapolateLeft: "clamp",
                                  extrapolateRight: "clamp",
                                  easing: Easing.out(Easing.cubic),
                                },
                              )
                            : 0.2;
                          const norm = Math.max(
                            0.08,
                            Math.min(
                              1,
                              (val - matrixRange.min) / (matrixRange.max - matrixRange.min),
                            ),
                          );
                          const alpha = (0.12 + norm * 0.72) * revealCell;
                          return (
                            <div
                              key={ci}
                              style={{
                                width: 112,
                                height: 54,
                                borderRadius: 12,
                                background: `rgba(56, 189, 248, ${alpha.toFixed(3)})`,
                                border: `1px solid rgba(56, 189, 248, ${(0.2 + norm * 0.55).toFixed(2)})`,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: 21,
                                fontWeight: 800,
                                fontFamily: "Consolas, monospace",
                                color:
                                  theme.id === "dark-tech"
                                    ? "#F8FAFC"
                                    : norm > 0.55
                                      ? "#FFFFFF"
                                      : "#0F172A",
                                transform: `scale(${0.92 + 0.08 * revealCell})`,
                              }}
                            >
                              {Number.isInteger(val) ? val : val.toFixed(2)}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </CameraRig>

      {/* Bottom Mathematical Intuition Pill */}
      {action.intuition && (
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
              opacity: insightSpring,
              transform: `translate3d(0, ${interpolate(insightSpring, [0, 1], [14, 0])}px, 0)`,
              padding: "12px 28px",
              borderRadius: 999,
              background:
                theme.id === "dark-tech"
                  ? "rgba(129, 140, 248, 0.16)"
                  : "rgba(79, 70, 229, 0.10)",
              border: `1.5px solid ${theme.secondary}`,
              color: theme.textPrimary,
              fontSize: 21,
              fontWeight: 700,
              backdropFilter: "blur(10px)",
            }}
          >
            ∑ {action.intuition}
          </div>
        </div>
      )}
    </div>
  );
};
