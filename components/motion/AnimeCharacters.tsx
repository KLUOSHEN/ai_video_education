"use client";

import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { AnimeEmotion, AnimeSpeaker, WordTiming } from "./types";

const INK = "#181828";

/**
 * 根据微软 WordBoundary 词级时间戳（或默认音节节拍）计算当前帧角色张嘴程度 [0..1]。
 * 真正实现“念到哪几个字嘴巴就张开，停顿处自然合拢”的动漫口型同步！
 */
function computeMouthOpen(
  isSpeaking: boolean,
  beatFrame: number,
  beatProgress: number,
  wordTimings?: WordTiming[],
): number {
  if (!isSpeaking) return 0;
  if (wordTimings && wordTimings.length > 0) {
    const activeWord = wordTimings.find(
      (w) => beatProgress >= w.startRatio && beatProgress <= w.endRatio,
    );
    if (!activeWord) return 0.05;
    const span = Math.max(0.01, activeWord.endRatio - activeWord.startRatio);
    const localP = (beatProgress - activeWord.startRatio) / span;
    // 在每个词内部做自然开合波峰
    return Math.max(0.15, Math.sin(localP * Math.PI) * 0.95);
  }
  // 无 VTT 时的自然中文音节开合节奏（句末 10% 合嘴呼吸）
  if (beatProgress > 0.9) return 0;
  const wave = Math.abs(Math.sin(beatFrame * 0.52)) * 0.72 + Math.abs(Math.sin(beatFrame * 0.23)) * 0.28;
  return wave;
}

/** 角色头顶漂浮的漫画情绪符（? / ! / 💡 / ✨ / 💦） */
const EmotionEmblem: React.FC<{
  emotion: AnimeEmotion;
  beatFrame: number;
  side: "left" | "right";
}> = ({ emotion, beatFrame, side }) => {
  const { fps } = useVideoConfig();
  const pop = spring({ frame: beatFrame, fps, config: { damping: 12, stiffness: 180 } });
  const bob = Math.sin(beatFrame * 0.22) * 6;
  const ox = side === "left" ? 245 : 75;

  if (emotion === "confused") {
    return (
      <g transform={`translate(${ox}, ${52 + bob}) scale(${pop})`}>
        <circle r="30" fill="#FEF3C7" stroke={INK} strokeWidth="4" />
        <text
          x="0"
          y="13"
          textAnchor="middle"
          fontSize="40"
          fontWeight="900"
          fill="#D97706"
          fontFamily="var(--font-tight)"
        >
          ?
        </text>
      </g>
    );
  }
  if (emotion === "shocked") {
    const shake = Math.sin(beatFrame * 1.4) * 3;
    return (
      <g transform={`translate(${ox + shake}, ${48 + bob}) scale(${pop * 1.12})`}>
        <polygon
          points="0,-36 10,-12 36,-14 16,6 28,32 0,16 -28,32 -16,6 -36,-14 -10,-12"
          fill="#FEE2E2"
          stroke={INK}
          strokeWidth="3.5"
        />
        <text
          x="0"
          y="12"
          textAnchor="middle"
          fontSize="38"
          fontWeight="900"
          fill="#E11D48"
          fontFamily="var(--font-tight)"
        >
          !
        </text>
      </g>
    );
  }
  if (emotion === "eureka") {
    const glow = 0.7 + Math.sin(beatFrame * 0.35) * 0.3;
    return (
      <g transform={`translate(${ox}, ${44 + bob}) scale(${pop * 1.08})`}>
        <circle r="38" fill="#FDE047" opacity={0.28 * glow} />
        <circle cx="0" cy="-4" r="22" fill="#FEF08A" stroke={INK} strokeWidth="3.8" />
        <rect x="-10" y="16" width="20" height="10" rx="3" fill="#94A3B8" stroke={INK} strokeWidth="3" />
        <path d="M -7 -4 Q 0 -14 7 -4" fill="none" stroke="#EA580C" strokeWidth="3.2" strokeLinecap="round" />
        {/* 发光射线 */}
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
          <line
            key={deg}
            x1="0"
            y1="-30"
            x2="0"
            y2="-40"
            stroke="#FACC15"
            strokeWidth="3.5"
            strokeLinecap="round"
            transform={`rotate(${deg})`}
          />
        ))}
      </g>
    );
  }
  if (emotion === "thinking") {
    return (
      <g transform={`translate(${ox}, ${58 + bob * 0.6}) scale(${pop})`}>
        <circle cx="-18" cy="22" r="6" fill="#FFFFFF" stroke={INK} strokeWidth="3" />
        <circle cx="-6" cy="8" r="10" fill="#FFFFFF" stroke={INK} strokeWidth="3" />
        <ellipse cx="14" cy="-12" rx="28" ry="18" fill="#FFFFFF" stroke={INK} strokeWidth="3.5" />
        <circle cx="4" cy="-12" r="3.5" fill="#64748B" />
        <circle cx="14" cy="-12" r="3.5" fill="#64748B" />
        <circle cx="24" cy="-12" r="3.5" fill="#64748B" />
      </g>
    );
  }
  if (emotion === "proud") {
    return (
      <g transform={`translate(${ox}, ${52 + bob}) scale(${pop})`}>
        <path
          d="M 0 -28 L 7 -8 L 28 -8 L 11 5 L 18 26 L 0 13 L -18 26 L -11 5 L -28 -8 L -7 -8 Z"
          fill="#FDE047"
          stroke={INK}
          strokeWidth="3.2"
        />
      </g>
    );
  }
  return null;
};

