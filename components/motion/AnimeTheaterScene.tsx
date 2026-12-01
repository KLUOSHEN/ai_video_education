"use client";

import React, { useMemo } from "react";
import katex from "katex";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { AnimeCharacter } from "./AnimeCharacters";
import { getActiveBeat, resolveToneColor, type ThemeTokens } from "./primitives";
import type {
  AnimeBackdropId,
  AnimeBoardPayload,
  AnimeMangaFx,
  AnimeTheaterProps,
  ComputedBeatRange,
  WordTiming,
} from "./types";

const INK = "#181828";

function renderBoardLatex(latex?: string): string {
  const cleaned = String(latex || "")
    .trim()
    .replace(/^\$\$|\$\$$/g, "")
    .replace(/^\$|\$$/g, "");
  if (!cleaned) return "";
  try {
    return katex.renderToString(cleaned, {
      displayMode: true,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return cleaned.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
}

/** 分词高亮（优先用微软真实 WordBoundary 时间戳） */
function buildBubbleTokens(text: string, custom?: WordTiming[]): WordTiming[] {
  if (custom && custom.length > 0) return custom;
  const tokens =
    text.match(/[A-Za-z0-9_().+\-/]+|[\u4e00-\u9fa5][，。、；：！？）】》]*|[^\s]/g) || [text];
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
    return { text: tok, startRatio, endRatio: acc / sum };
  });
}

/** 4 套多层视差赛璐璐动漫背景 + 可选 AI 动漫底图（Mode B 插槽） */
const AnimeBackdrop: React.FC<{
  backdrop: AnimeBackdropId;
  imageUrl?: string;
}> = ({ backdrop, imageUrl }) => {
  const frame = useCurrentFrame();
  const cloudDrift = (frame * 0.45) % 2100;
  const slowPan = interpolate(frame, [0, 600], [0, -28], { extrapolateRight: "clamp" });
  const kenBurns = interpolate(frame, [0, 600], [1, 1.07], { extrapolateRight: "clamp" });

  if (imageUrl) {
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        <img
          src={imageUrl}
          alt=""
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${kenBurns.toFixed(4)}) translate3d(${slowPan.toFixed(1)}px, 0, 0)`,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(180deg, rgba(15,23,42,0.22) 0%, rgba(15,23,42,0.12) 55%, rgba(15,23,42,0.52) 100%)",
          }}
        />
      </div>
    );
  }

  if (backdrop === "classroom") {
    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "linear-gradient(180deg, #FFF7ED 0%, #FFEDD5 55%, #FED7AA 100%)",
          overflow: "hidden",
        }}
      >
        <svg viewBox="0 0 1920 1080" style={{ width: "100%", height: "100%", display: "block" }}>
          {/* 窗外日系晴空夕阳天空 */}
          <defs>
            <linearGradient id="skySun" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="55%" stopColor="#93C5FD" />
              <stop offset="100%" stopColor="#FDE68A" />
            </linearGradient>
            <linearGradient id="sunRay" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#FEF08A" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* 左侧大型教室采光窗 */}
          <rect x="60" y="95" width="440" height="540" rx="14" fill="url(#skySun)" stroke={INK} strokeWidth="6" />
          {/* 窗外缓慢漂浮的白云 */}
          <g transform={`translate(${(cloudDrift * 0.25) % 460 - 120}, 0)`} clipPath="inset(0)">
            <ellipse cx="220" cy="240" rx="90" ry="34" fill="#FFFFFF" opacity="0.9" />
            <ellipse cx="275" cy="228" rx="60" ry="28" fill="#FFFFFF" opacity="0.92" />
            <ellipse cx="380" cy="360" rx="75" ry="26" fill="#FFFFFF" opacity="0.78" />
          </g>
          {/* 窗棂分割线 */}
          <line x1="280" y1="95" x2="280" y2="635" stroke={INK} strokeWidth="6" />
          <line x1="60" y1="365" x2="500" y2="365" stroke={INK} strokeWidth="6" />

          {/* 教室斜射暖阳光束（新海诚风 God Rays） */}
          <polygon points="60,95 500,95 1060,980 280,980" fill="url(#sunRay)" />

          {/* 暖木色墙裙与地板 */}
          <rect x="0" y="750" width="1920" height="330" fill="#FDBA74" stroke={INK} strokeWidth="5" />
          <rect x="0" y="742" width="1920" height="22" fill="#EA580C" stroke={INK} strokeWidth="4" />

          {/* 固定种子的暖光漂浮尘埃微粒 */}
          {[
            [240, 290, 6], [420, 420, 5], [680, 240, 7], [920, 310, 5],
            [1180, 260, 6], [1480, 350, 5], [1660, 220, 7], [560, 540, 6],
          ].map(([px, py, r], i) => (
            <circle
              key={i}
              cx={px + Math.sin(frame * 0.03 + i * 2) * 18}
              cy={py + Math.cos(frame * 0.025 + i) * 14}
              r={r}
              fill="#FEF08A"
              opacity={0.55 + Math.sin(frame * 0.06 + i) * 0.3}
            />
          ))}
        </svg>
      </div>
    );
  }

  if (backdrop === "meadow-sky") {
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        <svg viewBox="0 0 1920 1080" style={{ width: "100%", height: "100%", display: "block" }}>
          <defs>
            <linearGradient id="shinkaiSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1D4ED8" />
              <stop offset="48%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#E0F2FE" />
            </linearGradient>
          </defs>
          <rect width="1920" height="1080" fill="url(#shinkaiSky)" />
          {/* 蓬松视差积雨云 */}
          <g transform={`translate(${(cloudDrift * 0.2) % 2200 - 300}, 0)`}>
            <ellipse cx="420" cy="310" rx="190" ry="74" fill="#FFFFFF" opacity="0.94" />
            <ellipse cx="520" cy="275" rx="140" ry="82" fill="#FFFFFF" opacity="0.96" />
            <ellipse cx="1360" cy="260" rx="220" ry="76" fill="#FFFFFF" opacity="0.92" />
            <ellipse cx="1480" cy="220" rx="150" ry="80" fill="#FFFFFF" opacity="0.95" />
          </g>
          {/* 远山与明快绿丘 */}
          <path d="M 0 740 Q 480 570 980 700 Q 1480 810 1920 650 L 1920 1080 L 0 1080 Z" fill="#60A5FA" opacity="0.45" />
          <path d="M 0 790 Q 560 680 1120 790 Q 1580 860 1920 750 L 1920 1080 L 0 1080 Z" fill="#34D399" stroke={INK} strokeWidth="5" />
          <path d="M 0 870 Q 720 800 1320 890 Q 1680 930 1920 850 L 1920 1080 L 0 1080 Z" fill="#10B981" stroke={INK} strokeWidth="5" />
        </svg>
      </div>
    );
  }

  if (backdrop === "star-observatory") {
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        <svg viewBox="0 0 1920 1080" style={{ width: "100%", height: "100%", display: "block" }}>
          <defs>
            <linearGradient id="starSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0F172A" />
              <stop offset="55%" stopColor="#1E1B4B" />
              <stop offset="100%" stopColor="#312E81" />
            </linearGradient>
          </defs>
          <rect width="1920" height="1080" fill="url(#starSky)" />
          {/* 缓慢旋转的星空星轨 */}
          <g transform={`translate(960, 480) rotate(${(frame * 0.08).toFixed(2)})`} opacity="0.28">
            <circle r="380" fill="none" stroke="#A5B4FC" strokeWidth="2" strokeDasharray="16 20" />
            <circle r="540" fill="none" stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="8 18" />
            <circle r="700" fill="none" stroke="#FDE047" strokeWidth="1.5" strokeDasharray="4 24" />
          </g>
          {/* 闪烁星星 */}
          {[
            [180, 170], [340, 290], [520, 140], [790, 210], [1160, 160],
            [1420, 260], [1680, 180], [1760, 340], [260, 440], [1560, 430],
          ].map(([sx, sy], i) => (
            <circle
              key={i}
              cx={sx}
              cy={sy}
              r={3 + (i % 3)}
              fill={i % 2 === 0 ? "#FEF08A" : "#BAE6FD"}
              opacity={0.45 + Math.sin(frame * 0.1 + i * 1.7) * 0.45}
            />
          ))}
          {/* 天文台拱窗剪影与露台地板 */}
          <rect x="0" y="790" width="1920" height="290" fill="#1E1B4B" stroke={INK} strokeWidth="5" />
          <line x1="0" y1="790" x2="1920" y2="790" stroke="#818CF8" strokeWidth="4" />
        </svg>
      </div>
    );
  }

  // Default: cyber-lab (赛博霓虹动漫实验室)
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <svg viewBox="0 0 1920 1080" style={{ width: "100%", height: "100%", display: "block" }}>
        <defs>
          <linearGradient id="cyberBg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0B1026" />
            <stop offset="60%" stopColor="#172554" />
            <stop offset="100%" stopColor="#1E1B4B" />
          </linearGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#cyberBg)" />
        {/* 视差远景霓虹赛博城剪影 */}
        <g transform={`translate(${slowPan.toFixed(1)}, 0)`} opacity="0.55">
          {[
            [40, 420, 130, 380], [190, 350, 110, 450], [330, 460, 150, 340],
            [1440, 380, 140, 420], [1600, 320, 130, 480], [1760, 440, 160, 360],
          ].map(([bx, by, bw, bh], idx) => (
            <g key={idx}>
              <rect x={bx} y={by} width={bw} height={bh} fill="#0F172A" stroke="#38BDF8" strokeWidth="2.5" />
              <rect x={bx + 20} y={by + 28} width={bw - 40} height={10} fill="#38BDF8" opacity="0.5" />
              <rect x={bx + 20} y={by + 58} width={bw - 55} height={10} fill="#A78BFA" opacity="0.5" />
            </g>
          ))}
        </g>
        {/* 赛博透视网格地板 */}
        <rect x="0" y="775" width="1920" height="305" fill="#0F172A" stroke="#38BDF8" strokeWidth="4" />
        {Array.from({ length: 14 }, (_, i) => (
          <line
            key={i}
            x1={i * 150}
            y1={775}
            x2={960 + (i * 150 - 960) * 1.8}
            y2={1080}
            stroke="#38BDF8"
            strokeWidth="1.5"
            opacity="0.28"
          />
        ))}
      </svg>
    </div>
  );
};

/** 漫符全屏演出层（震惊集中线 / 闪耀星芒 / 尴尬冷汗线） */
const MangaScreenFx: React.FC<{ fx: AnimeMangaFx; beatFrame: number }> = ({ fx, beatFrame }) => {
  if (!fx || fx === "none") return null;

  if (fx === "speedlines") {
    const jitter = (beatFrame % 4) * 2.5;
    return (
      <svg
        viewBox="0 0 1920 1080"
        style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 28 }}
      >
        <g transform={`translate(960, 480) rotate(${jitter})`} opacity="0.34">
          {Array.from({ length: 36 }, (_, i) => (
            <polygon
              key={i}
              points="0,-520 9,-1180 -9,-1180"
              fill={i % 2 === 0 ? "#FFFFFF" : "#F43F5E"}
              transform={`rotate(${i * 10})`}
            />
          ))}
        </g>
      </svg>
    );
  }

  if (fx === "sparkle") {
    const pts = [
      [210, 210], [430, 155], [760, 145], [1190, 155], [1480, 195],
      [1720, 240], [320, 560], [1610, 540], [640, 620], [1290, 610],
    ];
    return (
      <svg
        viewBox="0 0 1920 1080"
        style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 28 }}
      >
        {pts.map(([x, y], i) => {
          const s = 0.65 + Math.sin(beatFrame * 0.25 + i * 1.4) * 0.35;
          const dy = Math.sin(beatFrame * 0.1 + i) * 14;
          return (
            <g key={i} transform={`translate(${x}, ${y + dy}) scale(${s.toFixed(2)})`}>
              <path
                d="M 0 -20 L 5 -5 L 20 0 L 5 5 L 0 20 L -5 5 L -20 0 L -5 -5 Z"
                fill={i % 2 === 0 ? "#FDE047" : "#F472B6"}
                stroke={INK}
                strokeWidth="2"
              />
            </g>
          );
        })}
      </svg>
    );
  }

  if (fx === "sweat") {
    return (
      <svg
        viewBox="0 0 1920 1080"
        style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 28 }}
      >
        {Array.from({ length: 14 }, (_, i) => (
          <line
            key={i}
            x1={100 + i * 130}
            y1={0}
            x2={100 + i * 130}
            y2={190 + (i % 3) * 45 + Math.sin(beatFrame * 0.2 + i) * 12}
            stroke="#3B82F6"
            strokeWidth="5"
            strokeLinecap="round"
            opacity="0.32"
          />
        ))}
      </svg>
    );
  }

  return null;
};

/** 舞台中央的漫画质感黑板 / 知识道具投影屏（轻文字、强图形） */
const AnimeStageBoard: React.FC<{
  board: AnimeBoardPayload;
  beatFrame: number;
  theme: ThemeTokens;
  isLightBackdrop: boolean;
}> = ({ board, beatFrame, theme, isLightBackdrop }) => {
  const { fps } = useVideoConfig();
  const enter = spring({ frame: beatFrame, fps, config: { damping: 16, stiffness: 130 } });
  const formulaHtml = useMemo(
    () => (board.kind === "formula" ? renderBoardLatex(board.latex) : ""),
    [board.kind, board.latex],
  );

  if (!board || board.kind === "none") return null;

  const toneColor = resolveToneColor(theme, board.tone || "primary");
  const isChalk = board.kind === "formula" || board.kind === "diagram";

  return (
    <div
      style={{
        width: 960,
        minHeight: 370,
        maxHeight: 470,
        borderRadius: 28,
        background: isChalk
          ? "linear-gradient(160deg, #132A2E 0%, #0F2027 100%)"
          : isLightBackdrop
            ? "#FFFFFF"
            : "#0F172A",
        border: `5px solid ${INK}`,
        boxShadow: `0 14px 0 ${INK}, 0 28px 60px rgba(0, 0, 0, 0.35)`,
        padding: "26px 34px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 18,
        opacity: enter,
        transform: `translate3d(0, ${interpolate(enter, [0, 1], [24, 0])}px, 0) scale(${interpolate(enter, [0, 1], [0.94, 1])})`,
      }}
    >
      {/* 黑板顶部彩带标题 */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <span
          style={{
            padding: "5px 16px",
            borderRadius: 999,
            background: toneColor,
            border: `2.5px solid ${INK}`,
            color: "#0F172A",
            fontSize: 17,
            fontWeight: 900,
          }}
        >
          {board.title || "小剧场黑板"}
        </span>
        <div style={{ display: "flex", gap: 8 }}>
          <span style={{ width: 13, height: 13, borderRadius: "50%", background: "#FB7185", border: `2px solid ${INK}` }} />
          <span style={{ width: 13, height: 13, borderRadius: "50%", background: "#FBBF24", border: `2px solid ${INK}` }} />
          <span style={{ width: 13, height: 13, borderRadius: "50%", background: "#34D399", border: `2px solid ${INK}` }} />
        </div>
      </div>

      {/* 内容区：4 种生动形态 */}
      {board.kind === "prop" && (
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: 14,
          }}
        >
          {board.badge && (
            <div style={{ fontSize: 68, lineHeight: 1.1 }}>{board.badge}</div>
          )}
          <div
            style={{
              fontSize: 44,
              fontWeight: 900,
              color: isLightBackdrop ? INK : "#F8FAFC",
              lineHeight: 1.25,
            }}
          >
            {board.headline}
          </div>
          {board.subline && (
            <div
              style={{
                fontSize: 24,
                fontWeight: 600,
                color: isLightBackdrop ? "#475569" : "#CBD5E1",
                maxWidth: 780,
              }}
            >
              {board.subline}
            </div>
          )}
        </div>
      )}

      {board.kind === "formula" && (
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 16,
          }}
        >
          <div
            style={{
              fontSize: 42,
              color: "#FEF08A",
              textShadow: "0 0 22px rgba(254, 240, 138, 0.25)",
            }}
            dangerouslySetInnerHTML={{ __html: formulaHtml }}
          />
          {board.subline && (
            <div
              style={{
                fontSize: 22,
                fontWeight: 700,
                color: "#E2E8F0",
                padding: "8px 20px",
                borderRadius: 14,
                background: "rgba(255, 255, 255, 0.08)",
              }}
            >
              ✦ {board.subline}
            </div>
          )}
        </div>
      )}

      {board.kind === "diagram" && Array.isArray(board.nodes) && (
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 14,
          }}
        >
          {board.nodes.slice(0, 4).map((nd, ni) => {
            const col = resolveToneColor(theme, nd.tone || (["primary", "warn", "success", "secondary"][ni % 4] as "primary"));
            const nodePop = spring({
              frame: Math.max(0, beatFrame - ni * 6),
              fps,
              config: { damping: 14, stiffness: 150 },
            });
            return (
              <React.Fragment key={ni}>
                <div
                  style={{
                    flex: 1,
                    borderRadius: 20,
                    background: "rgba(255, 255, 255, 0.09)",
                    border: `3.5px solid ${col}`,
                    padding: "18px 14px",
                    textAlign: "center",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    opacity: nodePop,
                    transform: `scale(${interpolate(nodePop, [0, 1], [0.85, 1])})`,
                  }}
                >
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#FFFFFF" }}>{nd.label}</div>
                  {nd.sub && (
                    <div style={{ fontSize: 17, fontWeight: 600, color: "#CBD5E1", lineHeight: 1.35 }}>
                      {nd.sub}
                    </div>
                  )}
                </div>
                {ni < Math.min(4, board.nodes!.length) - 1 && (
                  <div style={{ fontSize: 32, fontWeight: 900, color: "#FDE047", flexShrink: 0 }}>
                    ➔
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}

      {board.kind === "code" && (
        <pre
          style={{
            margin: 0,
            flex: 1,
            borderRadius: 16,
            background: "#070B14",
            border: `2.5px solid ${INK}`,
            padding: "18px 22px",
            color: "#E2E8F0",
            fontFamily: "Consolas, 'JetBrains Mono', monospace",
            fontSize: 23,
            lineHeight: 1.55,
            overflow: "hidden",
            whiteSpace: "pre-wrap",
          }}
        >
          {board.code}
        </pre>
      )}
    </div>
  );
};

export const AnimeTheaterScene: React.FC<{
  title: string;
  props: AnimeTheaterProps;
  beats: ComputedBeatRange[];
  theme: ThemeTokens;
}> = ({ title, props, beats, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { current, beatFrame, beatProgress } = getActiveBeat(frame, beats);
  const action = current.beat.action || {};

  const speaker = action.speaker || current.beat.speaker || (current.beatIndex % 2 === 0 ? "kohai" : "senpai");
  const senpaiEmotion = action.senpaiEmotion || (speaker === "senpai" ? "happy" : "thinking");
  const kohaiEmotion = action.kohaiEmotion || (speaker === "kohai" ? "confused" : "happy");
  const mangaFx: AnimeMangaFx = action.mangaFx || (
    (speaker === "kohai" && kohaiEmotion === "shocked") || (speaker === "senpai" && senpaiEmotion === "shocked")
      ? "speedlines"
      : (speaker === "kohai" && kohaiEmotion === "eureka") || (speaker === "senpai" && senpaiEmotion === "eureka")
        ? "sparkle"
        : "none"
  );

  // 继承最近一个非空黑板状态（若本拍显式传 board.kind === "none" 则清屏）
  let activeBoard: AnimeBoardPayload | null = props.defaultBoard || null;
  for (let i = 0; i <= current.beatIndex; i++) {
    const b = beats[i]?.beat.action?.board;
    if (b !== undefined) activeBoard = b;
  }

  const isLightBackdrop = !props.imageUrl && (props.backdrop === "classroom" || props.backdrop === "meadow-sky");
  const senpaiName = props.senpaiName || "小映学姐";
  const kohaiName = props.kohaiName || "小栈学弟";

  const bubbleSpring = spring({ frame: beatFrame, fps, config: { damping: 16, stiffness: 165 } });
  const tokens = buildBubbleTokens(current.beat.narration, current.beat.wordTimings);
  const speakProgress = Math.max(0, Math.min(1, beatProgress / 0.92));

  // 镜头轻微跟随说话人微推，制造番剧切镜呼吸感
  const camShiftX = speaker === "kohai" ? 18 : -18;
  const camSpring = spring({ frame: beatFrame, fps, config: { damping: 24, stiffness: 90 } });
  const panX = interpolate(camSpring, [0, 1], [0, camShiftX]);

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: "var(--font-tight)", overflow: "hidden" }}>
      {/* 1. 多层视差赛璐璐动漫背景 */}
      <AnimeBackdrop backdrop={props.backdrop || "classroom"} imageUrl={props.imageUrl} />

      {/* 2. 全屏漫符特效层（集中线 / 星芒 / 冷汗） */}
      <MangaScreenFx fx={mangaFx} beatFrame={beatFrame} />

      {/* 3. 顶部番剧小剧场标题牌 */}
      <div
        style={{
          position: "absolute",
          top: 94,
          left: 60,
          right: 60,
          zIndex: 25,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 14,
            padding: "10px 26px",
            borderRadius: 18,
            background: "#FFFFFF",
            border: `4px solid ${INK}`,
            boxShadow: `0 6px 0 ${INK}`,
          }}
        >
          <span
            style={{
              padding: "3px 12px",
              borderRadius: 999,
              background: "#F43F5E",
              color: "#FFFFFF",
              fontSize: 16,
              fontWeight: 900,
              letterSpacing: "0.06em",
            }}
          >
            {props.episodeTag || "动漫小剧场"}
          </span>
          <span style={{ fontSize: 30, fontWeight: 900, color: INK }}>{title}</span>
        </div>
      </div>

      {/* 4. 舞台演出主体：左侧小栈学弟 + 中央漫画黑板 + 右侧小映学姐 */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          padding: "178px 46px 218px",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 20,
          transform: `translate3d(${panX.toFixed(1)}px, 0, 0)`,
          zIndex: 20,
        }}
      >
        {/* 左：小栈学弟 */}
        <AnimeCharacter
          role="kohai"
          name={kohaiName}
          emotion={kohaiEmotion}
          isSpeaking={speaker === "kohai"}
          beatFrame={beatFrame}
          beatProgress={beatProgress}
          wordTimings={current.beat.wordTimings}
        />

        {/* 中：漫画互动黑板 / 知识道具 */}
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            alignSelf: "center",
          }}
        >
          {activeBoard && activeBoard.kind !== "none" && (
            <AnimeStageBoard
              board={activeBoard}
              beatFrame={beatFrame}
              theme={theme}
              isLightBackdrop={isLightBackdrop}
            />
          )}
        </div>

        {/* 右：小映学姐 */}
        <AnimeCharacter
          role="senpai"
          name={senpaiName}
          emotion={senpaiEmotion}
          isSpeaking={speaker === "senpai"}
          beatFrame={beatFrame}
          beatProgress={beatProgress}
          wordTimings={current.beat.wordTimings}
        />
      </div>

      {/* 5. 底部漫画对话框（带指向说话人的尖角尾标 + 实时词级高亮） */}
      <div
        style={{
          position: "absolute",
          left: 84,
          right: 84,
          bottom: 28,
          zIndex: 45,
          display: "flex",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            position: "relative",
            width: "100%",
            maxWidth: 1620,
            borderRadius: 24,
            background: "#FFFDF9",
            border: `4.5px solid ${INK}`,
            boxShadow: `0 10px 0 ${INK}, 0 22px 48px rgba(0, 0, 0, 0.38)`,
            padding: "22px 38px 24px",
            transform: `translate3d(0, ${interpolate(bubbleSpring, [0, 1], [18, 0])}px, 0) scale(${interpolate(bubbleSpring, [0, 1], [0.97, 1])})`,
            opacity: interpolate(beatFrame, [0, 6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          }}
        >
          {/* 指向当前说话人的漫画气泡尖角 */}
          <svg
            width="44"
            height="28"
            viewBox="0 0 44 28"
            style={{
              position: "absolute",
              top: -26,
              left: speaker === "kohai" ? 130 : undefined,
              right: speaker === "senpai" ? 130 : undefined,
            }}
          >
            <path
              d={speaker === "kohai" ? "M 4 28 L 14 2 L 40 28 Z" : "M 4 28 L 30 2 L 40 28 Z"}
              fill="#FFFDF9"
              stroke={INK}
              strokeWidth="4.5"
              strokeLinejoin="round"
            />
            <rect x="4" y="23" width="36" height="7" fill="#FFFDF9" />
          </svg>

          {/* 说话人角色标签 */}
          <div
            style={{
              position: "absolute",
              top: -22,
              left: speaker === "kohai" ? 190 : undefined,
              right: speaker === "senpai" ? 190 : undefined,
              padding: "4px 18px",
              borderRadius: 999,
              background: speaker === "senpai" ? "#4F46E5" : "#0284C7",
              border: `3.5px solid ${INK}`,
              color: "#FFFFFF",
              fontSize: 18,
              fontWeight: 900,
              letterSpacing: "0.05em",
            }}
          >
            {speaker === "senpai" ? `🎀 ${senpaiName}` : `⚡ ${kohaiName}`}
          </div>

          {/* 词级高亮对话正文 */}
          <div
            style={{
              fontSize: 33,
              lineHeight: 1.48,
              fontWeight: 800,
              letterSpacing: "0.015em",
              textAlign: "left",
            }}
          >
            {tokens.map((tok, i) => {
              const isSpoken = speakProgress >= tok.startRatio;
              const isCurrent =
                speakProgress >= tok.startRatio && speakProgress <= tok.endRatio + 0.04;
              return (
                <span
                  key={i}
                  style={{
                    color: isCurrent
                      ? speaker === "senpai"
                        ? "#4F46E5"
                        : "#0284C7"
                      : isSpoken
                        ? INK
                        : "#94A3B8",
                    background: isCurrent
                      ? speaker === "senpai"
                        ? "rgba(79, 70, 229, 0.14)"
                        : "rgba(2, 132, 199, 0.14)"
                      : "transparent",
                    borderRadius: 6,
                    padding: isCurrent ? "0 3px" : 0,
                    marginRight: /^[A-Za-z0-9]/.test(tok.text) ? 4 : 0,
                  }}
                >
                  {tok.text}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
