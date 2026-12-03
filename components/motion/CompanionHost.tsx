"use client";

import React from "react";
import type { K12Subject, VibeStyleId } from "./types";

export type CompanionMood = "happy" | "thinking" | "excited" | "reading" | "curious";

export interface CompanionHostProps {
  subject: K12Subject;
  mood: CompanionMood;
  frame: number;
  styleId: VibeStyleId;
  speechHint?: string;
}

const HOST_META: Record<K12Subject, { name: string; tag: string; badgeBg: string; badgeInk: string }> = {
  chinese: { name: "小书童·墨墨", tag: "语文小伙伴", badgeBg: "rgba(180, 58, 46, 0.92)", badgeInk: "#FFF9EC" },
  math: { name: "小勇者·算算", tag: "数学小伙伴", badgeBg: "rgba(37, 99, 235, 0.92)", badgeInk: "#FFFFFF" },
  english: { name: "黏土熊·Bubu", tag: "英语小伙伴", badgeBg: "rgba(236, 72, 153, 0.92)", badgeInk: "#FFFFFF" },
};

export const CompanionHost: React.FC<CompanionHostProps> = ({
  subject,
  mood,
  frame,
  styleId,
  speechHint,
}) => {
  const meta = HOST_META[subject] || HOST_META.chinese;
  const blink = Math.floor(frame / 4) % 21 === 0;
  const nod = Math.sin(frame / 11) * (mood === "excited" ? 5 : 2.5);
  const hop = mood === "excited" ? -Math.abs(Math.sin(frame / 5.5)) * 11 : Math.sin(frame / 14) * 3;
  const armWave = Math.sin(frame / 7) * (mood === "excited" || mood === "reading" ? 14 : 5);
  const tilt = mood === "thinking" ? -6 + Math.sin(frame / 16) * 2 : mood === "curious" ? 5 : 0;
  const isPixel = styleId === "pixel" || styleId === "rpg";
  const sw = isPixel ? 3.8 : 2.8;
  const outline = isPixel ? "#0B0A16" : "#282019";

  const bubbleText =
    speechHint ||
    (mood === "thinking"
      ? "猜猜看？"
      : mood === "excited"
        ? "太棒啦！"
        : mood === "reading"
          ? "跟我读！"
          : mood === "curious"
            ? "看重点！"
            : "");

  return (
    <div
      style={{
        position: "absolute",
        right: 34,
        bottom: 132,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        pointerEvents: "none",
        zIndex: 25,
      }}
    >
      {/* 迷你情绪/指点气泡 */}
      {bubbleText && (
        <div
          style={{
            marginBottom: 4,
            padding: "5px 14px",
            borderRadius: isPixel ? 6 : 999,
            background: meta.badgeBg,
            color: meta.badgeInk,
            fontSize: 18,
            fontWeight: 800,
            letterSpacing: 1,
            boxShadow: "0 6px 16px rgba(0,0,0,0.28)",
            border: "2px solid rgba(255,255,255,0.65)",
            transform: `translateY(${Math.sin(frame / 8) * 2.5}px)`,
            whiteSpace: "nowrap",
          }}
        >
          {mood === "thinking" ? "🤔 " : mood === "excited" ? "🎉 " : mood === "reading" ? "🗣️ " : "✨ "}
          {bubbleText}
        </div>
      )}

      {/* 陪伴角色 SVG */}
      <svg
        width={154}
        height={162}
        viewBox="0 0 150 160"
        style={{
          overflow: "visible",
          filter: "drop-shadow(0 10px 18px rgba(0,0,0,0.32))",
        }}
      >
        {/* 底部柔和影子 */}
        <ellipse cx={75} cy={148} rx={36} ry={7} fill="rgba(0,0,0,0.22)" />

        {/* 📖 语文：古风小书童「墨墨」 */}
        {subject === "chinese" && (
          <g transform={`translate(0 ${hop})`}>
            {/* 汉服小袍 */}
            <path d="M 44 142 L 52 96 L 98 96 L 106 142 Z" fill="#3B8F7C" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
            {/* 交领白襟与金色腰带 */}
            <path d="M 60 96 L 75 118 L 90 96" fill="#FAF3E0" stroke={outline} strokeWidth={sw * 0.8} />
            <rect x={49} y={118} width={52} height={8} rx={3} fill="#D94A2B" stroke={outline} strokeWidth={2} />
            <circle cx={75} cy={122} r={4.5} fill="#F3BA4B" />

            {/* 左手（捧书/举牌） */}
            <g transform={`translate(46 106) rotate(${-armWave})`}>
              <ellipse cx={-6} cy={8} rx={8} ry={6} fill="#FDE6C4" stroke={outline} strokeWidth={sw * 0.8} />
              {mood === "reading" || mood === "curious" ? (
                <rect x={-18} y={-8} width={16} height={22} rx={3} fill="#FEF3C7" stroke="#92400E" strokeWidth={2.2} />
              ) : null}
            </g>
            {/* 右手（挥小毛笔/欢呼） */}
            <g transform={`translate(104 106) rotate(${mood === "excited" ? -42 + armWave : armWave})`}>
              <ellipse cx={6} cy={6} rx={8} ry={6} fill="#FDE6C4" stroke={outline} strokeWidth={sw * 0.8} />
              <line x1={8} y1={4} x2={16} y2={-18} stroke="#78350F" strokeWidth={3.5} strokeLinecap="round" />
              <path d="M 14 -18 Q 18 -26 22 -18 Z" fill="#1E293B" />
            </g>

            {/* 脑袋 + 双髻 */}
            <g transform={`translate(0 ${nod * 0.4}) rotate(${tilt} 75 68)`}>
              {/* 左右小发髻 + 红头绳 */}
              <circle cx={43} cy={40} r={13} fill="#1E1B18" stroke={outline} strokeWidth={sw * 0.85} />
              <circle cx={107} cy={40} r={13} fill="#1E1B18" stroke={outline} strokeWidth={sw * 0.85} />
              <path d="M 38 48 L 49 48" stroke="#D94A2B" strokeWidth={4} strokeLinecap="round" />
              <path d="M 101 48 L 112 48" stroke="#D94A2B" strokeWidth={4} strokeLinecap="round" />
              {/* 圆脸 */}
              <circle cx={75} cy={66} r={30} fill="#FDE6C4" stroke={outline} strokeWidth={sw} />
              {/* 齐刘海 */}
              <path d="M 46 60 Q 52 34 75 35 Q 98 34 104 60 Q 90 48 75 50 Q 60 48 46 60 Z" fill="#1E1B18" />
              {/* 眉眼 */}
              {blink ? (
                <>
                  <path d="M 59 67 Q 63 63 67 67" fill="none" stroke={outline} strokeWidth={2.8} strokeLinecap="round" />
                  <path d="M 83 67 Q 87 63 91 67" fill="none" stroke={outline} strokeWidth={2.8} strokeLinecap="round" />
                </>
              ) : (
                <>
                  <circle cx={63} cy={67} r={4} fill={outline} />
                  <circle cx={87} cy={67} r={4} fill={outline} />
                  <circle cx={64.3} cy={65.5} r={1.4} fill="#FFF" />
                  <circle cx={88.3} cy={65.5} r={1.4} fill="#FFF" />
                </>
              )}
              {/* 腮红与嘴巴 */}
              <circle cx={53} cy={74} r={5} fill="#FCA5A5" opacity={0.65} />
              <circle cx={97} cy={74} r={5} fill="#FCA5A5" opacity={0.65} />
              {mood === "excited" ? (
                <path d="M 67 78 Q 75 88 83 78 Z" fill="#EF4444" stroke={outline} strokeWidth={2} />
              ) : mood === "thinking" ? (
                <circle cx={77} cy={80} r={3.2} fill="none" stroke={outline} strokeWidth={2.3} />
              ) : (
                <path d="M 68 78 Q 75 84 82 78" fill="none" stroke={outline} strokeWidth={2.6} strokeLinecap="round" />
              )}
            </g>
          </g>
        )}

        {/* 🔢 数学：星盔小勇者小兔「算算」 */}
        {subject === "math" && (
          <g transform={`translate(0 ${hop})`}>
            {/* 红色小披风 */}
            <path d="M 48 100 L 32 138 L 118 138 L 102 100 Z" fill="#EF4444" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
            {/* 蓝金铠甲身体 */}
            <rect x={52} y={96} width={46} height={44} rx={14} fill="#3B82F6" stroke={outline} strokeWidth={sw} />
            <polygon points="75,104 79,113 88,114 81,120 83,129 75,124 67,129 69,120 62,114 71,113" fill="#FACC15" />

            {/* 右手星星魔法棒 */}
            <g transform={`translate(100 108) rotate(${mood === "excited" ? -48 + armWave : armWave})`}>
              <line x1={4} y1={10} x2={18} y2={-18} stroke="#92400E" strokeWidth={4} strokeLinecap="round" />
              <polygon points="18,-30 21,-21 30,-20 23,-14 25,-5 18,-10 11,-5 13,-14 6,-20 15,-21" fill="#FDE047" stroke={outline} strokeWidth={1.8} />
            </g>

            {/* 兔耳与脑袋 */}
            <g transform={`translate(0 ${nod * 0.4}) rotate(${tilt} 75 68)`}>
              <ellipse cx={58} cy={22} rx={8} ry={20} fill="#FFFFFF" stroke={outline} strokeWidth={sw} />
              <ellipse cx={58} cy={23} rx={3.8} ry={13} fill="#FBCFE8" />
              <ellipse cx={92} cy={22} rx={8} ry={20} fill="#FFFFFF" stroke={outline} strokeWidth={sw} />
              <ellipse cx={92} cy={23} rx={3.8} ry={13} fill="#FBCFE8" />
              <ellipse cx={75} cy={66} rx={31} ry={27} fill="#FFFFFF" stroke={outline} strokeWidth={sw} />
              {/* 勇者蓝头带 */}
              <path d="M 46 54 Q 75 44 104 54 L 102 45 Q 75 35 48 45 Z" fill="#2563EB" stroke={outline} strokeWidth={2.2} />
              <circle cx={75} cy={46} r={5} fill="#FACC15" />
              {/* 眼睛 */}
              {blink ? (
                <>
                  <path d="M 59 66 Q 63 62 67 66" fill="none" stroke={outline} strokeWidth={2.8} strokeLinecap="round" />
                  <path d="M 83 66 Q 87 62 91 66" fill="none" stroke={outline} strokeWidth={2.8} strokeLinecap="round" />
                </>
              ) : (
                <>
                  <circle cx={63} cy={66} r={4.2} fill={outline} />
                  <circle cx={87} cy={66} r={4.2} fill={outline} />
                  <circle cx={64.4} cy={64.4} r={1.5} fill="#FFF" />
                  <circle cx={88.4} cy={64.4} r={1.5} fill="#FFF" />
                </>
              )}
              <polygon points="72,72 78,72 75,76" fill="#FB7185" />
              <path d="M 68 79 Q 72 83 75 78 Q 78 83 82 79" fill="none" stroke={outline} strokeWidth={2.4} strokeLinecap="round" />
              <circle cx={52} cy={73} r={5} fill="#F9A8D4" opacity={0.65} />
              <circle cx={98} cy={73} r={5} fill="#F9A8D4" opacity={0.65} />
            </g>
          </g>
        )}

        {/* 🔤 英语：黏土小熊「Bubu」 */}
        {subject === "english" && (
          <g transform={`translate(0 ${hop})`}>
            {/* 软萌圆身体 */}
            <ellipse cx={75} cy={118} rx={30} ry={26} fill="#D99B66" stroke={outline} strokeWidth={sw} />
            <ellipse cx={75} cy={120} rx={18} ry={16} fill="#FBE5C8" />
            {/* 粉色蝴蝶结 */}
            <polygon points="75,97 61,90 61,104" fill="#EC4899" stroke={outline} strokeWidth={2} />
            <polygon points="75,97 89,90 89,104" fill="#EC4899" stroke={outline} strokeWidth={2} />
            <circle cx={75} cy={97} r={4.5} fill="#FDE047" stroke={outline} strokeWidth={1.8} />

            {/* 右手举可爱小话筒 */}
            <g transform={`translate(104 106) rotate(${mood === "reading" || mood === "excited" ? -28 + armWave : armWave})`}>
              <ellipse cx={4} cy={6} rx={9} ry={7} fill="#D99B66" stroke={outline} strokeWidth={sw * 0.85} />
              <line x1={8} y1={4} x2={16} y2={-12} stroke="#475569" strokeWidth={4} strokeLinecap="round" />
              <circle cx={19} cy={-16} r={7.5} fill="#38BDF8" stroke={outline} strokeWidth={2.2} />
            </g>

            {/* 熊耳与圆脑袋 */}
            <g transform={`translate(0 ${nod * 0.4}) rotate(${tilt} 75 66)`}>
              <circle cx={48} cy={40} r={13} fill="#D99B66" stroke={outline} strokeWidth={sw} />
              <circle cx={48} cy={40} r={6.5} fill="#FBE5C8" />
              <circle cx={102} cy={40} r={13} fill="#D99B66" stroke={outline} strokeWidth={sw} />
              <circle cx={102} cy={40} r={6.5} fill="#FBE5C8" />
              <circle cx={75} cy={66} r={31} fill="#D99B66" stroke={outline} strokeWidth={sw} />
              {/* 黏土高光 */}
              <ellipse cx={62} cy={46} rx={10} ry={4.5} fill="#FFF" opacity={0.42} />
              {/* 奶油吻部 */}
              <ellipse cx={75} cy={74} rx={14} ry={11} fill="#FBE5C8" />
              <ellipse cx={75} cy={70} rx={5.5} ry={3.8} fill="#3B2314" />
              {/* 眼睛 */}
              {blink ? (
                <>
                  <path d="M 58 62 Q 62 58 66 62" fill="none" stroke={outline} strokeWidth={2.8} strokeLinecap="round" />
                  <path d="M 84 62 Q 88 58 92 62" fill="none" stroke={outline} strokeWidth={2.8} strokeLinecap="round" />
                </>
              ) : (
                <>
                  <circle cx={62} cy={62} r={4.2} fill={outline} />
                  <circle cx={88} cy={62} r={4.2} fill={outline} />
                  <circle cx={63.3} cy={60.6} r={1.5} fill="#FFF" />
                  <circle cx={89.3} cy={60.6} r={1.5} fill="#FFF" />
                </>
              )}
              <path d="M 69 77 Q 75 83 81 77" fill="none" stroke="#3B2314" strokeWidth={2.4} strokeLinecap="round" />
              <circle cx={52} cy={70} r={5.5} fill="#FDA4AF" opacity={0.68} />
              <circle cx={98} cy={70} r={5.5} fill="#FDA4AF" opacity={0.68} />
            </g>
          </g>
        )}

        {/* 情绪特效小星星 / 问号 */}
        {mood === "excited" && (
          <g fill="#FDE047" opacity={0.65 + 0.35 * Math.sin(frame / 4)}>
            <polygon points="20,42 23,49 30,50 25,55 26,62 20,58 14,62 15,55 10,50 17,49" />
            <polygon points="132,34 134,39 140,40 135,44 137,49 132,46 127,49 129,44 124,40 130,39" />
          </g>
        )}
        {mood === "thinking" && (
          <text
            x={124}
            y={36 + Math.sin(frame / 8) * 3}
            fontSize={28}
            fontWeight={900}
            fill="#FACC15"
            stroke={outline}
            strokeWidth={1.2}
          >
            ?
          </text>
        )}
      </svg>

      {/* 小主角名牌 */}
      <div
        style={{
          marginTop: -6,
          padding: "2px 10px",
          borderRadius: 999,
          background: "rgba(15, 23, 42, 0.78)",
          color: "#F8FAFC",
          fontSize: 13,
          fontWeight: 700,
          border: "1px solid rgba(255,255,255,0.22)",
          letterSpacing: 0.6,
        }}
      >
        {meta.name}
      </div>
    </div>
  );
};