/** 公共动漫眼睛与嘴巴渲染（含眨眼、6 种情绪与实时口型同步） */
const AnimeFace: React.FC<{
  emotion: AnimeEmotion;
  isBlinking: boolean;
  mouthOpen: number;
  eyeColor: string;
  eyeHighlight: string;
  isSenpai: boolean;
}> = ({ emotion, isBlinking, mouthOpen, eyeColor, eyeHighlight, isSenpai }) => {
  const renderEyes = () => {
    if (isBlinking && emotion !== "shocked") {
      return (
        <g stroke={INK} strokeWidth="4.2" strokeLinecap="round" fill="none">
          <path d="M 118 164 Q 134 172 150 164" />
          <path d="M 178 164 Q 194 172 210 164" />
        </g>
      );
    }
    if (emotion === "proud" || (emotion === "happy" && mouthOpen > 0.65 && isSenpai)) {
      // 弯弯笑眼 ^_^
      return (
        <g stroke={INK} strokeWidth="4.5" strokeLinecap="round" fill="none">
          <path d="M 118 168 Q 134 148 150 168" />
          <path d="M 178 168 Q 194 148 210 168" />
        </g>
      );
    }
    if (emotion === "shocked") {
      // 震惊缩瞳大白眼
      return (
        <g>
          <ellipse cx="134" cy="162" rx="19" ry="22" fill="#FFFFFF" stroke={INK} strokeWidth="4" />
          <ellipse cx="194" cy="162" rx="19" ry="22" fill="#FFFFFF" stroke={INK} strokeWidth="4" />
          <circle cx="134" cy="164" r="5.5" fill={INK} />
          <circle cx="194" cy="164" r="5.5" fill={INK} />
          <path d="M 114 134 L 150 140" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <path d="M 214 134 L 178 140" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        </g>
      );
    }
    if (emotion === "eureka") {
      // 闪亮星星眼 ✨
      return (
        <g>
          {[134, 194].map((cx) => (
            <g key={cx}>
              <ellipse cx={cx} cy="162" rx="17" ry="20" fill={eyeColor} stroke={INK} strokeWidth="3.8" />
              <path
                d={`M ${cx} 148 L ${cx + 4} 158 L ${cx + 13} 162 L ${cx + 4} 166 L ${cx} 176 L ${cx - 4} 166 L ${cx - 13} 162 L ${cx - 4} 158 Z`}
                fill="#FEF08A"
              />
            </g>
          ))}
        </g>
      );
    }
    // 标准高质感赛璐璐大眼（带双高光 + 上睫毛）
    const pupilShiftX = emotion === "thinking" ? 5 : 0;
    const pupilShiftY = emotion === "thinking" ? -4 : 0;
    return (
      <g>
        {[134, 194].map((cx) => (
          <g key={cx}>
            <ellipse cx={cx} cy="162" rx="16" ry="19" fill="#FFFFFF" stroke={INK} strokeWidth="3.5" />
            <ellipse
              cx={cx + pupilShiftX}
              cy={163 + pupilShiftY}
              rx="11.5"
              ry="14.5"
              fill={eyeColor}
            />
            <ellipse
              cx={cx + pupilShiftX}
              cy={169 + pupilShiftY}
              rx="8"
              ry="6"
              fill={eyeHighlight}
              opacity="0.7"
            />
            <circle cx={cx + pupilShiftX} cy={162 + pupilShiftY} r="5.5" fill={INK} />
            {/* 主/次动漫高光点 */}
            <circle cx={cx + pupilShiftX - 4.5} cy={155 + pupilShiftY} r="4.2" fill="#FFFFFF" />
            <circle cx={cx + pupilShiftX + 4.5} cy={169 + pupilShiftY} r="2.2" fill="#FFFFFF" />
            {/* 上眼线 */}
            <path
              d={`M ${cx - 18} 152 Q ${cx} 140 ${cx + 18} 152`}
              fill="none"
              stroke={INK}
              strokeWidth={isSenpai ? "5" : "4.2"}
              strokeLinecap="round"
            />
          </g>
        ))}
        {/* 眉毛根据情绪变化 */}
        {emotion === "confused" ? (
          <g stroke={INK} strokeWidth="3.8" strokeLinecap="round" fill="none">
            <path d="M 116 142 Q 134 134 148 144" />
            <path d="M 180 144 Q 194 134 212 142" />
          </g>
        ) : emotion === "thinking" ? (
          <g stroke={INK} strokeWidth="3.8" strokeLinecap="round" fill="none">
            <path d="M 118 136 Q 134 132 148 138" />
            <path d="M 180 132 Q 196 126 212 134" />
          </g>
        ) : (
          <g stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none">
            <path d="M 118 136 Q 134 130 148 136" />
            <path d="M 180 136 Q 194 130 210 136" />
          </g>
        )}
      </g>
    );
  };

  const renderMouth = () => {
    if (emotion === "shocked") {
      const h = 14 + mouthOpen * 10;
      return (
        <ellipse cx="164" cy="204" rx="13" ry={h} fill="#9F1239" stroke={INK} strokeWidth="3.8" />
      );
    }
    if (mouthOpen > 0.14) {
      const ry = 5 + mouthOpen * 13;
      const rx = 11 + mouthOpen * 5;
      return (
        <g>
          <ellipse cx="164" cy="202" rx={rx} ry={ry} fill="#9F1239" stroke={INK} strokeWidth="3.5" />
          {/* 动漫舌头色块 */}
          <ellipse cx="164" cy={202 + ry * 0.45} rx={rx * 0.65} ry={ry * 0.4} fill="#FB7185" />
        </g>
      );
    }
    if (emotion === "confused" || emotion === "thinking") {
      return (
        <path
          d="M 154 202 Q 160 198 164 202 Q 169 206 174 201"
          fill="none"
          stroke={INK}
          strokeWidth="3.8"
          strokeLinecap="round"
        />
      );
    }
    // 自然微笑
    return (
      <path
        d="M 152 198 Q 164 210 176 198"
        fill="none"
        stroke={INK}
        strokeWidth="4"
        strokeLinecap="round"
      />
    );
  };

  return (
    <g>
      {/* 赛璐璐红晕 */}
      <ellipse
        cx="116"
        cy="184"
        rx="12"
        ry="6.5"
        fill="#FDA4AF"
        opacity={emotion === "proud" || emotion === "happy" ? 0.65 : 0.35}
      />
      <ellipse
        cx="212"
        cy="184"
        rx="12"
        ry="6.5"
        fill="#FDA4AF"
        opacity={emotion === "proud" || emotion === "happy" ? 0.65 : 0.35}
      />
      {/* 震惊时额头蓝色动漫阴影 */}
      {emotion === "shocked" && (
        <rect x="96" y="102" width="136" height="44" rx="18" fill="#1E3A8A" opacity="0.28" />
      )}
      {renderEyes()}
      {/* 精致小鼻点 */}
      <circle cx="164" cy="182" r="2.2" fill="#D9A38A" />
      {renderMouth()}
    </g>
  );
};

