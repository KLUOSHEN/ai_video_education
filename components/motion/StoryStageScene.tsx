"use client";

import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { CompanionHost, type CompanionMood } from "./CompanionHost";
import { deriveWordTimings } from "./primitives";
import { StorySprite, type StorySpriteAction } from "./StorySprites";
import type { ComputedBeatRange, K12Subject, StoryBeatVisual, StoryStageProps, StoryWorldId, VibeStyleId } from "./types";
import { resolveVibeStyle, VibeBackdrop, type VibeStyleSpec } from "./vibeStyles";

/**
 * 爆款故事片舞台引擎（《商鞅立木》同款视觉语法）：
 * - 7 大电影感矢量剪影世界（古城门与人群 / 红柱殿堂 / 大漠旌旗 / 月夜客栈 / 暗夜孤烛 / 现代都市 / 星轨宇宙）
 * - 每拍（2-3秒）切换强叙事前景模块（滚动赏金+斜盖红章 / 现代UI灰度测试卡 / 二选一抉择弹窗 / 竖排宣纸典籍 / 左侧堆叠法条 / 巨字变形 / 信任曲棍球曲线 / 三步+跃迁弧）
 * - 底部白字黑底极简字幕 + 紧贴字幕下方的逐句文献出处小脚标
 */

const SANS = '"Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui,sans-serif';
const SERIF = '"Noto Serif SC","Source Han Serif SC","Songti SC","STSong",serif';
const MONO = '"JetBrains Mono","Cascadia Code",Consolas,monospace';

const GOLD = "#F3BA4B";
const GOLD_LIGHT = "#FBE09B";
const RED = "#D94A2B";
const BLUE_BTN = "#3C658C";
const PARCHMENT = "#EDE0C2";
const INK = "#F7F3EA";
const MUTED = "#B7A995";

const EASE_OUT = Easing.out(Easing.cubic);

function prog(frame: number, start = 0, dur = 16): number {
  return interpolate(frame, [start, start + dur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT,
  });
}

function parseRollingNumber(raw: string): { prefix: string; num: number; suffix: string } | null {
  const m = String(raw || "").trim().match(/^([^\d]*)(\d+(?:\.\d+)?)(.*)$/);
  if (!m) return null;
  const num = Number(m[2]);
  if (!Number.isFinite(num)) return null;
  return { prefix: m[1] || "", num, suffix: m[3] || "" };
}

function isSvgUrl(url?: string): boolean {
  return Boolean(url && /\.svg(?:$|\?)/i.test(url));
}

// ═════════════════════════════ 7 Silhouette Worlds ═════════════════════════════

const SilhouetteWorld: React.FC<{
  world: StoryWorldId;
  frame: number;
  blur: boolean;
  dim: number;
  imageUrl?: string;
  propLabel?: string;
}> = ({ world, frame, blur, dim, imageUrl, propLabel }) => {
  const drift = Math.sin(frame / 90) * 14;
  const pulse = 0.5 + 0.5 * Math.sin(frame / 18);

  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        filter: blur ? "blur(7px) brightness(0.68)" : `brightness(${1 - dim * 0.35})`,
        transform: `scale(${blur ? 1.04 : 1 + (frame / 1400) * 0.04})`,
        transition: "filter 220ms ease",
      }}
    >
      {/* 1. 古城门与围观人群（经典《商鞅立木》主舞台） */}
      {world === "gate-crowd" && (
        <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ display: "block" }}>
          <defs>
            <linearGradient id="sgSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1B130D" />
              <stop offset="52%" stopColor="#4F3824" />
              <stop offset="100%" stopColor="#85613E" />
            </linearGradient>
            <radialGradient id="sgSun" cx="50%" cy="62%" r="42%">
              <stop offset="0%" stopColor="#F5BD6B" stopOpacity={0.62} />
              <stop offset="55%" stopColor="#8E5F34" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#1B130D" stopOpacity={0} />
            </radialGradient>
            <linearGradient id="sgArch" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F9CC7E" />
              <stop offset="100%" stopColor="#A66D36" />
            </linearGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#sgSky)" />
          <rect width={1920} height={1080} fill="url(#sgSun)" />
          {/* 远景民居剪影 */}
          <path d="M0,740 L180,740 L210,700 L340,700 L370,740 L1550,740 L1590,695 L1720,695 L1760,740 L1920,740 L1920,1080 L0,1080 Z" fill="#2A1D13" />
          {/* 主城墙与三座城楼 */}
          <rect x={280} y={450} width={1360} height={420} fill="#382618" />
          {/* 城垛锯齿 */}
          {Array.from({ length: 24 }, (_, i) => (
            <rect key={i} x={300 + i * 56} y={428} width={30} height={24} fill="#382618" />
          ))}
          {/* 左望楼 */}
          <path d="M350,350 L540,350 L565,382 L325,382 Z" fill="#2A1C12" />
          <rect x={372} y={382} width={146} height={70} fill="#322115" />
          <path d="M380,315 L510,315 L535,348 L355,348 Z" fill="#261910" />
          {/* 中央主城楼 */}
          <path d="M740,210 L1180,210 L1235,265 L685,265 Z" fill="#25180F" />
          <rect x={765} y={265} width={390} height={90} fill="#2E1F13" />
          <path d="M690,340 L1230,340 L1285,392 L635,392 Z" fill="#23170E" />
          <rect x={720} y={392} width={480} height={62} fill="#312115" />
          {/* 右望楼 */}
          <path d="M1380,350 L1570,350 L1595,382 L1355,382 Z" fill="#2A1C12" />
          <rect x={1402} y={382} width={146} height={70} fill="#322115" />
          <path d="M1410,315 L1540,315 L1565,348 L1385,348 Z" fill="#261910" />
          {/* 发光城门洞 */}
          <path d="M876,870 L876,612 A84,84 0 0 1 1044,612 L1044,870 Z" fill="url(#sgArch)" opacity={0.9 + pulse * 0.08} />
          {/* 可选立木道具（如三丈木杆） */}
          {propLabel && (
            <g>
              <rect x={1112} y={500} width={14} height={360} fill="#5C3B22" stroke="#F3BA4B" strokeOpacity={0.45} strokeWidth={1.5} />
              <line x1={1156} y1={500} x2={1156} y2={860} stroke={GOLD} strokeWidth={2} strokeDasharray="6 6" />
              <text x={1174} y={685} fontFamily={SANS} fontSize={28} fontWeight={700} fill={GOLD}>{propLabel}</text>
            </g>
          )}
          {/* 前景集市棚子与围观人群剪影 */}
          <rect x={0} y={850} width={1920} height={230} fill="#140D08" />
          <g transform={`translate(${drift * 0.35} 0)`} fill="#160E09">
            {[110, 210, 320, 445, 560, 680, 775, 1150, 1265, 1380, 1495, 1615, 1735, 1825].map((x, i) => {
              const h = 95 + (i % 4) * 18;
              const sway = Math.sin(frame / 28 + i) * 2.5;
              return (
                <g key={x} transform={`translate(${x + sway} ${856 - h})`}>
                  <circle cx={0} cy={14} r={14} />
                  <path d={`M-20,${h} L-14,30 Q0,24 14,30 L22,${h} Z`} />
                </g>
              );
            })}
            {/* 左右集市木棚 */}
            <path d="M10,770 L280,750 L290,775 L0,795 Z" />
            <rect x={42} y={780} width={10} height={95} />
            <rect x={235} y={765} width={10} height={110} />
            <path d="M1620,750 L1905,770 L1895,795 L1610,775 Z" />
            <rect x={1665} y={765} width={10} height={110} />
            <rect x={1855} y={780} width={10} height={95} />
          </g>
        </svg>
      )}

      {/* 2. 红柱格子窗殿堂（立法/议政/思想殿堂） */}
      {world === "hall-pillars" && (
        <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ display: "block" }}>
          <defs>
            <linearGradient id="hpBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1B120D" />
              <stop offset="100%" stopColor="#2E1E14" />
            </linearGradient>
            <linearGradient id="hpWin" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F9C972" />
              <stop offset="100%" stopColor="#C98A42" />
            </linearGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#hpBg)" />
          {/* 中央暖光格子窗 */}
          <rect x={540} y={70} width={840} height={470} fill="url(#hpWin)" opacity={0.92} />
          {Array.from({ length: 8 }, (_, i) => (
            <line key={`v${i}`} x1={540 + i * 120} y1={70} x2={540 + i * 120} y2={540} stroke="#28180E" strokeWidth={8} />
          ))}
          {Array.from({ length: 5 }, (_, i) => (
            <line key={`h${i}`} x1={540} y1={70 + i * 118} x2={1380} y2={70 + i * 118} stroke="#28180E" strokeWidth={8} />
          ))}
          {/* 地面光毯透视 */}
          <polygon points="540,540 1380,540 1560,770 360,770" fill="#B5844C" opacity={0.34} />
          {/* 四根朱红宫殿大柱 */}
          {[220, 415, 1455, 1650].map((x) => (
            <rect key={x} x={x} y={0} width={52} height={1080} fill="#6F2316" />
          ))}
          {/* 长案与两位对坐人物剪影 */}
          <rect x={680} y={785} width={560} height={24} fill="#1A110B" />
          {Array.from({ length: 12 }, (_, i) => (
            <rect key={i} x={735 + i * 38} y={756} width={22} height={28} fill="#E6C994" opacity={0.85} />
          ))}
          <g fill="#120C08">
            <circle cx={610} cy={740} r={34} />
            <path d="M530,960 Q540,795 610,790 Q680,795 690,960 Z" />
            <circle cx={1310} cy={740} r={34} />
            <path d="M1230,960 Q1240,795 1310,790 Q1380,795 1390,960 Z" />
          </g>
        </svg>
      )}

      {/* 3. 大漠落日与旌旗大军 */}
      {world === "desert-army" && (
        <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ display: "block" }}>
          <defs>
            <linearGradient id="daSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#463529" />
              <stop offset="58%" stopColor="#9A734E" />
              <stop offset="100%" stopColor="#D6A56E" />
            </linearGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#daSky)" />
          <circle cx={960} cy={610} r={88} fill="#FBE5B0" opacity={0.92} />
          <path d="M0,710 Q420,620 880,695 T1920,665 L1920,1080 L0,1080 Z" fill="#8C623D" />
          <path d="M0,790 Q580,720 1200,795 T1920,760 L1920,1080 L0,1080 Z" fill="#5D3E24" />
          {/* 远近大军剪影与迎风旗帜 */}
          <g fill="#26180E">
            {Array.from({ length: 34 }, (_, i) => {
              const x = 40 + i * 56;
              const y = 760 + (i % 3) * 42;
              return (
                <g key={i} transform={`translate(${x} ${y})`}>
                  <circle cx={0} cy={0} r={10} />
                  <path d="M-14,52 L-8,12 L8,12 L14,52 Z" />
                  {i % 4 === 1 && (
                    <g>
                      <line x1={12} y1={45} x2={12} y2={-78} stroke="#26180E" strokeWidth={4} />
                      <polygon points={`12,-78 ${74 + Math.sin(frame / 10 + i) * 8},-60 12,-42`} />
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      )}

      {/* 4. 月夜客栈（转折/逃亡/命运叩门） */}
      {world === "night-inn" && (
        <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ display: "block" }}>
          <defs>
            <linearGradient id="niSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#090F1E" />
              <stop offset="65%" stopColor="#1B2A48" />
              <stop offset="100%" stopColor="#28395A" />
            </linearGradient>
            <radialGradient id="niLamp" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFBC5E" stopOpacity={0.55} />
              <stop offset="100%" stopColor="#FFBC5E" stopOpacity={0} />
            </radialGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#niSky)" />
          <circle cx={380} cy={225} r={54} fill="#E4EAF5" opacity={0.9} />
          <rect x={0} y={580} width={1920} height={240} fill="#141E33" />
          {/* 客栈剪影 */}
          <polygon points="580,520 960,400 1340,520" fill="#1A263D" />
          <rect x={630} y={520} width={660} height={360} fill="#1F2C45" />
          {/* 暖光门洞与灯笼 */}
          <rect x={870} y={635} width={125} height={245} fill="#E99E44" opacity={0.9} />
          <circle cx={1060} cy={695} r={145} fill="url(#niLamp)" />
          <rect x={1044} y={672} width={32} height={46} rx={8} fill="#FFB957" />
          <rect x={0} y={880} width={1920} height={200} fill="#0A0F1A" />
          {/* 孤身行者剪影 */}
          <g transform={`translate(${745 + drift * 0.4} 670)`} fill="#0C111E">
            <circle cx={0} cy={28} r={30} />
            <path d="M-54,230 L-36,68 Q0,55 36,68 L54,230 Z" />
          </g>
        </svg>
      )}

      {/* 5. 暗夜孤烛（哲思点评与深沉尾声） */}
      {world === "candle-dark" && (
        <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ display: "block" }}>
          <defs>
            <radialGradient id="cdGlow" cx="38%" cy="55%" r="36%">
              <stop offset="0%" stopColor="#FFB85C" stopOpacity={0.28 + pulse * 0.06} />
              <stop offset="50%" stopColor="#6E441A" stopOpacity={0.1} />
              <stop offset="100%" stopColor="#090807" stopOpacity={0} />
            </radialGradient>
          </defs>
          <rect width={1920} height={1080} fill="#090807" />
          <rect width={1920} height={1080} fill="url(#cdGlow)" />
          {/* 暖光蜡烛 */}
          <g transform="translate(720 560)">
            <rect x={-16} y={32} width={32} height={165} rx={4} fill="#E8D8B5" />
            <line x1={0} y1={32} x2={0} y2={16} stroke="#332820" strokeWidth={3} />
            <path
              d={`M0,-44 Q${18 + Math.sin(frame / 6) * 2.5},0 0,20 Q${-18 + Math.sin(frame / 6) * 2.5},0 0,-44 Z`}
              fill="#FFAD3B"
            />
            <path d="M0,-24 Q8,0 0,14 Q-8,0 0,-24 Z" fill="#FFF4C9" />
          </g>
        </svg>
      )}

      {/* 6. 现代都市天际线（经济/社会/AI/互联网） */}
      {world === "city-skyline" && (
        <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ display: "block" }}>
          <defs>
            <linearGradient id="csSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0B1020" />
              <stop offset="65%" stopColor="#1B2845" />
              <stop offset="100%" stopColor="#2C3E63" />
            </linearGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#csSky)" />
          <g fill="#0F172A">
            {[
              [40, 420, 140], [200, 310, 110], [340, 480, 160], [530, 260, 130], [700, 390, 150],
              [910, 210, 140], [1080, 360, 165], [1280, 290, 120], [1440, 430, 175], [1660, 330, 190],
            ].map(([x, y, w], i) => (
              <g key={i}>
                <rect x={x} y={y} width={w} height={1080 - y} />
                {Array.from({ length: 6 }, (_, r) => (
                  <rect
                    key={r}
                    x={x + 18 + (r % 2) * (w * 0.42)}
                    y={y + 34 + Math.floor(r / 2) * 58}
                    width={w * 0.24}
                    height={14}
                    fill={r % 3 === 0 ? GOLD : "#38BDF8"}
                    opacity={0.25 + ((i + r) % 3) * 0.14}
                  />
                ))}
              </g>
            ))}
          </g>
          {/* 流光高架桥 */}
          <path d="M0,840 Q960,760 1920,840" fill="none" stroke={GOLD} strokeWidth={3} strokeOpacity={0.55} />
          <rect x={0} y={850} width={1920} height={230} fill="#080D18" />
        </svg>
      )}

      {/* 7. 星轨几何宇宙（科学/数学/算法/哲学） */}
      {world === "cosmos-grid" && (
        <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ display: "block" }}>
          <defs>
            <radialGradient id="cgGlow" cx="50%" cy="46%" r="56%">
              <stop offset="0%" stopColor="#26243E" />
              <stop offset="65%" stopColor="#12111D" />
              <stop offset="100%" stopColor="#09080E" />
            </radialGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#cgGlow)" />
          <g transform={`rotate(${frame * 0.04} 960 490)`} opacity={0.18}>
            {[200, 340, 500, 700].map((r, i) => (
              <circle key={r} cx={960} cy={490} r={r} fill="none" stroke={GOLD} strokeWidth={1.5} strokeDasharray={i % 2 === 0 ? "4 10" : "none"} />
            ))}
          </g>
        </svg>
      )}

      {/* 可选 Qwen-Image 3.0 氛围融合图 */}
      {imageUrl && (
        <Img
          src={imageUrl}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0.32,
            mixBlendMode: "screen",
          }}
        />
      )}
    </AbsoluteFill>
  );
};