export interface AnimeCharacterProps {
  role: AnimeSpeaker;
  name: string;
  emotion: AnimeEmotion;
  isSpeaking: boolean;
  beatFrame: number;
  beatProgress: number;
  wordTimings?: WordTiming[];
}

/**
 * 骨骼层级绑定动漫角色（骨盆/躯干 → 头颈 → 头发 → 左右手臂独立驱动）
 * 遵循 SenseNova character-and-creature-motion.md：呼吸、眨眼、弹性过冲、对口型。
 */
export const AnimeCharacter: React.FC<AnimeCharacterProps> = ({
  role,
  name,
  emotion,
  isSpeaking,
  beatFrame,
  beatProgress,
  wordTimings,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const isSenpai = role === "senpai";
  const breath = Math.sin((frame + (isSenpai ? 0 : 28)) * 0.085);
  const breathY = breath * 4;
  const hairSway = Math.sin((frame + (isSenpai ? 12 : 45)) * 0.07) * 4.5;

  // 自然周期眨眼（两人错开相位，避免机械同步）
  const blinkCycle = (frame + (isSenpai ? 17 : 63)) % 108;
  const isBlinking = blinkCycle >= 102 && blinkCycle <= 106;

  // 说话或情绪切变时的动漫弹性跳动（Anticipation -> Overshoot -> Settle）
  const speakBounce = isSpeaking
    ? spring({ frame: beatFrame, fps, config: { damping: 11, stiffness: 160 } })
    : 0;
  const jumpY =
    emotion === "eureka" || emotion === "shocked"
      ? interpolate(speakBounce, [0, 0.5, 1], [14, -18, 0])
      : isSpeaking
        ? interpolate(speakBounce, [0, 1], [10, 0])
        : 0;

  const headTilt =
    emotion === "confused"
      ? isSenpai
        ? -8
        : 9
      : emotion === "thinking"
        ? isSenpai
          ? 6
          : -6
        : emotion === "proud"
          ? isSenpai
            ? -5
            : 5
          : breath * 1.4;

  // 手臂根据情绪与说话姿态自然摆动
  const speakGesture = isSpeaking ? Math.sin(beatFrame * 0.28) * 9 : 0;
  const leftArmDeg =
    emotion === "shocked"
      ? -52
      : emotion === "eureka"
        ? -45
        : emotion === "thinking"
          ? -24
          : isSpeaking && isSenpai
            ? -36 + speakGesture
            : 8 + breath * 3;
  const rightArmDeg =
    emotion === "shocked"
      ? 52
      : emotion === "eureka"
        ? 42
        : emotion === "confused"
          ? 28
          : isSpeaking && !isSenpai
            ? 34 - speakGesture
            : -8 - breath * 3;

  const mouthOpen = computeMouthOpen(isSpeaking, beatFrame, beatProgress, wordTimings);
  const focusScale = isSpeaking ? 1.05 : 0.94;
  const dimFilter = isSpeaking ? "none" : "brightness(0.86) saturate(0.88)";

  return (
    <div
      style={{
        position: "relative",
        width: 330,
        height: 440,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-end",
        transform: `translate3d(0, ${(breathY + jumpY).toFixed(2)}px, 0) scale(${focusScale})`,
        filter: dimFilter,
        transition: "transform 240ms cubic-bezier(0.22, 1, 0.36, 1), filter 220ms ease",
      }}
    >
      <svg
        width="330"
        height="410"
        viewBox="0 0 330 410"
        style={{ overflow: "visible", filter: "drop-shadow(0 18px 26px rgba(10, 14, 30, 0.38))" }}
      >
        {/* 头顶漫画情绪符 */}
        <EmotionEmblem
          emotion={emotion}
          beatFrame={beatFrame}
          side={isSenpai ? "right" : "left"}
        />

        {isSenpai ? (
          /* ════════════ 小映学姐（深紫蓝高马尾 + 学院风制服领结）════════════ */
          <g>
            {/* 后发与随风微晃的侧马尾 */}
            <g transform={`rotate(${hairSway.toFixed(2)} 218 135)`}>
              <path
                d="M 215 110 C 275 110 300 190 278 265 C 258 248 242 232 230 245 C 244 195 232 155 206 135 Z"
                fill="#4338CA"
                stroke={INK}
                strokeWidth="4.2"
                strokeLinejoin="round"
              />
              {/* 发带蝴蝶结 */}
              <path
                d="M 216 115 L 246 98 L 242 126 Z M 216 115 L 236 142 L 210 138 Z"
                fill="#F43F5E"
                stroke={INK}
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
            </g>
            <path
              d="M 86 155 C 78 215 84 265 104 295 L 224 295 C 244 265 250 215 242 155 Z"
              fill="#312E81"
              stroke={INK}
              strokeWidth="4.2"
            />

            {/* 躯干与学院风西装制服 */}
            <g>
              {/* 左臂（指向舞台黑板侧） */}
              <g transform={`rotate(${leftArmDeg.toFixed(1)} 114 275)`}>
                <path
                  d="M 118 265 L 66 322 C 56 333 70 350 84 340 L 130 296 Z"
                  fill="#1E293B"
                  stroke={INK}
                  strokeWidth="4.2"
                  strokeLinejoin="round"
                />
                <circle cx="68" cy="332" r="14" fill="#FFE4D6" stroke={INK} strokeWidth="3.8" />
              </g>
              {/* 右臂 */}
              <g transform={`rotate(${rightArmDeg.toFixed(1)} 214 275)`}>
                <path
                  d="M 210 265 L 262 322 C 272 333 258 350 244 340 L 198 296 Z"
                  fill="#1E293B"
                  stroke={INK}
                  strokeWidth="4.2"
                  strokeLinejoin="round"
                />
                <circle cx="260" cy="332" r="14" fill="#FFE4D6" stroke={INK} strokeWidth="3.8" />
              </g>

              {/* 身体外套 + 赛璐璐阴影 */}
              <path
                d="M 104 260 Q 164 240 224 260 L 244 398 L 84 398 Z"
                fill="#1E293B"
                stroke={INK}
                strokeWidth="4.5"
                strokeLinejoin="round"
              />
              {/* 白色衬衫 V 领 */}
              <polygon points="132,254 164,326 196,254" fill="#F8FAFC" stroke={INK} strokeWidth="3.8" />
              {/* 学院红丝带领结 */}
              <polygon points="164,292 142,278 144,304" fill="#F43F5E" stroke={INK} strokeWidth="3.2" />
              <polygon points="164,292 186,278 184,304" fill="#F43F5E" stroke={INK} strokeWidth="3.2" />
              <circle cx="164" cy="292" r="7" fill="#FB7185" stroke={INK} strokeWidth="3" />
              {/* 胸口徽章 */}
              <circle cx="204" cy="316" r="9" fill="#38BDF8" stroke={INK} strokeWidth="3" />
            </g>

            {/* 脖子 + 头部骨骼组 */}
            <g transform={`rotate(${headTilt.toFixed(2)} 164 244)`}>
              <rect x="148" y="224" width="32" height="36" rx="12" fill="#FBD3C1" stroke={INK} strokeWidth="3.8" />
              {/* 脸部轮廓（赛璐璐下巴弧线） */}
              <path
                d="M 96 154 C 96 102 232 102 232 154 C 232 204 202 236 164 238 C 126 236 96 204 96 154 Z"
                fill="#FFE4D6"
                stroke={INK}
                strokeWidth="4.4"
              />
              {/* 动漫表情五官 */}
              <AnimeFace
                emotion={emotion}
                isBlinking={isBlinking}
                mouthOpen={mouthOpen}
                eyeColor="#6366F1"
                eyeHighlight="#38BDF8"
                isSenpai={true}
              />
              {/* 前刘海 + 赛璐璐天使光环高光 */}
              <path
                d="M 88 158 C 84 94 122 68 164 68 C 206 68 244 94 240 158 C 228 134 218 118 206 112 L 194 146 L 180 112 L 160 150 L 146 112 L 124 146 L 116 114 C 102 124 96 140 88 158 Z"
                fill="#4338CA"
                stroke={INK}
                strokeWidth="4.4"
                strokeLinejoin="round"
              />
              {/* 动漫头发光泽带 */}
              <path
                d="M 118 98 Q 144 86 168 94 M 184 96 Q 202 92 214 104"
                fill="none"
                stroke="#A5B4FC"
                strokeWidth="6"
                strokeLinecap="round"
                opacity="0.72"
              />
              {/* 呆毛 Ahoge */}
              <path
                d="M 164 68 Q 178 40 200 50"
                fill="none"
                stroke={INK}
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            </g>
          </g>
        ) : (
          /* ════════════ 小栈学弟（青蓝卫衣 + 活力刺刺短发 + 耳机）════════════ */
          <g>
            {/* 躯干与潮流连帽卫衣 */}
            <g>
              {/* 左臂 */}
              <g transform={`rotate(${leftArmDeg.toFixed(1)} 114 275)`}>
                <path
                  d="M 118 265 L 64 322 C 54 333 68 350 82 340 L 128 296 Z"
                  fill="#0284C7"
                  stroke={INK}
                  strokeWidth="4.2"
                  strokeLinejoin="round"
                />
                <circle cx="68" cy="332" r="14" fill="#FFE4D6" stroke={INK} strokeWidth="3.8" />
              </g>
              {/* 右臂（朝向舞台中央） */}
              <g transform={`rotate(${rightArmDeg.toFixed(1)} 214 275)`}>
                <path
                  d="M 210 265 L 264 322 C 274 333 260 350 246 340 L 200 296 Z"
                  fill="#0284C7"
                  stroke={INK}
                  strokeWidth="4.2"
                  strokeLinejoin="round"
                />
                <circle cx="260" cy="332" r="14" fill="#FFE4D6" stroke={INK} strokeWidth="3.8" />
              </g>

              {/* 卫衣主体 */}
              <path
                d="M 102 260 Q 164 240 226 260 L 246 398 L 82 398 Z"
                fill="#0284C7"
                stroke={INK}
                strokeWidth="4.5"
                strokeLinejoin="round"
              />
              {/* 赛璐璐衣领与白色抽绳 */}
              <path
                d="M 122 254 Q 164 282 206 254 Q 164 236 122 254 Z"
                fill="#0369A1"
                stroke={INK}
                strokeWidth="3.8"
              />
              <line x1="146" y1="268" x2="144" y2="322" stroke="#F8FAFC" strokeWidth="4.5" strokeLinecap="round" />
              <line x1="182" y1="268" x2="184" y2="322" stroke="#F8FAFC" strokeWidth="4.5" strokeLinecap="round" />
              {/* 卫衣闪电徽章 */}
              <polygon points="166,318 154,342 165,342 159,362 178,334 166,334" fill="#FDE047" stroke={INK} strokeWidth="2.8" />
            </g>

            {/* 脖子 + 头部骨骼组 */}
            <g transform={`rotate(${headTilt.toFixed(2)} 164 244)`}>
              <rect x="148" y="224" width="32" height="36" rx="12" fill="#FBD3C1" stroke={INK} strokeWidth="3.8" />
              {/* 两侧科技感耳机耳罩 */}
              <rect x="78" y="142" width="22" height="46" rx="10" fill="#F59E0B" stroke={INK} strokeWidth="3.8" />
              <rect x="228" y="142" width="22" height="46" rx="10" fill="#F59E0B" stroke={INK} strokeWidth="3.8" />
              {/* 脸型 */}
              <path
                d="M 96 154 C 96 102 232 102 232 154 C 232 204 202 236 164 238 C 126 236 96 204 96 154 Z"
                fill="#FFE4D6"
                stroke={INK}
                strokeWidth="4.4"
              />
              {/* 动漫表情五官 */}
              <AnimeFace
                emotion={emotion}
                isBlinking={isBlinking}
                mouthOpen={mouthOpen}
                eyeColor="#0284C7"
                eyeHighlight="#38BDF8"
                isSenpai={false}
              />
              {/* 活力少年刺刺头短发 */}
              <path
                d="M 86 152 C 80 100 106 66 152 64 L 166 48 L 178 66 C 222 68 248 102 242 152 L 228 130 L 210 144 L 194 114 L 170 146 L 154 112 L 130 144 L 114 118 Z"
                fill="#1E293B"
                stroke={INK}
                strokeWidth="4.4"
                strokeLinejoin="round"
              />
              {/* 头发青蓝高光 */}
              <path
                d="M 116 96 Q 146 84 176 92 M 192 96 Q 210 94 220 106"
                fill="none"
                stroke="#38BDF8"
                strokeWidth="5.5"
                strokeLinecap="round"
                opacity="0.75"
              />
            </g>
          </g>
        )}
      </svg>

      {/* 底部角色铭牌 */}
      <div
        style={{
          marginTop: -12,
          padding: "5px 20px",
          borderRadius: 999,
          background: isSenpai ? "#4F46E5" : "#0284C7",
          border: `3px solid ${INK}`,
          boxShadow: `0 4px 0 ${INK}`,
          color: "#FFFFFF",
          fontSize: 19,
          fontWeight: 900,
          letterSpacing: "0.06em",
          fontFamily: "var(--font-tight)",
        }}
      >
        {name}
      </div>
    </div>
  );
};