// ═════════════════════════════ 9 Beat Narrative Modules (Style-Aware across all 15 K12 styles!) ═════════════════════════════

const StoryBeatOverlay: React.FC<{ card: StoryBeatVisual; beatFrame: number; beatDur: number; fps: number; spec: VibeStyleSpec; globalFrame: number }> = ({
  card,
  beatFrame,
  beatDur,
  fps,
  spec,
  globalFrame,
}) => {
  const sp = spring({ frame: beatFrame, fps, config: { damping: 16, stiffness: 95 } });
  const isPlayful = ["clay", "variety", "memphis", "farm", "journal", "sketch"].includes(spec.id);
  const isPixel = spec.id === "pixel" || spec.id === "rpg";
  const isClay = spec.id === "clay";
  const isMemphis = spec.id === "memphis" || spec.id === "variety";
  const cardBg = spec.surface;
  const cardBorder = `${isPixel || isMemphis ? 4 : isClay ? 3 : 1.5}px solid ${spec.border}`;
  const cardRadius = isPixel ? 4 : isClay ? 28 : isMemphis ? 14 : 14;
  const cardShadow = isPixel
    ? "8px 8px 0 #090714"
    : isMemphis
      ? "8px 8px 0 #141414"
      : isClay
        ? "inset -6px -8px 16px rgba(224,90,138,0.16), 0 14px 30px rgba(224,90,138,0.2)"
        : "0 20px 56px rgba(0,0,0,0.35)";
  const accentA = spec.accent;
  const accentB = spec.accent2;
  const ink = spec.ink;
  const muted = spec.muted;
  const dispFont = spec.displayFont;
  const bodyFont = spec.bodyFont;
  const varietyOutline =
    spec.id === "variety"
      ? "-3px -3px 0 #fff, 3px -3px 0 #fff, -3px 3px 0 #fff, 3px 3px 0 #fff, 6px 8px 0 #2B1B5A"
      : spec.captionShadow;

  // 1. 滚动数字 + 倾斜印章
  if (card.kind === "counter-stamp") {
    const parsed = parseRollingNumber(card.number);
    const rollP = prog(beatFrame, 2, 22);
    const numText = parsed
      ? `${parsed.prefix}${Math.round(parsed.num * rollP)}${parsed.suffix}`
      : card.number;
    const stampSp = spring({ frame: beatFrame - 10, fps, config: { damping: 11, stiffness: 150 } });
    const stampScale = interpolate(stampSp, [0, 1], [2.1, 1]);
    return (
      <div style={{ position: "absolute", left: 170, top: 195, maxWidth: 840 }}>
        {card.kicker && (
          <div style={{ fontFamily: bodyFont, fontSize: 30, fontWeight: 700, color: muted, letterSpacing: 4, opacity: sp }}>
            {card.kicker}
          </div>
        )}
        <div
          style={{
            fontFamily: dispFont,
            fontSize: card.number.length > 6 ? 98 : 134,
            fontWeight: 900,
            color: accentA,
            lineHeight: 1.05,
            marginTop: 10,
            letterSpacing: 3,
            textShadow: varietyOutline,
            opacity: sp,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {numText}
        </div>
        {card.multiplier && (
          <div style={{ fontFamily: MONO, fontSize: 54, fontWeight: 900, color: accentB, marginTop: 14, opacity: prog(beatFrame, 10, 14) }}>
            {card.multiplier}
          </div>
        )}
        {card.sub && (
          <div style={{ fontFamily: bodyFont, fontSize: 28, fontWeight: 600, color: ink, opacity: 0.9 * sp, marginTop: 14 }}>
            {card.sub}
          </div>
        )}
        {card.stamp && (
          <div
            style={{
              display: "inline-block",
              marginTop: 26,
              padding: "10px 30px",
              border: `5px solid ${card.stampTone === "gold" ? accentA : accentB}`,
              borderRadius: isPixel ? 0 : 12,
              color: card.stampTone === "gold" ? accentA : accentB,
              fontFamily: dispFont,
              fontSize: 46,
              fontWeight: 900,
              letterSpacing: 6,
              transform: `rotate(-7deg) scale(${stampScale})`,
              opacity: Math.min(1, stampSp * 1.4),
              background: cardBg,
              boxShadow: cardShadow,
            }}
          >
            {card.stamp}
          </div>
        )}
      </div>
    );
  }

  // 2. 二选一互动抉择弹窗
  if (card.kind === "dilemma") {
    const btnSp = spring({ frame: beatFrame - 10, fps, config: { damping: 14, stiffness: 110 } });
    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          paddingBottom: 70,
        }}
      >
        {card.kicker && (
          <div style={{ fontFamily: bodyFont, fontSize: 26, fontWeight: 700, color: muted, letterSpacing: 6, marginBottom: 18, opacity: sp }}>
            {card.kicker}
          </div>
        )}
        <div
          style={{
            fontFamily: dispFont,
            fontSize: 68,
            fontWeight: 900,
            color: ink,
            textAlign: "center",
            maxWidth: 1180,
            lineHeight: 1.32,
            letterSpacing: 4,
            textShadow: spec.id === "variety" ? varietyOutline : "none",
            opacity: sp,
            transform: `translateY(${(1 - sp) * 24}px)`,
          }}
        >
          {card.question}
        </div>
        <div style={{ display: "flex", gap: 44, marginTop: 52, opacity: btnSp, transform: `scale(${0.86 + 0.14 * btnSp})` }}>
          <div
            style={{
              minWidth: 290,
              padding: "24px 44px",
              borderRadius: cardRadius,
              background: accentB,
              color: "#FFF",
              textAlign: "center",
              border: isMemphis || isPixel ? "4px solid #141414" : "none",
              boxShadow: cardShadow,
              transform: card.highlight === "left" ? "scale(1.06)" : "scale(1)",
            }}
          >
            <div style={{ fontFamily: dispFont, fontSize: 42, fontWeight: 900 }}>{card.leftBtn.label}</div>
            {card.leftBtn.sub && <div style={{ fontFamily: bodyFont, fontSize: 21, opacity: 0.92, marginTop: 6 }}>{card.leftBtn.sub}</div>}
          </div>
          <div
            style={{
              minWidth: 290,
              padding: "24px 44px",
              borderRadius: cardRadius,
              background: isPlayful ? accentA : BLUE_BTN,
              color: "#FFF",
              textAlign: "center",
              border: isMemphis || isPixel ? "4px solid #141414" : "none",
              boxShadow: cardShadow,
              transform: card.highlight === "right" ? "scale(1.06)" : "scale(1)",
            }}
          >
            <div style={{ fontFamily: dispFont, fontSize: 42, fontWeight: 900 }}>{card.rightBtn.label}</div>
            {card.rightBtn.sub && <div style={{ fontFamily: bodyFont, fontSize: 21, opacity: 0.92, marginTop: 6 }}>{card.rightBtn.sub}</div>}
          </div>
        </div>
      </div>
    );
  }

  // 3. 现代趣味状态/进度卡
  if (card.kind === "tech-card") {
    const barP = prog(beatFrame, 8, 30) * Math.max(0, Math.min(100, card.progress));
    return (
      <AbsoluteFill>
        <div style={{ position: "absolute", left: 130, top: 235, maxWidth: 820, opacity: sp }}>
          {card.era && (
            <div style={{ fontFamily: dispFont, fontSize: 52, fontWeight: 800, color: ink, letterSpacing: 3 }}>
              {card.era}
            </div>
          )}
          {card.sub && <div style={{ fontFamily: bodyFont, fontSize: 24, color: muted, marginTop: 10 }}>{card.sub}</div>}
          <div
            style={{
              fontFamily: dispFont,
              fontSize: card.headline.length > 5 ? 78 : 106,
              fontWeight: 900,
              color: accentA,
              marginTop: 24,
              letterSpacing: 6,
              textShadow: spec.id === "variety" ? varietyOutline : "none",
            }}
          >
            {card.headline}
          </div>
        </div>
        <div
          style={{
            position: "absolute",
            right: 140,
            top: 230,
            width: 560,
            padding: "30px 34px",
            borderRadius: cardRadius,
            background: cardBg,
            border: cardBorder,
            boxShadow: cardShadow,
            opacity: sp,
            transform: `translateY(${(1 - sp) * 24}px)`,
          }}
        >
          <div style={{ fontFamily: MONO, fontSize: 16, color: accentA, letterSpacing: 3, fontWeight: 800 }}>
            {card.cardTag}
          </div>
          <div style={{ fontFamily: dispFont, fontSize: 40, fontWeight: 900, color: spec.id === "cards" ? "#1E1B17" : ink, marginTop: 10 }}>
            {card.cardTitle}
          </div>
          <div style={{ fontFamily: bodyFont, fontSize: 23, color: spec.id === "cards" ? "#5A5248" : muted, marginTop: 8 }}>{card.status}</div>
          <div style={{ marginTop: 26, height: 12, borderRadius: 99, background: spec.isLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.14)", overflow: "hidden" }}>
            <div style={{ width: `${barP}%`, height: "100%", background: card.progress >= 95 ? "#22C55E" : `linear-gradient(90deg, ${accentB}, ${accentA})` }} />
          </div>
          {card.metricLabel && (
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 18, fontFamily: bodyFont, fontSize: 22 }}>
              <span style={{ color: spec.id === "cards" ? "#5A5248" : muted }}>{card.metricLabel}</span>
              <span style={{ color: accentA, fontWeight: 900 }}>{card.metricValue || ""}</span>
            </div>
          )}
        </div>
      </AbsoluteFill>
    );
  }

  // 4. 竖排典籍 / 英语单词手账卡 + 左侧大字
  if (card.kind === "scroll-quote") {
    const lines = card.verticalLines || [];
    const useHorizontal = spec.subject === "english" || spec.subject === "math";
    return (
      <AbsoluteFill>
        <div style={{ position: "absolute", left: 150, top: 295, maxWidth: 860, opacity: sp }}>
          <div style={{ fontFamily: dispFont, fontSize: 72, fontWeight: 900, color: ink, letterSpacing: 5, lineHeight: 1.25 }}>
            {card.leftTitle}
          </div>
          {card.leftAccent && (
            <div style={{ fontFamily: dispFont, fontSize: 74, fontWeight: 900, color: accentB, marginTop: 24, letterSpacing: 5, opacity: prog(beatFrame, 12, 16) }}>
              {card.leftAccent}
            </div>
          )}
          {card.leftSub && <div style={{ fontFamily: bodyFont, fontSize: 29, color: muted, marginTop: 22, lineHeight: 1.5 }}>{card.leftSub}</div>}
        </div>
        <div
          style={{
            position: "absolute",
            right: 155,
            top: 190,
            minWidth: useHorizontal ? 460 : 340,
            maxWidth: 520,
            minHeight: 480,
            padding: "28px 34px",
            borderRadius: cardRadius,
            background: spec.isLight ? "#FFFDF7" : PARCHMENT,
            border: isMemphis || isPixel ? `4px solid ${spec.border}` : "1.5px solid rgba(120,96,60,0.3)",
            color: "#1F1812",
            boxShadow: cardShadow,
            opacity: sp,
            transform: `translateY(${(1 - sp) * 24}px)`,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div style={{ fontFamily: SERIF, fontSize: 20, color: "#7B6952", letterSpacing: 2, marginBottom: 20, textAlign: "right", fontWeight: 700 }}>
            {card.sourceTitle}
          </div>
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: useHorizontal ? "column" : "row-reverse",
              justifyContent: "center",
              alignItems: useHorizontal ? "flex-start" : "stretch",
              gap: useHorizontal ? 20 : 26,
              paddingTop: 10,
            }}
          >
            {lines.map((ln, idx) => {
              const lp = prog(beatFrame, 6 + idx * 10, 16);
              return (
                <div
                  key={idx}
                  style={{
                    writingMode: useHorizontal ? "horizontal-tb" : "vertical-rl",
                    fontFamily: useHorizontal ? dispFont : SERIF,
                    fontSize: useHorizontal ? 38 : 44,
                    fontWeight: 800,
                    letterSpacing: useHorizontal ? 2 : 8,
                    lineHeight: 1.3,
                    color: idx === lines.length - 1 ? accentB : "#1F1812",
                    opacity: lp,
                    transform: `translateY(${(1 - lp) * 16}px)`,
                  }}
                >
                  {ln}
                </div>
              );
            })}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // 5. 左侧堆叠规则/词卡
  if (card.kind === "stack-cards") {
    const items = card.items || [];
    const showN = Math.min(items.length, card.revealCount || items.length);
    const stampSp = spring({ frame: beatFrame - 12, fps, config: { damping: 12, stiffness: 140 } });
    const cardTextInk = spec.id === "cards" ? "#1E1B17" : ink;
    const cardTextMuted = spec.id === "cards" ? "#5A5248" : muted;
    return (
      <AbsoluteFill>
        <div style={{ position: "absolute", left: 110, top: 185, width: 700, display: "flex", flexDirection: "column", gap: 18 }}>
          {items.slice(0, showN).map((it, i) => {
            const ip = prog(beatFrame, i * 6, 16);
            const barColor = it.accent === "red" ? accentB : accentA;
            return (
              <div
                key={i}
                style={{
                  padding: "20px 26px",
                  borderRadius: cardRadius,
                  background: cardBg,
                  border: cardBorder,
                  borderLeft: `8px solid ${barColor}`,
                  boxShadow: cardShadow,
                  opacity: ip,
                  transform: `translateX(${(1 - ip) * -32}px)`,
                }}
              >
                <div style={{ fontFamily: dispFont, fontSize: 36, fontWeight: 900, color: it.accent === "red" ? accentB : cardTextInk }}>
                  {it.title}
                </div>
                <div style={{ fontFamily: bodyFont, fontSize: 22, color: cardTextMuted, marginTop: 6 }}>{it.detail}</div>
              </div>
            );
          })}
        </div>
        {card.stamp && (
          <div
            style={{
              position: "absolute", right: 200, top: 270, padding: "14px 36px",
              border: `6px solid ${accentB}`, borderRadius: isPixel ? 0 : 12,
              color: accentB, fontFamily: dispFont, fontSize: 60, fontWeight: 900, letterSpacing: 8,
              transform: `rotate(-8deg) scale(${interpolate(stampSp, [0, 1], [2.0, 1])})`,
              opacity: Math.min(1, stampSp * 1.4), background: cardBg, boxShadow: cardShadow,
            }}
          >
            {card.stamp}
          </div>
        )}
      </AbsoluteFill>
    );
  }

  // 6. 巨字蜕变 / 高潮冲击屏
  if (card.kind === "morph-word") {
    const color = card.tone === "red" ? accentB : accentA;
    return (
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingBottom: 60 }}>
        {card.kicker && <div style={{ fontFamily: bodyFont, fontSize: 30, fontWeight: 700, color: muted, letterSpacing: 6, marginBottom: 18, opacity: sp }}>{card.kicker}</div>}
        <div style={{ display: "flex", alignItems: "center", gap: 44, opacity: sp, transform: `scale(${0.82 + 0.18 * sp})` }}>
          {card.fromWord && (
            <>
              <span style={{ fontFamily: dispFont, fontSize: 124, fontWeight: 900, color: accentA, opacity: 0.78 }}>{card.fromWord}</span>
              <span style={{ fontFamily: MONO, fontSize: 70, fontWeight: 900, color: muted }}>→</span>
            </>
          )}
          <span style={{ fontFamily: dispFont, fontSize: card.toWord.length > 4 ? 98 : 142, fontWeight: 900, color, letterSpacing: 8, textShadow: varietyOutline }}>
            {card.toWord}
          </span>
        </div>
        {card.sub && <div style={{ fontFamily: bodyFont, fontSize: 33, fontWeight: 700, color: ink, opacity: 0.92 * prog(beatFrame, 10, 16), marginTop: 26, letterSpacing: 3 }}>{card.sub}</div>}
      </div>
    );
  }

  // 7. 增长曲线
  if (card.kind === "hockey-curve") {
    const drawP = prog(beatFrame, 4, 34) * (card.progress ?? 1);
    const curveD = "M 280 710 L 820 710 Q 980 710 1050 470 T 1620 270";
    return (
      <AbsoluteFill>
        <div style={{ position: "absolute", left: 0, right: 0, top: 155, textAlign: "center", fontFamily: dispFont, fontSize: 62, fontWeight: 900, color: ink, letterSpacing: 5, opacity: sp }}>
          {card.headline}
        </div>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          <line x1={260} y1={710} x2={1660} y2={710} stroke={spec.border} strokeWidth={3} />
          <path d={curveD} fill="none" stroke={accentA} strokeWidth={8} strokeLinecap="round" strokeDasharray={2200} strokeDashoffset={2200 * (1 - drawP)} />
          {card.milestones.map((m, i) => (
            <text key={i} x={[320, 960, 1560][i]} y={758} textAnchor="middle" fontFamily={bodyFont} fontSize={26} fontWeight={700} fill={muted}>
              {m}
            </text>
          ))}
        </svg>
        {card.badge && (
          <div style={{ position: "absolute", left: 300, top: 410, opacity: prog(beatFrame, 14, 18) }}>
            <div style={{ fontFamily: dispFont, fontSize: 58, fontWeight: 900, color: accentA, letterSpacing: 4 }}>{card.badge}</div>
            {card.badgeSub && <div style={{ fontFamily: bodyFont, fontSize: 26, color: muted, marginTop: 10 }}>{card.badgeSub}</div>}
          </div>
        )}
      </AbsoluteFill>
    );
  }

  // 8. 编号三步 + 跃迁弧线
  if (card.kind === "step-arc") {
    const steps = card.steps || [];
    const showN = Math.min(steps.length, card.revealCount || steps.length);
    const arcP = prog(beatFrame, 12, 26);
    const cardTextInk = spec.id === "cards" ? "#1E1B17" : ink;
    const cardTextMuted = spec.id === "cards" ? "#5A5248" : muted;
    return (
      <AbsoluteFill>
        <div style={{ position: "absolute", left: 130, top: 180, maxWidth: 840, opacity: sp }}>
          <div style={{ fontFamily: dispFont, fontSize: 62, fontWeight: 900, color: accentA, letterSpacing: 4 }}>{card.headline}</div>
          {card.sub && <div style={{ fontFamily: bodyFont, fontSize: 26, color: muted, marginTop: 8 }}>{card.sub}</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 34 }}>
            {steps.slice(0, showN).map((st, i) => {
              const ip = prog(beatFrame, 4 + i * 8, 14);
              return (
                <div
                  key={i}
                  style={{
                    display: "flex", alignItems: "center", gap: 18, padding: "16px 24px",
                    borderRadius: cardRadius, background: cardBg, border: cardBorder, boxShadow: cardShadow,
                    opacity: ip, transform: `translateX(${(1 - ip) * -28}px)`,
                  }}
                >
                  <span style={{ width: 38, height: 38, borderRadius: isPixel ? 4 : "50%", background: accentA, color: "#FFF", display: "inline-flex", alignItems: "center", justifyContent: "center", fontFamily: MONO, fontSize: 22, fontWeight: 900, flex: "0 0 38px" }}>
                    {i + 1}
                  </span>
                  <span style={{ fontFamily: dispFont, fontSize: 31, fontWeight: 800, color: cardTextInk }}>{st.title}</span>
                  {st.detail && <span style={{ fontFamily: bodyFont, fontSize: 22, color: cardTextMuted, marginLeft: 8 }}>{st.detail}</span>}
                </div>
              );
            })}
          </div>
        </div>
        {card.highlightTag && (
          <div style={{ position: "absolute", right: 160, top: 425, fontFamily: dispFont, fontSize: 60, fontWeight: 900, color: accentB, letterSpacing: 5, opacity: prog(beatFrame, 12, 16) }}>
            {card.highlightTag}
          </div>
        )}
        {card.arcFrom && card.arcTo && (
          <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
            <path d="M 1180 770 Q 1400 620 1620 715" fill="none" stroke={accentA} strokeWidth={5} strokeDasharray={600} strokeDashoffset={600 * (1 - arcP)} />
            <circle cx={1180} cy={770} r={10} fill={accentA} />
            <text x={1180} y={815} textAnchor="middle" fontFamily={dispFont} fontSize={32} fontWeight={800} fill={ink}>{card.arcFrom}</text>
            <circle cx={1620} cy={715} r={10} fill={accentB} opacity={arcP} />
            <text x={1620} y={690} textAnchor="middle" fontFamily={dispFont} fontSize={32} fontWeight={800} fill={accentB} opacity={arcP}>{card.arcTo}</text>
          </svg>
        )}
      </AbsoluteFill>
    );
  }

  // 9. 实物计数与魔法操作动画（数学专属：鸡兔同笼/凑十/分组/划掉）
  if (card.kind === "visual-counter") {
    const groups = card.groups || [];
    const effect = card.actionEffect || "none";
    const effectP = prog(beatFrame, 12, 16);
    const cardTextInk = spec.id === "cards" ? "#1E1B17" : ink;
    const cardTextMuted = spec.id === "cards" ? "#5A5248" : muted;
    return (
      <AbsoluteFill style={{ padding: "88px 110px 180px" }}>
        <div style={{ textAlign: "center", opacity: sp }}>
          <div style={{ fontFamily: dispFont, fontSize: 54, fontWeight: 900, color: accentA, letterSpacing: 3, textShadow: varietyOutline }}>
            {card.headline}
          </div>
          {card.sub && (
            <div style={{ fontFamily: bodyFont, fontSize: 26, fontWeight: 600, color: ink, opacity: 0.88, marginTop: 6 }}>
              {card.sub}
            </div>
          )}
        </div>

        <div
          style={{
            marginTop: 28,
            display: "flex",
            gap: 28,
            justifyContent: "center",
            alignItems: "stretch",
            flex: 1,
          }}
        >
          {groups.map((grp, gi) => {
            const itemsCount = Math.max(1, Math.min(10, grp.count));
            const cols = itemsCount > 5 ? 5 : itemsCount;
            const spriteSize = itemsCount > 6 ? 86 : 104;
            const spriteAction: StorySpriteAction =
              effect === "lift-legs"
                ? "lift-legs"
                : effect === "cross-out" && gi === 1
                  ? "cross-out"
                  : effect === "group"
                    ? "hop"
                    : "idle";
            return (
              <div
                key={gi}
                style={{
                  flex: 1,
                  maxWidth: groups.length === 1 ? 1120 : 620,
                  padding: "22px 26px",
                  borderRadius: cardRadius,
                  background: cardBg,
                  border: effect === "group" ? `3px dashed ${accentA}` : cardBorder,
                  boxShadow: cardShadow,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "space-between",
                  opacity: prog(beatFrame, gi * 5, 14),
                }}
              >
                <div style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontFamily: dispFont, fontSize: 32, fontWeight: 800, color: cardTextInk }}>
                    {grp.label} × {itemsCount}
                  </span>
                  {grp.badge && (
                    <span
                      style={{
                        padding: "5px 14px",
                        borderRadius: 999,
                        background: accentB,
                        color: "#FFF",
                        fontFamily: MONO,
                        fontSize: 20,
                        fontWeight: 800,
                      }}
                    >
                      {grp.badge}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                    gap: 12,
                    justifyItems: "center",
                    alignItems: "center",
                    margin: "16px 0",
                    width: "100%",
                  }}
                >
                  {Array.from({ length: itemsCount }, (_, idx) => {
                    const itemSp = spring({
                      frame: beatFrame - idx * 3 - gi * 4,
                      fps,
                      config: { damping: 12, stiffness: 150 },
                    });
                    const splitShift = effect === "split" && idx >= Math.ceil(itemsCount / 2) ? 14 * effectP : 0;
                    const crossed = effect === "cross-out" && idx >= Math.ceil(itemsCount / 2);
                    const useVectorImg =
                      Boolean(grp.imageUrl) &&
                      !(effect === "lift-legs" && (grp.sprite === "chicken" || grp.sprite === "rabbit"));
                    const hopY = effect === "group" ? -Math.abs(Math.sin((globalFrame + idx * 5) / 7)) * 8 : Math.sin((globalFrame + idx * 5) / 14) * 2.5;
                    return (
                      <div
                        key={idx}
                        style={{
                          position: "relative",
                          transform: `scale(${Math.max(0.01, itemSp)}) translate(${splitShift}px, ${useVectorImg ? hopY : 0}px)`,
                          opacity: itemSp * (crossed ? 0.52 : 1),
                        }}
                      >
                        {useVectorImg ? (
                          <>
                            <Img
                              src={grp.imageUrl!}
                              style={{
                                width: spriteSize,
                                height: spriteSize,
                                objectFit: "contain",
                                filter: "drop-shadow(0 6px 10px rgba(0,0,0,0.22))",
                              }}
                            />
                            {crossed && (
                              <svg width={spriteSize} height={spriteSize} style={{ position: "absolute", inset: 0 }}>
                                <line x1={14} y1={14} x2={spriteSize - 14} y2={spriteSize - 14} stroke="#EF4444" strokeWidth={6} strokeLinecap="round" />
                                <line x1={spriteSize - 14} y1={14} x2={14} y2={spriteSize - 14} stroke="#EF4444" strokeWidth={6} strokeLinecap="round" />
                              </svg>
                            )}
                          </>
                        ) : (
                          <StorySprite
                            id={grp.sprite}
                            size={spriteSize}
                            frame={globalFrame + idx * 5}
                            styleId={spec.id}
                            action={crossed ? "cross-out" : spriteAction}
                            accent={accentA}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                <div style={{ fontFamily: bodyFont, fontSize: 21, fontWeight: 700, color: cardTextMuted }}>
                  {effect === "lift-legs"
                    ? "口令响起：抬脚动作演示中！"
                    : effect === "group"
                      ? "已自动圈成一组"
                      : effect === "split"
                        ? "按左右拆分成两份"
                        : "直观数一数每个主角"}
                </div>
              </div>
            );
          })}
        </div>

        {(card.equation || card.callout) && (
          <div style={{ marginTop: 18, display: "flex", justifyContent: "center", gap: 18, alignItems: "center", opacity: prog(beatFrame, 10, 14) }}>
            {card.equation && (
              <div
                style={{
                  padding: "10px 28px",
                  borderRadius: 14,
                  background: accentA,
                  color: spec.isLight ? "#FFF" : "#111",
                  fontFamily: MONO,
                  fontSize: 30,
                  fontWeight: 900,
                  boxShadow: "0 10px 24px rgba(0,0,0,0.28)",
                }}
              >
                {card.equation}
              </div>
            )}
            {card.callout && (
              <div
                style={{
                  padding: "10px 22px",
                  borderRadius: 14,
                  background: cardBg,
                  border: cardBorder,
                  color: cardTextInk,
                  fontFamily: bodyFont,
                  fontSize: 24,
                  fontWeight: 800,
                }}
              >
                ✨ {card.callout}
              </div>
            )}
          </div>
        )}
      </AbsoluteFill>
    );
  }

  // 10. 数学魔法实验室（天平平衡 / 跳格数轴 / 分步算式）
  if (card.kind === "math-lab") {
    const cardTextInk = spec.id === "cards" ? "#1E1B17" : ink;
    const cardTextMuted = spec.id === "cards" ? "#5A5248" : muted;
    const tiltDeg = (card.tilt ?? 0) * 10 * prog(beatFrame, 6, 18);
    const hopStep = Math.min(6, Math.floor(prog(beatFrame, 6, 36) * 6));
    return (
      <AbsoluteFill style={{ padding: "88px 120px 185px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center", opacity: sp }}>
          <div style={{ fontFamily: dispFont, fontSize: 56, fontWeight: 900, color: accentA, letterSpacing: 3, textShadow: varietyOutline }}>
            {card.headline}
          </div>
          {card.sub && <div style={{ fontFamily: bodyFont, fontSize: 26, color: ink, opacity: 0.85, marginTop: 6 }}>{card.sub}</div>}
        </div>

        {card.mode === "balance" ? (
          <div style={{ position: "relative", width: 920, height: 380, marginTop: 26 }}>
            <svg width={920} height={380} viewBox="0 0 920 380">
              <polygon points="460,210 420,340 500,340" fill={accentA} />
              <rect x={360} y={340} width={200} height={18} rx={9} fill={accentB} />
              <g transform={`rotate(${tiltDeg} 460 210)`}>
                <rect x={120} y={200} width={680} height={16} rx={8} fill={ink} />
                <line x1={190} y1={216} x2={190} y2={265} stroke={accentA} strokeWidth={4} />
                <line x1={730} y1={216} x2={730} y2={265} stroke={accentA} strokeWidth={4} />
                <rect x={70} y={265} width={240} height={74} rx={14} fill={cardBg} stroke={accentA} strokeWidth={3} />
                <rect x={610} y={265} width={240} height={74} rx={14} fill={cardBg} stroke={accentB} strokeWidth={3} />
                <text x={190} y={298} textAnchor="middle" fontFamily={bodyFont} fontSize={22} fontWeight={700} fill={cardTextMuted}>{card.leftLabel || "左边"}</text>
                <text x={190} y={326} textAnchor="middle" fontFamily={MONO} fontSize={26} fontWeight={900} fill={cardTextInk}>{card.leftValue || "?"}</text>
                <text x={730} y={298} textAnchor="middle" fontFamily={bodyFont} fontSize={22} fontWeight={700} fill={cardTextMuted}>{card.rightLabel || "右边"}</text>
                <text x={730} y={326} textAnchor="middle" fontFamily={MONO} fontSize={26} fontWeight={900} fill={cardTextInk}>{card.rightValue || "?"}</text>
              </g>
            </svg>
          </div>
        ) : card.mode === "number-line" ? (
          <div style={{ width: "100%", maxWidth: 1120, marginTop: 34, padding: "28px 36px", borderRadius: cardRadius, background: cardBg, border: cardBorder, boxShadow: cardShadow }}>
            <svg width={1040} height={220} viewBox="0 0 1040 220" style={{ width: "100%", height: "auto" }}>
              <line x1={60} y1={155} x2={980} y2={155} stroke={accentA} strokeWidth={5} strokeLinecap="round" />
              {Array.from({ length: 11 }, (_, n) => {
                const tx = 80 + n * 88;
                const active = n <= hopStep;
                return (
                  <g key={n}>
                    <line x1={tx} y1={142} x2={tx} y2={168} stroke={active ? accentB : cardTextMuted} strokeWidth={4} />
                    <text x={tx} y={200} textAnchor="middle" fontFamily={MONO} fontSize={24} fontWeight={800} fill={active ? accentA : cardTextMuted}>{n}</text>
                  </g>
                );
              })}
              <path
                d={`M 80 140 Q ${80 + hopStep * 44} 38 ${80 + hopStep * 88} 140`}
                fill="none"
                stroke={accentB}
                strokeWidth={4}
                strokeDasharray="8 6"
              />
              <circle cx={80 + hopStep * 88} cy={136} r={14} fill={accentB} />
            </svg>
          </div>
        ) : (
          <div style={{ width: "100%", maxWidth: 1120, marginTop: 28, display: "flex", gap: 28, alignItems: "center" }}>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 16 }}>
              {(card.steps || []).map((st, idx) => {
                const ip = prog(beatFrame, idx * 8, 14);
                return (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "18px 26px",
                      borderRadius: cardRadius,
                      background: st.highlight ? spec.highlightFill : cardBg,
                      border: st.highlight ? `2.5px solid ${accentA}` : cardBorder,
                      boxShadow: cardShadow,
                      opacity: ip,
                      transform: `translateY(${(1 - ip) * 18}px)`,
                    }}
                  >
                    <span style={{ fontFamily: MONO, fontSize: 34, fontWeight: 900, color: st.highlight ? accentA : cardTextInk }}>
                      {st.expr}
                    </span>
                    {st.note && (
                      <span style={{ fontFamily: bodyFont, fontSize: 23, fontWeight: 700, color: cardTextMuted }}>
                        {st.note}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            {(card.imageUrl || card.sprite) && (
              <div style={{ flex: "0 0 210px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10, opacity: sp }}>
                {card.imageUrl ? (
                  <Img
                    src={card.imageUrl}
                    style={{
                      width: 180,
                      height: 180,
                      objectFit: isSvgUrl(card.imageUrl) ? "contain" : "cover",
                      borderRadius: isSvgUrl(card.imageUrl) ? 0 : 18,
                      transform: `translateY(${Math.sin(globalFrame / 10) * 6}px)`,
                      filter: "drop-shadow(0 10px 18px rgba(0,0,0,0.28))",
                    }}
                  />
                ) : (
                  <StorySprite id={card.sprite!} size={180} frame={globalFrame} styleId={spec.id} action="hop" accent={accentA} />
                )}
              </div>
            )}
          </div>
        )}

        {card.answer && (
          <div
            style={{
              marginTop: 22,
              padding: "12px 34px",
              borderRadius: 999,
              background: accentB,
              color: "#FFF",
              fontFamily: dispFont,
              fontSize: 34,
              fontWeight: 900,
              opacity: prog(beatFrame, 16, 14),
              boxShadow: "0 12px 28px rgba(0,0,0,0.3)",
            }}
          >
            🎉 答案揭晓：{card.answer}
          </div>
        )}
      </AbsoluteFill>
    );
  }

  // 11. 古诗诵读 + 田字格拼音识字（语文专属）
  if (card.kind === "poem-recite") {
    const lines = card.lines || [];
    const hi = card.highlightLine ?? 0;
    const cardTextInk = spec.id === "cards" ? "#1E1B17" : ink;
    const cardTextMuted = spec.id === "cards" ? "#5A5248" : muted;
    return (
      <AbsoluteFill style={{ padding: "86px 120px 185px", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: "100%",
            maxWidth: 1460,
            display: "flex",
            gap: 40,
            alignItems: "center",
            padding: "38px 46px",
            borderRadius: cardRadius + 4,
            background: cardBg,
            border: cardBorder,
            boxShadow: cardShadow,
            opacity: sp,
          }}
        >
          {/* 左侧：诗题与逐句点亮 */}
          <div style={{ flex: 1.3 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 16, marginBottom: 22 }}>
              <span style={{ fontFamily: dispFont, fontSize: 48, fontWeight: 900, color: accentA }}>{card.title}</span>
              {card.author && <span style={{ fontFamily: bodyFont, fontSize: 24, fontWeight: 700, color: cardTextMuted }}>· {card.author}</span>}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {lines.map((line, li) => {
                const isActive = li === hi;
                return (
                  <div
                    key={li}
                    style={{
                      padding: "12px 20px",
                      borderRadius: 12,
                      background: isActive ? spec.highlightFill : "transparent",
                      borderLeft: isActive ? `6px solid ${accentB}` : "6px solid transparent",
                      fontFamily: dispFont,
                      fontSize: isActive ? 42 : 34,
                      fontWeight: isActive ? 900 : 700,
                      color: isActive ? cardTextInk : cardTextMuted,
                      letterSpacing: 4,
                      opacity: prog(beatFrame, li * 5, 12),
                    }}
                  >
                    {line}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 右侧：田字格拼音识字 + 绘本配图/精灵 */}
          {(card.focusChar || card.imageUrl || card.sprite) && (
            <div style={{ flex: 0.85, display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
              {card.focusChar ? (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                  <div style={{ fontFamily: SANS, fontSize: 34, fontWeight: 800, color: accentB, letterSpacing: 2 }}>
                    {card.focusChar.pinyin}
                  </div>
                  {/* 真实田字格 SVG */}
                  <div style={{ position: "relative", width: 210, height: 210, background: "#FFFBF0", border: `4px solid ${accentB}`, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 10px 26px rgba(0,0,0,0.22)" }}>
                    <svg width={210} height={210} style={{ position: "absolute", inset: 0 }}>
                      <line x1={105} y1={0} x2={105} y2={210} stroke="#FCA5A5" strokeWidth={2} strokeDasharray="6 6" />
                      <line x1={0} y1={105} x2={210} y2={105} stroke="#FCA5A5" strokeWidth={2} strokeDasharray="6 6" />
                      <line x1={0} y1={0} x2={210} y2={210} stroke="#FECACA" strokeWidth={1.5} strokeDasharray="5 7" />
                      <line x1={210} y1={0} x2={0} y2={210} stroke="#FECACA" strokeWidth={1.5} strokeDasharray="5 7" />
                    </svg>
                    <span style={{ position: "relative", fontFamily: SERIF, fontSize: 132, fontWeight: 900, color: "#1E1915", lineHeight: 1 }}>
                      {card.focusChar.char}
                    </span>
                  </div>
                  <div style={{ fontFamily: bodyFont, fontSize: 22, fontWeight: 700, color: cardTextInk, textAlign: "center", maxWidth: 280 }}>
                    {card.focusChar.meaning}
                  </div>
                </div>
              ) : null}
              {card.imageUrl ? (
                <div
                  style={{
                    width: 240,
                    height: 150,
                    borderRadius: 16,
                    overflow: "hidden",
                    border: `3px solid ${accentA}`,
                    background: isSvgUrl(card.imageUrl) ? spec.highlightFill : "transparent",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: isSvgUrl(card.imageUrl) ? 10 : 0,
                  }}
                >
                  <Img
                    src={card.imageUrl}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: isSvgUrl(card.imageUrl) ? "contain" : "cover",
                      filter: isSvgUrl(card.imageUrl) ? "drop-shadow(0 6px 12px rgba(0,0,0,0.22))" : undefined,
                    }}
                  />
                </div>
              ) : card.sprite ? (
                <StorySprite id={card.sprite} size={130} frame={globalFrame} styleId={spec.id} action="sparkle" accent={accentA} />
              ) : null}
            </div>
          )}
        </div>
      </AbsoluteFill>
    );
  }

  // 12. 自然拼读积木碰撞卡（英语专属）
  if (card.kind === "phonics-blend") {
    const parts = card.parts || [];
    const cardTextInk = spec.id === "cards" ? "#1E1B17" : ink;
    const cardTextMuted = spec.id === "cards" ? "#5A5248" : muted;
    return (
      <AbsoluteFill style={{ padding: "82px 120px 185px", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: "100%",
            maxWidth: 1440,
            display: "flex",
            gap: 38,
            alignItems: "center",
            padding: "36px 46px",
            borderRadius: cardRadius + 6,
            background: cardBg,
            border: cardBorder,
            boxShadow: cardShadow,
            opacity: sp,
          }}
        >
          {/* 左侧：卡通实物/插画框 */}
          <div style={{ flex: "0 0 320px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 20, borderRadius: 24, background: spec.highlightFill, border: `2.5px dashed ${accentA}` }}>
            {card.imageUrl ? (
              <div
                style={{
                  width: 250,
                  height: 220,
                  borderRadius: 18,
                  overflow: "hidden",
                  border: isSvgUrl(card.imageUrl) ? "none" : `3px solid ${accentA}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: isSvgUrl(card.imageUrl) ? 10 : 0,
                }}
              >
                <Img
                  src={card.imageUrl}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: isSvgUrl(card.imageUrl) ? "contain" : "cover",
                    transform: isSvgUrl(card.imageUrl) ? `translateY(${Math.sin(globalFrame / 10) * 6}px)` : undefined,
                    filter: isSvgUrl(card.imageUrl) ? "drop-shadow(0 8px 16px rgba(0,0,0,0.2))" : undefined,
                  }}
                />
              </div>
            ) : (
              <StorySprite id={card.sprite || "apple"} size={220} frame={globalFrame} styleId={spec.id} action="hop" accent={accentA} />
            )}
            <div style={{ marginTop: 12, fontFamily: bodyFont, fontSize: 28, fontWeight: 900, color: cardTextInk }}>
              {card.meaning}
            </div>
          </div>

          {/* 右侧：拼读积木 + 完整单词 + 例句 */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              {parts.map((pt, pi) => {
                const tileSp = spring({ frame: beatFrame - pi * 5, fps, config: { damping: 11, stiffness: 160 } });
                return (
                  <React.Fragment key={pi}>
                    <div
                      style={{
                        padding: "12px 24px",
                        borderRadius: 16,
                        background: pi % 2 === 0 ? accentA : accentB,
                        color: "#FFF",
                        fontFamily: SANS,
                        fontSize: 44,
                        fontWeight: 900,
                        transform: `scale(${Math.max(0.1, tileSp)})`,
                        boxShadow: "0 6px 0 rgba(0,0,0,0.2)",
                      }}
                    >
                      {pt}
                    </div>
                    {pi < parts.length - 1 && (
                      <span style={{ fontFamily: MONO, fontSize: 34, fontWeight: 900, color: cardTextMuted }}>+</span>
                    )}
                  </React.Fragment>
                );
              })}
              {card.repeatHint && (
                <span style={{ marginLeft: "auto", padding: "8px 18px", borderRadius: 999, background: "#FEF08A", color: "#854D0E", fontFamily: bodyFont, fontSize: 22, fontWeight: 900 }}>
                  🗣️ {card.repeatHint}
                </span>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "baseline", gap: 20 }}>
              <span style={{ fontFamily: SANS, fontSize: 82, fontWeight: 900, color: accentA, letterSpacing: 2, textShadow: varietyOutline }}>
                {card.word}
              </span>
              {card.phonetic && (
                <span style={{ fontFamily: MONO, fontSize: 30, fontWeight: 700, color: cardTextMuted }}>
                  {card.phonetic}
                </span>
              )}
            </div>

            {card.exampleSentence && (
              <div style={{ padding: "14px 22px", borderRadius: 14, background: spec.highlightFill, borderLeft: `6px solid ${accentB}` }}>
                <div style={{ fontFamily: SANS, fontSize: 30, fontWeight: 800, color: cardTextInk }}>{card.exampleSentence}</div>
                {card.exampleZh && <div style={{ fontFamily: bodyFont, fontSize: 22, fontWeight: 600, color: cardTextMuted, marginTop: 4 }}>{card.exampleZh}</div>}
              </div>
            )}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // 13. 绘本插画/动画主角大舞台（三科通用图文并茂卡）
  if (card.kind === "story-picture") {
    const cardTextInk = spec.id === "cards" ? "#1E1B17" : ink;
    const cardTextMuted = spec.id === "cards" ? "#5A5248" : muted;
    const zoom = 1 + (beatFrame / 240) * 0.06;
    return (
      <AbsoluteFill style={{ padding: "82px 120px 185px", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: "100%",
            maxWidth: 1460,
            display: "flex",
            gap: 42,
            alignItems: "center",
            padding: "34px 44px",
            borderRadius: cardRadius + 6,
            background: cardBg,
            border: cardBorder,
            boxShadow: cardShadow,
            opacity: sp,
          }}
        >
          {/* 左侧：绘本真实图片或动画矢量双角色 */}
          <div
            style={{
              flex: "0 0 460px",
              height: 360,
              borderRadius: cardRadius + 4,
              overflow: "hidden",
              background: spec.highlightFill,
              border: `3px solid ${accentA}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 14,
              position: "relative",
            }}
          >
            {card.imageUrl ? (
              isSvgUrl(card.imageUrl) ? (
                <Img
                  src={card.imageUrl}
                  style={{
                    width: "82%",
                    height: "82%",
                    objectFit: "contain",
                    transform: `translateY(${Math.sin(globalFrame / 12) * 8}px) scale(${0.98 + (zoom - 1) * 0.6})`,
                    filter: "drop-shadow(0 14px 26px rgba(0,0,0,0.32))",
                  }}
                />
              ) : (
                <Img
                  src={card.imageUrl}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    transform: `scale(${zoom})`,
                    filter: spec.imgFilter,
                  }}
                />
              )
            ) : (
              <>
                <StorySprite
                  id={card.sprite || "star"}
                  size={card.secondarySprite ? 195 : 250}
                  frame={globalFrame}
                  styleId={spec.id}
                  action={card.sceneAction || "idle"}
                  accent={accentA}
                />
                {card.secondarySprite && (
                  <StorySprite
                    id={card.secondarySprite}
                    size={175}
                    frame={globalFrame + 10}
                    styleId={spec.id}
                    action={card.sceneAction || "idle"}
                    accent={accentB}
                  />
                )}
              </>
            )}
          </div>

          {/* 右侧：绘本标题、故事描述与标签 */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 16 }}>
            {card.kicker && (
              <div style={{ fontFamily: MONO, fontSize: 22, fontWeight: 900, color: accentB, letterSpacing: 3 }}>
                {card.kicker}
              </div>
            )}
            <div style={{ fontFamily: dispFont, fontSize: 58, fontWeight: 900, color: accentA, lineHeight: 1.15, textShadow: varietyOutline }}>
              {card.headline}
            </div>
            {card.caption && (
              <div style={{ fontFamily: bodyFont, fontSize: 30, fontWeight: 600, color: cardTextInk, lineHeight: 1.45 }}>
                {card.caption}
              </div>
            )}
            {card.badges && card.badges.length > 0 && (
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8 }}>
                {card.badges.map((bg, bi) => (
                  <span
                    key={bi}
                    style={{
                      padding: "8px 18px",
                      borderRadius: 999,
                      background: bi % 2 === 0 ? spec.highlightFill : accentB,
                      color: bi % 2 === 0 ? cardTextInk : "#FFF",
                      border: `1.5px solid ${accentA}`,
                      fontFamily: bodyFont,
                      fontSize: 21,
                      fontWeight: 800,
                    }}
                  >
                    {bg}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // 14. 小朋友猜一猜 · 3-2-1 互动倒计时拍
  if (card.kind === "quiz-countdown") {
    const cardTextInk = spec.id === "cards" ? "#1E1B17" : ink;
    const cardTextMuted = spec.id === "cards" ? "#5A5248" : muted;
    const options = (card.options && card.options.length ? card.options : ["选项 A", "选项 B"]).slice(0, 3);
    const ansIdx = Math.max(0, Math.min(options.length - 1, card.answerIndex ?? 0));
    const revealFrame = Math.max(45, Math.round(beatDur * 0.62));
    const revealed = beatFrame >= revealFrame;
    const cdProgress = Math.min(1, beatFrame / Math.max(1, revealFrame));
    const countNum = revealed ? 0 : Math.max(1, 3 - Math.floor(cdProgress * 3));
    const secLocal = (cdProgress * 3) % 1;
    const countPop = revealed
      ? spring({ frame: beatFrame - revealFrame, fps, config: { damping: 10, stiffness: 170 } })
      : 1 + 0.22 * Math.max(0, 1 - secLocal * 3.2);
    const ringCircumference = 2 * Math.PI * 52;
    const ringOffset = revealed ? 0 : ringCircumference * cdProgress;
    const optionLabels = ["A", "B", "C"];

    return (
      <AbsoluteFill style={{ padding: "84px 130px 185px", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: "100%",
            maxWidth: 1420,
            padding: "34px 44px",
            borderRadius: cardRadius + 8,
            background: cardBg,
            border: revealed ? "3px solid #22C55E" : cardBorder,
            boxShadow: cardShadow,
            display: "flex",
            flexDirection: "column",
            gap: 24,
            opacity: sp,
          }}
        >
          {/* 顶部题干 + 3-2-1 环形倒计时 */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 28 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: MONO, fontSize: 22, fontWeight: 900, color: accentB, letterSpacing: 3 }}>
                {card.kicker || "🤔 小朋友猜一猜 · 3秒互动"}
              </div>
              <div style={{ fontFamily: dispFont, fontSize: 52, fontWeight: 900, color: accentA, marginTop: 8, lineHeight: 1.2, textShadow: varietyOutline }}>
                {card.question}
              </div>
            </div>

            {/* 3-2-1 炫酷倒计时环 */}
            <div style={{ position: "relative", width: 132, height: 132, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width={132} height={132} viewBox="0 0 132 132" style={{ transform: "rotate(-90deg)" }}>
                <circle cx={66} cy={66} r={52} fill="none" stroke="rgba(148,163,184,0.25)" strokeWidth={11} />
                <circle
                  cx={66}
                  cy={66}
                  r={52}
                  fill="none"
                  stroke={revealed ? "#22C55E" : countNum === 1 ? "#EF4444" : accentA}
                  strokeWidth={11}
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div
                style={{
                  position: "absolute",
                  fontFamily: MONO,
                  fontSize: revealed ? 42 : 54,
                  fontWeight: 900,
                  color: revealed ? "#22C55E" : countNum === 1 ? "#EF4444" : accentA,
                  transform: `scale(${countPop})`,
                }}
              >
                {revealed ? "🎉" : countNum}
              </div>
            </div>
          </div>

          {/* 2-3 个卡通选项卡片 */}
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`, gap: 20 }}>
            {options.map((opt, oi) => {
              const isAnswer = oi === ansIdx;
              const optSp = spring({ frame: beatFrame - oi * 4, fps, config: { damping: 12, stiffness: 140 } });
              const bg = revealed
                ? isAnswer
                  ? "rgba(34, 197, 94, 0.22)"
                  : "rgba(148, 163, 184, 0.08)"
                : spec.highlightFill;
              const borderCol = revealed
                ? isAnswer
                  ? "#22C55E"
                  : "rgba(148, 163, 184, 0.22)"
                : accentA;
              return (
                <div
                  key={oi}
                  style={{
                    padding: "22px 24px",
                    borderRadius: cardRadius + 4,
                    background: bg,
                    border: `3px solid ${borderCol}`,
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    opacity: optSp * (revealed && !isAnswer ? 0.48 : 1),
                    transform: `scale(${revealed && isAnswer ? 1.04 : 1})`,
                    boxShadow: revealed && isAnswer ? "0 12px 28px rgba(34,197,94,0.32)" : "none",
                  }}
                >
                  <span
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: "50%",
                      background: revealed && isAnswer ? "#22C55E" : accentB,
                      color: "#FFF",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: MONO,
                      fontSize: 24,
                      fontWeight: 900,
                      flexShrink: 0,
                    }}
                  >
                    {revealed && isAnswer ? "✓" : optionLabels[oi]}
                  </span>
                  <span style={{ fontFamily: dispFont, fontSize: 32, fontWeight: 800, color: cardTextInk }}>
                    {opt}
                  </span>
                </div>
              );
            })}
          </div>

          {/* 倒计时结束揭晓条 */}
          <div style={{ minHeight: 54, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {revealed ? (
              <div
                style={{
                  padding: "10px 28px",
                  borderRadius: 999,
                  background: "linear-gradient(90deg, #16A34A, #22C55E)",
                  color: "#FFFFFF",
                  fontFamily: bodyFont,
                  fontSize: 26,
                  fontWeight: 900,
                  transform: `scale(${Math.max(0.5, countPop)})`,
                  boxShadow: "0 10px 24px rgba(22,163,74,0.35)",
                }}
              >
                🎉 正确答案是 {optionLabels[ansIdx]}！{card.answerExplain ? ` ${card.answerExplain}` : ""}
              </div>
            ) : (
              <div style={{ fontFamily: bodyFont, fontSize: 24, fontWeight: 700, color: cardTextMuted }}>
                ⏳ 倒计时 {countNum} 秒，快大声说出你的答案吧！
              </div>
            )}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // 15. 章节黑幕/风格落幕片名卡
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: spec.isLight ? "rgba(255,250,242,0.88)" : "rgba(10, 8, 9, 0.88)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        opacity: sp,
      }}
    >
      {card.series && <div style={{ fontFamily: bodyFont, fontSize: 28, fontWeight: 700, color: muted, letterSpacing: 10, marginBottom: 18 }}>{card.series}</div>}
      <div style={{ width: 96, height: 5, background: accentB, marginBottom: 28 }} />
      <div style={{ fontFamily: dispFont, fontSize: card.title.length > 7 ? 84 : 108, fontWeight: 900, color: accentA, letterSpacing: 10, textShadow: spec.id === "variety" ? varietyOutline : "none", transform: `scale(${0.92 + 0.08 * sp})` }}>
        {card.title}
      </div>
      {card.subtitle && <div style={{ fontFamily: bodyFont, fontSize: 28, fontWeight: 600, color: ink, opacity: 0.82, letterSpacing: 5, marginTop: 26 }}>{card.subtitle}</div>}
    </div>
  );
};

// ═════════════════════════════ Main Scene Component ═════════════════════════════

export const StoryStageScene: React.FC<{
  props: StoryStageProps;
  beats: ComputedBeatRange[];
  durationInFrames: number;
  vibeStyle?: VibeStyleId;
  subject?: K12Subject;
  showCompanion?: boolean;
  sceneIndex?: number;
  topic?: string;
  showCaptions?: boolean;
}> = ({
  props,
  beats,
  durationInFrames,
  vibeStyle = "gufeng",
  subject,
  showCompanion = true,
  sceneIndex = 0,
  topic = "",
  showCaptions = true,
}) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const spec = resolveVibeStyle(vibeStyle);
  const frame = spec.steppedFps
    ? Math.floor(rawFrame / Math.max(1, Math.round(fps / spec.steppedFps))) * Math.round(fps / spec.steppedFps)
    : rawFrame;

  let curIdx = beats.findIndex((b) => rawFrame >= b.localStart && rawFrame < b.localEnd);
  if (curIdx < 0) curIdx = rawFrame < (beats[0]?.localStart ?? 0) ? 0 : Math.max(0, beats.length - 1);
  const cur = beats[curIdx];
  const beatFrame = cur ? Math.max(0, rawFrame - cur.localStart) : 0;
  const beatDur = cur ? Math.max(1, cur.localEnd - cur.localStart) : 90;
  const karaokeProgress = Math.max(0, Math.min(1, beatFrame / (beatDur * 0.92)));
  const captionTokens = deriveWordTimings(cur?.beat.narration || "", cur?.beat.wordTimings);

  let activeCard: StoryBeatVisual | null = null;
  let cardStartFrame = 0;
  let cardDurFrames = beatDur;
  for (let i = curIdx; i >= 0; i--) {
    const c = beats[i]?.beat.action?.storyCard;
    if (c) {
      activeCard = c;
      cardStartFrame = beats[i].localStart;
      cardDurFrames = Math.max(1, beats[i].localEnd - beats[i].localStart);
      break;
    }
  }
  const cardLocalFrame = Math.max(0, rawFrame - cardStartFrame);

  const isStorybookHero = Boolean(props.storybookArt && props.imageUrl);
  const kenBurnsScale = interpolate(rawFrame, [0, Math.max(60, durationInFrames)], [1.0, 1.09], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const kenBurnsPanX = interpolate(rawFrame, [0, Math.max(60, durationInFrames)], [-14, 14], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const autoBlur =
    !isStorybookHero &&
    (Boolean(cur?.beat.action?.blurBg) ||
      activeCard?.kind === "dilemma" ||
      activeCard?.kind === "hockey-curve" ||
      activeCard?.kind === "morph-word" ||
      activeCard?.kind === "tech-card");

  const fadeIn = interpolate(rawFrame, [0, 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const fadeOut = interpolate(rawFrame, [durationInFrames - 10, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const captionText = cur?.beat.narration || "";
  const citation = cur?.beat.action?.citation || "";
  const useGufengSilhouette = vibeStyle === "gufeng" || vibeStyle === "obsidian-gold";
  const isRpgBox = vibeStyle === "rpg";

  // 根据科目和当前拍卡片自动联动陪伴小主角的情绪与台词气泡
  const resolvedSubject: K12Subject =
    subject || spec.subject || "chinese";
  let companionMood: CompanionMood = "happy";
  let companionHint = "";
  if (activeCard?.kind === "quiz-countdown") {
    const revFrame = Math.max(45, Math.round(cardDurFrames * 0.62));
    if (cardLocalFrame >= revFrame) {
      companionMood = "excited";
      companionHint = "答对啦！";
    } else {
      companionMood = "thinking";
      companionHint = "猜猜看？";
    }
  } else if (activeCard?.kind === "dilemma") {
    companionMood = "thinking";
    companionHint = "选哪一个？";
  } else if (activeCard?.kind === "poem-recite" || activeCard?.kind === "phonics-blend") {
    companionMood = "reading";
    companionHint = activeCard.kind === "phonics-blend" ? "大声跟读！" : "一起朗诵！";
  } else if (activeCard?.kind === "visual-counter") {
    companionMood = "curious";
    companionHint = "仔细数一数！";
  } else if (activeCard?.kind === "counter-stamp" || activeCard?.kind === "math-lab") {
    companionMood = "excited";
    companionHint = "太厉害了！";
  }

  return (
    <AbsoluteFill style={{ backgroundColor: spec.bg, opacity: Math.min(fadeIn, fadeOut) }}>
      {isStorybookHero ? (
        <AbsoluteFill style={{ overflow: "hidden" }}>
          <Img
            src={props.imageUrl!}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${kenBurnsScale}) translateX(${kenBurnsPanX}px)`,
              filter: "saturate(1.06) contrast(1.03)",
            }}
          />
          {/* 精品绘本模式：保留中央完整插画清晰度，仅在上下缘轻压阅读暗角 */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(180deg, rgba(10,12,20,0.42) 0%, rgba(10,12,20,0.08) 28%, rgba(10,12,20,0.12) 68%, rgba(10,12,20,0.72) 100%)",
            }}
          />
          <div
            style={{
              position: "absolute",
              right: 52,
              top: 40,
              padding: "6px 14px",
              borderRadius: 999,
              background: "rgba(15,23,42,0.62)",
              border: "1px solid rgba(251,191,36,0.5)",
              color: "#FDE68A",
              fontFamily: spec.bodyFont,
              fontSize: 18,
              fontWeight: 800,
              letterSpacing: 1,
            }}
          >
            🎨 精品绘本插画
          </div>
        </AbsoluteFill>
      ) : useGufengSilhouette ? (
        <SilhouetteWorld
          world={props.world || "gate-crowd"}
          frame={frame}
          blur={autoBlur}
          dim={activeCard ? 0.28 : 0}
          imageUrl={props.imageUrl}
          propLabel={props.propLabel}
        />
      ) : (
        <AbsoluteFill style={{ filter: autoBlur ? "blur(3px)" : undefined }}>
          <VibeBackdrop styleId={vibeStyle} sceneIndex={sceneIndex} topic={topic} />
          {props.imageUrl && (
            <Img
              src={props.imageUrl}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                opacity: 0.22,
                filter: spec.imgFilter,
                transform: `scale(${1 + (frame / 1400) * 0.05})`,
              }}
            />
          )}
        </AbsoluteFill>
      )}

      {/* 左上角章节角标 */}
      {props.chapterTag && activeCard?.kind !== "bumper" && (
        <div
          style={{
            position: "absolute",
            left: 56,
            top: vibeStyle === "pixel" || vibeStyle === "rpg" ? 84 : 44,
            fontFamily: MONO,
            fontSize: 21,
            fontWeight: 800,
            color: isStorybookHero ? "#FEF08A" : spec.accent2,
            textShadow: isStorybookHero ? "0 2px 10px rgba(0,0,0,0.85)" : "none",
            letterSpacing: 3,
            opacity: 0.94,
          }}
        >
          {props.chapterTag}
        </div>
      )}

      {/* 当前拍高密度视觉叙事组件（精品绘本模式下，非交互类 story-picture 轻量化为底部浮标，让全屏插画真正当主角！） */}
      {activeCard &&
        (isStorybookHero && activeCard.kind === "story-picture" ? (
          <div
            style={{
              position: "absolute",
              left: 72,
              bottom: 165,
              maxWidth: 920,
              padding: "18px 28px",
              borderRadius: 18,
              background: "rgba(12, 16, 28, 0.72)",
              border: "1.5px solid rgba(251, 191, 36, 0.45)",
              backdropFilter: "blur(8px)",
              opacity: prog(cardLocalFrame, 0, 14),
            }}
          >
            {activeCard.kicker && (
              <div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 800, color: "#FDE68A", letterSpacing: 2 }}>
                {activeCard.kicker}
              </div>
            )}
            <div style={{ fontFamily: spec.displayFont, fontSize: 44, fontWeight: 900, color: "#FFFFFF", marginTop: 4 }}>
              {activeCard.headline}
            </div>
            {activeCard.caption && (
              <div style={{ fontFamily: spec.bodyFont, fontSize: 24, fontWeight: 600, color: "rgba(241,245,249,0.92)", marginTop: 6 }}>
                {activeCard.caption}
              </div>
            )}
          </div>
        ) : (
          <StoryBeatOverlay
            card={activeCard}
            beatFrame={cardLocalFrame}
            beatDur={cardDurFrames}
            fps={fps}
            spec={spec}
            globalFrame={frame}
          />
        ))}

      {/* 右下角分科陪伴式矢量小主角（语文墨墨 / 数学算算 / 英语Bubu） */}
      {showCompanion && activeCard?.kind !== "bumper" && (
        <CompanionHost
          subject={resolvedSubject}
          mood={companionMood}
          frame={frame}
          styleId={vibeStyle}
          speechHint={companionHint}
        />
      )}

      {/* 底部词级卡拉 OK 同步字幕 + 文献/知识点出处脚标（RPG 风格呈现深蓝白边冒险对话框） */}
      {showCaptions && captionText && (
        <div
          style={{
            position: "absolute",
            left: isRpgBox ? 110 : 120,
            right: isRpgBox ? 110 : 120,
            bottom: citation ? 46 : 40,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 8,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              width: isRpgBox ? "100%" : undefined,
              padding: isRpgBox ? "18px 34px" : "10px 28px",
              borderRadius: isRpgBox || vibeStyle === "pixel" ? 6 : vibeStyle === "clay" ? 22 : 10,
              background: isRpgBox
                ? "rgba(20, 26, 70, 0.96)"
                : spec.isLight
                  ? "rgba(25, 22, 18, 0.84)"
                  : "rgba(10, 8, 7, 0.82)",
              border: isRpgBox ? "4px solid #F4F4F4" : vibeStyle === "clay" ? "3px solid #F6A6C1" : "none",
              color: "#FFFFFF",
              fontFamily: spec.bodyFont,
              fontSize: 34,
              fontWeight: 700,
              letterSpacing: 2,
              lineHeight: 1.38,
              textAlign: isRpgBox ? "left" : "center",
              opacity: prog(beatFrame, 0, 8),
            }}
          >
            {captionTokens.map((tok, ti) => {
              const isCurrent = karaokeProgress >= tok.startRatio && karaokeProgress <= tok.endRatio;
              const isSpoken = karaokeProgress > tok.endRatio;
              return (
                <span
                  key={ti}
                  style={{
                    color: isCurrent ? "#FFE066" : isSpoken ? "#FFFFFF" : "rgba(255,255,255,0.68)",
                    textShadow: isCurrent ? "0 0 14px rgba(255, 224, 102, 0.65)" : "none",
                  }}
                >
                  {tok.text}
                </span>
              );
            })}
            {isRpgBox && (
              <span style={{ float: "right", color: "#FFD84A", opacity: Math.floor(rawFrame / 10) % 2 === 0 ? 1 : 0.2 }}>
                ▼
              </span>
            )}
          </div>
          {citation && (
            <div
              style={{
                fontFamily: SERIF,
                fontSize: 17,
                fontWeight: 600,
                color: spec.isLight ? "rgba(35,30,26,0.72)" : "rgba(235, 220, 194, 0.78)",
                letterSpacing: 1,
                textAlign: "center",
              }}
            >
              {citation}
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};
