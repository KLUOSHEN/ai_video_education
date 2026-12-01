"use client";

import React from "react";
import type { VibeStyleId } from "./types";

export const STORY_SPRITE_IDS = [
  // Animals (10)
  "chicken",
  "rabbit",
  "cat",
  "dog",
  "goose",
  "frog",
  "panda",
  "bird",
  "fish",
  "bee",
  // Chinese / History / Nature (10)
  "straw-boat",
  "arrow",
  "zhuge",
  "moon",
  "mountain",
  "lantern",
  "scroll-book",
  "tree",
  "pear",
  "bridge",
  // Math / English / Objects (12)
  "apple",
  "banana",
  "orange",
  "strawberry",
  "star",
  "candy",
  "coin",
  "block",
  "sun",
  "rainbow",
  "rocket",
  "trophy",
] as const;

export type StorySpriteId = (typeof STORY_SPRITE_IDS)[number];

export type StorySpriteAction =
  | "idle"
  | "lift-legs"
  | "hop"
  | "sail-arrows"
  | "sparkle"
  | "cross-out";

export interface StorySpriteProps {
  id: string;
  size?: number;
  frame?: number;
  styleId?: VibeStyleId;
  action?: StorySpriteAction;
  accent?: string;
}

function resolveSpriteId(raw: string): StorySpriteId {
  const s = String(raw || "").trim().toLowerCase();
  if ((STORY_SPRITE_IDS as readonly string[]).includes(s)) {
    return s as StorySpriteId;
  }
  return "star";
}

export const StorySprite: React.FC<StorySpriteProps> = ({
  id,
  size = 110,
  frame = 0,
  styleId = "gufeng",
  action = "idle",
  accent = "#F59E0B",
}) => {
  const spriteId = resolveSpriteId(id);
  const isPixel = styleId === "pixel" || styleId === "rpg";
  const isInk = styleId === "ink-paper" || styleId === "scroll" || styleId === "qinghua";
  const isClay = styleId === "clay";
  const isSketch = styleId === "sketch" || styleId === "journal";

  const outline = isInk
    ? styleId === "qinghua"
      ? "#1C3F94"
      : "#2B221C"
    : isPixel
      ? "#0B0A16"
      : isSketch
        ? "#3B2F2F"
        : "#231B16";
  const sw = isPixel ? 4.5 : isClay ? 2.6 : isSketch ? 3.4 : 3.0;

  const bob =
    action === "hop"
      ? -Math.abs(Math.sin(frame / 7)) * 10
      : Math.sin(frame / 14) * 2.5;
  const liftAmt = action === "lift-legs" ? Math.min(1, 0.5 + 0.5 * Math.sin(frame / 10) * 0.4 + 0.5) : 0;
  const blink = Math.floor(frame / 4) % 19 === 0;
  const sparklePulse = 0.5 + 0.5 * Math.sin(frame / 6);

  const renderShape = () => {
    switch (spriteId) {
      case "chicken": {
        const legRaise = action === "lift-legs" ? -14 : 0;
        const bodyFill = isInk ? "#F4D58D" : "#FFD447";
        return (
          <g transform={`translate(0 ${bob})`}>
            {/* 地面阴影 */}
            <ellipse cx={60} cy={104} rx={26} ry={6} fill="rgba(0,0,0,0.16)" />
            {/* 两条小腿（支持抬腿动画） */}
            <g stroke="#E67E22" strokeWidth={4} strokeLinecap="round" fill="none">
              <path d={`M 50 82 L 50 ${98 + legRaise}`} />
              <path d={`M 44 ${98 + legRaise} L 54 ${98 + legRaise}`} />
              <path d={`M 70 82 L 70 ${98 + legRaise}`} />
              <path d={`M 66 ${98 + legRaise} L 76 ${98 + legRaise}`} />
            </g>
            {action === "lift-legs" && (
              <g stroke={accent} strokeWidth={2.5} strokeLinecap="round" opacity={0.9}>
                <path d="M 38 88 Q 34 80 39 74" fill="none" />
                <path d="M 82 88 Q 86 80 81 74" fill="none" />
              </g>
            )}
            {/* 身体与尾巴 */}
            <path d="M 28 58 Q 20 50 26 42 Q 35 46 38 54" fill="#F6B93B" stroke={outline} strokeWidth={sw} />
            <ellipse cx={60} cy={62} rx={28} ry={24} fill={bodyFill} stroke={outline} strokeWidth={sw} />
            {/* 翅膀 */}
            <path d="M 46 58 Q 62 52 70 66 Q 55 74 44 66 Z" fill="#F7B731" stroke={outline} strokeWidth={sw * 0.85} />
            {/* 小脑袋 */}
            <circle cx={68} cy={38} r={18} fill={bodyFill} stroke={outline} strokeWidth={sw} />
            {/* 红鸡冠 */}
            <path d="M 60 22 Q 62 10 68 18 Q 74 8 78 20 Q 84 14 82 24 Z" fill="#E55039" stroke={outline} strokeWidth={sw * 0.8} />
            {/* 嘴巴 */}
            <polygon points="84,36 96,40 84,45" fill="#FA8231" stroke={outline} strokeWidth={sw * 0.75} strokeLinejoin="round" />
            {/* 眼睛 + 腮红 */}
            {blink ? (
              <path d="M 69 36 Q 73 33 77 36" fill="none" stroke={outline} strokeWidth={2.5} strokeLinecap="round" />
            ) : (
              <>
                <circle cx={73} cy={35} r={3.5} fill={outline} />
                <circle cx={74.3} cy={33.8} r={1.2} fill="#FFF" />
              </>
            )}
            <circle cx={65} cy={43} r={4} fill="#FF8A80" opacity={0.65} />
            {isClay && <ellipse cx={58} cy={27} rx={7} ry={3} fill="#FFF" opacity={0.55} />}
          </g>
        );
      }

      case "rabbit": {
        const earWiggle = Math.sin(frame / 10) * 4;
        const pawLift = action === "lift-legs" ? -16 * Math.max(0.7, liftAmt) : 0;
        const fur = isInk ? "#FAF4E8" : "#FFFDF9";
        return (
          <g transform={`translate(0 ${bob})`}>
            <ellipse cx={60} cy={104} rx={28} ry={6} fill="rgba(0,0,0,0.16)" />
            {/* 长耳朵 */}
            <g transform={`rotate(${earWiggle} 48 34)`}>
              <ellipse cx={47} cy={21} rx={7} ry={17} fill={fur} stroke={outline} strokeWidth={sw} />
              <ellipse cx={47} cy={22} rx={3.4} ry={11} fill="#FFB6C1" />
            </g>
            <g transform={`rotate(${-earWiggle} 72 34)`}>
              <ellipse cx={73} cy={21} rx={7} ry={17} fill={fur} stroke={outline} strokeWidth={sw} />
              <ellipse cx={73} cy={22} rx={3.4} ry={11} fill="#FFB6C1" />
            </g>
            {/* 小圆尾 */}
            <circle cx={30} cy={76} r={7} fill={fur} stroke={outline} strokeWidth={sw * 0.85} />
            {/* 后脚（站稳） */}
            <ellipse cx={46} cy={95} rx={10} ry={6} fill={fur} stroke={outline} strokeWidth={sw} />
            <ellipse cx={74} cy={95} rx={10} ry={6} fill={fur} stroke={outline} strokeWidth={sw} />
            {/* 身体 */}
            <ellipse cx={60} cy={73} rx={24} ry={22} fill={fur} stroke={outline} strokeWidth={sw} />
            {/* 肚皮 */}
            <ellipse cx={60} cy={76} rx={14} ry={13} fill="#FFE8EE" />
            {/* 前爪（支持抬起两只脚的动画！） */}
            <g transform={`translate(0 ${pawLift})`}>
              <ellipse cx={45} cy={78} rx={6} ry={9} fill={fur} stroke={outline} strokeWidth={sw * 0.9} />
              <ellipse cx={75} cy={78} rx={6} ry={9} fill={fur} stroke={outline} strokeWidth={sw * 0.9} />
            </g>
            {action === "lift-legs" && (
              <g stroke="#F43F5E" strokeWidth={2.5} strokeLinecap="round" fill="none">
                <path d="M 32 62 L 26 54" />
                <path d="M 88 62 L 94 54" />
                <text x={60} y={108} textAnchor="middle" fontSize={10} fontWeight={800} fill="#F43F5E">抬前脚!</text>
              </g>
            )}
            {/* 脑袋 */}
            <ellipse cx={60} cy={43} rx={22} ry={18} fill={fur} stroke={outline} strokeWidth={sw} />
            {/* 眼睛 */}
            {blink ? (
              <>
                <path d="M 48 41 Q 51 38 54 41" fill="none" stroke={outline} strokeWidth={2.4} strokeLinecap="round" />
                <path d="M 66 41 Q 69 38 72 41" fill="none" stroke={outline} strokeWidth={2.4} strokeLinecap="round" />
              </>
            ) : (
              <>
                <circle cx={51} cy={41} r={3.2} fill={outline} />
                <circle cx={69} cy={41} r={3.2} fill={outline} />
                <circle cx={52} cy={40} r={1.1} fill="#FFF" />
                <circle cx={70} cy={40} r={1.1} fill="#FFF" />
              </>
            )}
            {/* 三瓣嘴与红鼻头 */}
            <polygon points="57,46 63,46 60,50" fill="#FF7B9C" />
            <path d="M 55 52 Q 58 55 60 51 Q 62 55 65 52" fill="none" stroke={outline} strokeWidth={2} strokeLinecap="round" />
            <circle cx={43} cy={47} r={4} fill="#FFA6C1" opacity={0.6} />
            <circle cx={77} cy={47} r={4} fill="#FFA6C1" opacity={0.6} />
          </g>
        );
      }

      case "goose": {
        const neckSway = Math.sin(frame / 16) * 3;
        return (
          <g transform={`translate(0 ${bob})`}>
            {/* 水波纹 */}
            <path d="M 16 92 Q 36 86 58 92 T 104 92" fill="none" stroke="#38BDF8" strokeWidth={3} strokeLinecap="round" />
            <path d="M 24 100 Q 48 95 72 100 T 98 100" fill="none" stroke="#7DD3FC" strokeWidth={2.5} strokeLinecap="round" />
            {/* 洁白鹅身 */}
            <ellipse cx={54} cy={74} rx={28} ry={18} fill="#FFFFFF" stroke={outline} strokeWidth={sw} />
            <path d="M 38 70 Q 56 62 72 74 Q 54 84 38 74 Z" fill="#F1F5F9" stroke={outline} strokeWidth={sw * 0.75} />
            {/* 曲项向天长颈 */}
            <path
              d={`M ${68 + neckSway * 0.3} 70 C ${76 + neckSway} 52, ${68 + neckSway} 34, ${78 + neckSway} 26`}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={13}
              strokeLinecap="round"
            />
            <path
              d={`M ${68 + neckSway * 0.3} 70 C ${76 + neckSway} 52, ${68 + neckSway} 34, ${78 + neckSway} 26`}
              fill="none"
              stroke={outline}
              strokeWidth={sw}
              strokeLinecap="round"
            />
            <circle cx={80 + neckSway} cy={26} r={10} fill="#FFFFFF" stroke={outline} strokeWidth={sw} />
            {/* 红冠与橘嘴 */}
            <circle cx={83 + neckSway} cy={17} r={4.5} fill="#EF4444" stroke={outline} strokeWidth={sw * 0.7} />
            <polygon points={`${89 + neckSway},24 ${104 + neckSway},27 ${89 + neckSway},31`} fill="#F97316" stroke={outline} strokeWidth={sw * 0.75} />
            <circle cx={82 + neckSway} cy={24} r={2.2} fill={outline} />
          </g>
        );
      }

      case "straw-boat": {
        const rock = Math.sin(frame / 14) * 3;
        const arrowFlight = action === "sail-arrows" ? (frame % 36) / 36 : 1;
        return (
          <g transform={`rotate(${rock} 60 80)`}>
            {/* 江水波浪 */}
            <path d="M 10 92 Q 35 84 60 92 T 110 92" fill="none" stroke="#60A5FA" strokeWidth={3.5} strokeLinecap="round" />
            <path d="M 16 101 Q 42 95 66 101 T 104 101" fill="none" stroke="#93C5FD" strokeWidth={2.5} strokeLinecap="round" />
            {/* 船体 */}
            <polygon points="18,74 102,74 90,92 30,92" fill="#8B5A2B" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
            {/* 船舱与草垛 */}
            <rect x={30} y={50} width={22} height={24} rx={8} fill="#E6C27A" stroke={outline} strokeWidth={sw} />
            <rect x={52} y={44} width={24} height={30} rx={8} fill="#D9B166" stroke={outline} strokeWidth={sw} />
            <rect x={74} y={52} width={18} height={22} rx={7} fill="#E6C27A" stroke={outline} strokeWidth={sw} />
            {/* 船帆/小旗 */}
            <line x1={62} y1={16} x2={62} y2={44} stroke={outline} strokeWidth={3} />
            <polygon points="62,16 86,23 62,30" fill="#DC2626" stroke={outline} strokeWidth={2} />
            {/* 插满羽箭 + 飞箭效果 */}
            {[
              [34, 54, -28],
              [42, 48, -18],
              [56, 46, -24],
              [66, 44, -12],
              [80, 52, -20],
            ].map(([ax, ay, rot], i) => (
              <g key={i} transform={`translate(${ax} ${ay}) rotate(${rot})`}>
                <line x1={0} y1={0} x2={0} y2={-20} stroke="#475569" strokeWidth={2.2} />
                <polygon points="-3,-18 3,-18 0,-23" fill="#F8FAFC" stroke="#475569" strokeWidth={1} />
              </g>
            ))}
            {action === "sail-arrows" && (
              <g transform={`translate(${-24 + arrowFlight * 58} ${-14 + arrowFlight * 58}) rotate(45)`} opacity={1 - arrowFlight * 0.25}>
                <line x1={0} y1={0} x2={22} y2={0} stroke="#F59E0B" strokeWidth={3} />
                <polygon points="22,-4 30,0 22,4" fill="#EF4444" />
              </g>
            )}
          </g>
        );
      }

      case "arrow": {
        const fly = action === "sail-arrows" ? Math.sin(frame / 6) * 5 : 0;
        return (
          <g transform={`translate(${fly} ${-fly * 0.4}) rotate(-28 60 60)`}>
            <line x1={16} y1={60} x2={92} y2={60} stroke="#78350F" strokeWidth={6} strokeLinecap="round" />
            <polygon points="88,48 108,60 88,72" fill="#94A3B8" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
            <polygon points="14,50 30,50 22,60 30,70 14,70 20,60" fill="#EF4444" stroke={outline} strokeWidth={sw * 0.7} />
          </g>
        );
      }

      case "zhuge": {
        const fanWave = Math.sin(frame / 10) * 12;
        return (
          <g transform={`translate(0 ${bob})`}>
            {/* 儒袍 */}
            <path d="M 32 104 L 42 62 L 78 62 L 88 104 Z" fill="#2563EB" stroke={outline} strokeWidth={sw} />
            <path d="M 52 62 L 60 78 L 68 62" fill="#FFFFFF" stroke={outline} strokeWidth={sw * 0.8} />
            {/* 脑袋 */}
            <circle cx={60} cy={44} r={19} fill="#FDE6C4" stroke={outline} strokeWidth={sw} />
            {/* 纶巾高冠 */}
            <path d="M 41 34 L 46 14 L 74 14 L 79 34 Z" fill="#1E293B" stroke={outline} strokeWidth={sw} />
            <rect x={40} y={30} width={40} height={6} rx={3} fill="#F59E0B" stroke={outline} strokeWidth={2} />
            {/* 眉眼微笑与胡须 */}
            <circle cx={53} cy={43} r={2.5} fill={outline} />
            <circle cx={67} cy={43} r={2.5} fill={outline} />
            <path d="M 55 51 Q 60 54 65 51" fill="none" stroke={outline} strokeWidth={2.2} strokeLinecap="round" />
            <path d="M 56 58 L 60 72 L 64 58" fill="#1E293B" />
            {/* 羽扇 */}
            <g transform={`translate(82 76) rotate(${fanWave})`}>
              <line x1={0} y1={0} x2={10} y2={-16} stroke="#92400E" strokeWidth={3} />
              <ellipse cx={14} cy={-24} rx={12} ry={16} fill="#FFFFFF" stroke={outline} strokeWidth={sw * 0.8} />
            </g>
          </g>
        );
      }

      case "cat": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <ellipse cx={60} cy={104} rx={26} ry={6} fill="rgba(0,0,0,0.16)" />
            <path d="M 80 84 Q 104 72 96 52" fill="none" stroke="#F59E0B" strokeWidth={8} strokeLinecap="round" />
            <ellipse cx={60} cy={76} rx={24} ry={22} fill="#FBBF24" stroke={outline} strokeWidth={sw} />
            <polygon points="36,38 42,16 54,30" fill="#FBBF24" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
            <polygon points="84,38 78,16 66,30" fill="#FBBF24" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
            <circle cx={60} cy={44} r={22} fill="#FBBF24" stroke={outline} strokeWidth={sw} />
            <circle cx={52} cy={42} r={3.2} fill={outline} />
            <circle cx={68} cy={42} r={3.2} fill={outline} />
            <polygon points="57,47 63,47 60,51" fill="#FB7185" />
            <path d="M 54 53 Q 58 56 60 52 Q 62 56 66 53" fill="none" stroke={outline} strokeWidth={2} />
            <line x1={34} y1={46} x2={44} y2={48} stroke={outline} strokeWidth={2} />
            <line x1={34} y1={52} x2={44} y2={52} stroke={outline} strokeWidth={2} />
            <line x1={86} y1={46} x2={76} y2={48} stroke={outline} strokeWidth={2} />
            <line x1={86} y1={52} x2={76} y2={52} stroke={outline} strokeWidth={2} />
          </g>
        );
      }

      case "dog": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <ellipse cx={60} cy={104} rx={26} ry={6} fill="rgba(0,0,0,0.16)" />
            <ellipse cx={36} cy={44} rx={9} ry={17} transform="rotate(14 36 44)" fill="#92400E" stroke={outline} strokeWidth={sw} />
            <ellipse cx={84} cy={44} rx={9} ry={17} transform="rotate(-14 84 44)" fill="#92400E" stroke={outline} strokeWidth={sw} />
            <ellipse cx={60} cy={78} rx={23} ry={21} fill="#D97706" stroke={outline} strokeWidth={sw} />
            <circle cx={60} cy={45} r={22} fill="#F59E0B" stroke={outline} strokeWidth={sw} />
            <ellipse cx={60} cy={52} rx={12} ry={9} fill="#FEF3C7" />
            <circle cx={51} cy={40} r={3.2} fill={outline} />
            <circle cx={69} cy={40} r={3.2} fill={outline} />
            <ellipse cx={60} cy={49} rx={5} ry={3.5} fill="#1E293B" />
            <path d="M 56 56 Q 60 62 64 56" fill="#FB7185" stroke={outline} strokeWidth={2} />
          </g>
        );
      }

      case "frog": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <ellipse cx={60} cy={102} rx={30} ry={6} fill="rgba(0,0,0,0.16)" />
            <ellipse cx={60} cy={70} rx={30} ry={24} fill="#4ADE80" stroke={outline} strokeWidth={sw} />
            <ellipse cx={60} cy={76} rx={20} ry={14} fill="#DCFCE7" />
            <circle cx={44} cy={38} r={11} fill="#4ADE80" stroke={outline} strokeWidth={sw} />
            <circle cx={76} cy={38} r={11} fill="#4ADE80" stroke={outline} strokeWidth={sw} />
            <circle cx={44} cy={38} r={6} fill="#FFF" />
            <circle cx={76} cy={38} r={6} fill="#FFF" />
            <circle cx={45} cy={38} r={3} fill={outline} />
            <circle cx={75} cy={38} r={3} fill={outline} />
            <path d="M 45 58 Q 60 68 75 58" fill="none" stroke={outline} strokeWidth={3} strokeLinecap="round" />
            <circle cx={38} cy={55} r={4} fill="#FCA5A5" />
            <circle cx={82} cy={55} r={4} fill="#FCA5A5" />
          </g>
        );
      }

      case "panda": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <circle cx={38} cy={26} r={10} fill="#1E293B" />
            <circle cx={82} cy={26} r={10} fill="#1E293B" />
            <ellipse cx={60} cy={78} rx={24} ry={22} fill="#FFFFFF" stroke={outline} strokeWidth={sw} />
            <ellipse cx={40} cy={76} rx={8} ry={12} fill="#1E293B" />
            <ellipse cx={80} cy={76} rx={8} ry={12} fill="#1E293B" />
            <circle cx={60} cy={46} r={24} fill="#FFFFFF" stroke={outline} strokeWidth={sw} />
            <ellipse cx={49} cy={45} rx={7} ry={9} transform="rotate(18 49 45)" fill="#1E293B" />
            <ellipse cx={71} cy={45} rx={7} ry={9} transform="rotate(-18 71 45)" fill="#1E293B" />
            <circle cx={50} cy={44} r={2.5} fill="#FFF" />
            <circle cx={70} cy={44} r={2.5} fill="#FFF" />
            <ellipse cx={60} cy={53} rx={4} ry={2.8} fill="#1E293B" />
            <path d="M 55 58 Q 60 62 65 58" fill="none" stroke={outline} strokeWidth={2.2} strokeLinecap="round" />
          </g>
        );
      }

      case "bird": {
        const wing = Math.sin(frame / 5) * 14;
        return (
          <g transform={`translate(0 ${bob})`}>
            <ellipse cx={58} cy={64} rx={26} ry={20} fill="#38BDF8" stroke={outline} strokeWidth={sw} />
            <path d={`M 48 60 Q 62 ${36 + wing} 76 58 Q 60 68 48 60 Z`} fill="#0284C7" stroke={outline} strokeWidth={sw * 0.8} />
            <circle cx={74} cy={46} r={14} fill="#38BDF8" stroke={outline} strokeWidth={sw} />
            <polygon points="86,44 98,48 86,52" fill="#F59E0B" stroke={outline} strokeWidth={2} />
            <circle cx={77} cy={43} r={2.6} fill={outline} />
            <polygon points="34,62 18,54 22,68" fill="#0284C7" stroke={outline} strokeWidth={sw * 0.8} />
          </g>
        );
      }

      case "fish": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <polygon points="84,60 106,42 106,78" fill="#FB923C" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
            <ellipse cx={54} cy={60} rx={34} ry={22} fill="#F97316" stroke={outline} strokeWidth={sw} />
            <path d="M 46 38 Q 56 22 68 38" fill="#FDBA74" stroke={outline} strokeWidth={sw * 0.8} />
            <circle cx={34} cy={54} r={5} fill="#FFF" stroke={outline} strokeWidth={2} />
            <circle cx={33} cy={54} r={2.4} fill={outline} />
            <circle cx={14} cy={40} r={4} fill="#BAE6FD" opacity={0.85} />
            <circle cx={18} cy={26} r={3} fill="#BAE6FD" opacity={0.75} />
          </g>
        );
      }

      case "bee": {
        const wingBeat = Math.sin(frame / 2) * 8;
        return (
          <g transform={`translate(0 ${bob})`}>
            <ellipse cx={50} cy={38 + wingBeat * 0.3} rx={12} ry={16} transform="rotate(-18 50 38)" fill="#E0F2FE" stroke={outline} strokeWidth={2.5} />
            <ellipse cx={68} cy={38 - wingBeat * 0.3} rx={12} ry={16} transform="rotate(18 68 38)" fill="#E0F2FE" stroke={outline} strokeWidth={2.5} />
            <ellipse cx={60} cy={66} rx={26} ry={20} fill="#FACC15" stroke={outline} strokeWidth={sw} />
            <path d="M 50 47 L 50 85 M 62 46 L 62 86 M 74 49 L 74 83" stroke="#1E293B" strokeWidth={6} />
            <circle cx={36} cy={60} r={12} fill="#1E293B" />
            <circle cx={34} cy={58} r={2.5} fill="#FFF" />
          </g>
        );
      }

      case "apple": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <path d="M 60 28 Q 62 14 70 12" fill="none" stroke="#78350F" strokeWidth={5} strokeLinecap="round" />
            <ellipse cx={72} cy={22} rx={12} ry={6} transform="rotate(-24 72 22)" fill="#22C55E" stroke={outline} strokeWidth={sw * 0.75} />
            <path
              d="M 60 32 C 36 22, 22 46, 26 70 C 30 92, 46 100, 60 94 C 74 100, 90 92, 94 70 C 98 46, 84 22, 60 32 Z"
              fill="#EF4444"
              stroke={outline}
              strokeWidth={sw}
            />
            <path d="M 40 44 Q 36 56 38 66" fill="none" stroke="#FCA5A5" strokeWidth={5} strokeLinecap="round" opacity={0.8} />
          </g>
        );
      }

      case "banana": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <path
              d="M 28 84 C 48 96, 86 80, 94 26 C 95 20, 88 18, 84 24 C 74 62, 46 74, 28 74 C 22 74, 22 81, 28 84 Z"
              fill="#FACC15"
              stroke={outline}
              strokeWidth={sw}
              strokeLinejoin="round"
            />
            <rect x={85} y={16} width={7} height={9} rx={2} fill="#78350F" />
          </g>
        );
      }

      case "orange": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <circle cx={60} cy={64} r={32} fill="#FB923C" stroke={outline} strokeWidth={sw} />
            <ellipse cx={68} cy={26} rx={12} ry={6} transform="rotate(-20 68 26)" fill="#22C55E" stroke={outline} strokeWidth={sw * 0.75} />
            <circle cx={48} cy={52} r={2} fill="#FED7AA" />
            <circle cx={56} cy={46} r={2} fill="#FED7AA" />
            <circle cx={46} cy={62} r={2} fill="#FED7AA" />
          </g>
        );
      }

      case "strawberry": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <path
              d="M 32 42 C 30 28, 90 28, 88 42 C 86 72, 70 98, 60 98 C 50 98, 34 72, 32 42 Z"
              fill="#F43F5E"
              stroke={outline}
              strokeWidth={sw}
            />
            <path d="M 40 34 L 50 22 L 60 32 L 70 22 L 80 34 L 60 40 Z" fill="#22C55E" stroke={outline} strokeWidth={sw * 0.75} />
            {[
              [48, 52], [60, 48], [72, 52], [52, 68], [68, 68], [60, 82],
            ].map(([sx, sy], i) => (
              <circle key={i} cx={sx} cy={sy} r={2.2} fill="#FEF08A" />
            ))}
          </g>
        );
      }

      case "pear": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <path d="M 60 24 Q 62 12 68 12" fill="none" stroke="#78350F" strokeWidth={4.5} strokeLinecap="round" />
            <path
              d="M 60 26 C 46 26, 44 42, 40 52 C 30 68, 34 96, 60 96 C 86 96, 90 68, 80 52 C 76 42, 74 26, 60 26 Z"
              fill="#D9F99D"
              stroke={outline}
              strokeWidth={sw}
            />
            <path d="M 46 66 Q 44 76 48 82" fill="none" stroke="#FEF9C3" strokeWidth={4} strokeLinecap="round" />
          </g>
        );
      }

      case "moon": {
        return (
          <g transform={`translate(0 ${bob * 0.6})`}>
            <path
              d="M 74 22 A 36 36 0 1 0 94 78 A 28 28 0 1 1 74 22 Z"
              fill="#FDE047"
              stroke={outline}
              strokeWidth={sw}
              strokeLinejoin="round"
            />
            <circle cx={82} cy={34} r={3.5} fill="#FEF08A" opacity={sparklePulse} />
            <circle cx={94} cy={52} r={2.5} fill="#FEF08A" opacity={1 - sparklePulse * 0.5} />
          </g>
        );
      }

      case "mountain": {
        return (
          <g>
            <polygon points="10,96 46,34 82,96" fill="#64748B" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
            <polygon points="44,96 78,24 112,96" fill="#475569" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
            <polygon points="66,48 78,24 90,48 82,44 78,50 72,44" fill="#F8FAFC" />
          </g>
        );
      }

      case "lantern": {
        const swing = Math.sin(frame / 14) * 5;
        return (
          <g transform={`rotate(${swing} 60 14)`}>
            <line x1={60} y1={10} x2={60} y2={28} stroke={outline} strokeWidth={3} />
            <rect x={44} y={28} width={32} height={8} rx={3} fill="#F59E0B" stroke={outline} strokeWidth={2.5} />
            <ellipse cx={60} cy={58} rx={26} ry={24} fill="#EF4444" stroke={outline} strokeWidth={sw} />
            <ellipse cx={60} cy={58} rx={12} ry={24} fill="none" stroke="#FBBF24" strokeWidth={2} />
            <rect x={46} y={80} width={28} height={8} rx={3} fill="#F59E0B" stroke={outline} strokeWidth={2.5} />
            <line x1={54} y1={88} x2={52} y2={106} stroke="#F59E0B" strokeWidth={3} />
            <line x1={60} y1={88} x2={60} y2={108} stroke="#EF4444" strokeWidth={3} />
            <line x1={66} y1={88} x2={68} y2={106} stroke="#F59E0B" strokeWidth={3} />
          </g>
        );
      }

      case "scroll-book": {
        return (
          <g transform={`translate(0 ${bob * 0.5})`}>
            <rect x={24} y={26} width={72} height={68} rx={6} fill="#FEF3C7" stroke={outline} strokeWidth={sw} />
            <rect x={16} y={20} width={12} height={80} rx={5} fill="#92400E" stroke={outline} strokeWidth={sw * 0.85} />
            <rect x={92} y={20} width={12} height={80} rx={5} fill="#92400E" stroke={outline} strokeWidth={sw * 0.85} />
            <line x1={44} y1={42} x2={44} y2={78} stroke="#B91C1C" strokeWidth={3} strokeLinecap="round" />
            <line x1={60} y1={42} x2={60} y2={78} stroke="#44403C" strokeWidth={3} strokeLinecap="round" />
            <line x1={76} y1={42} x2={76} y2={74} stroke="#44403C" strokeWidth={3} strokeLinecap="round" />
          </g>
        );
      }

      case "tree": {
        return (
          <g>
            <rect x={52} y={68} width={16} height={32} rx={3} fill="#92400E" stroke={outline} strokeWidth={sw} />
            <circle cx={44} cy={54} r={20} fill="#22C55E" stroke={outline} strokeWidth={sw} />
            <circle cx={76} cy={54} r={20} fill="#16A34A" stroke={outline} strokeWidth={sw} />
            <circle cx={60} cy={36} r={22} fill="#4ADE80" stroke={outline} strokeWidth={sw} />
          </g>
        );
      }

      case "bridge": {
        return (
          <g>
            <path d="M 12 88 Q 60 36 108 88" fill="none" stroke="#92400E" strokeWidth={12} strokeLinecap="round" />
            <path d="M 12 88 Q 60 36 108 88" fill="none" stroke={outline} strokeWidth={sw} />
            <path d="M 12 96 Q 36 90 60 96 T 108 96" fill="none" stroke="#38BDF8" strokeWidth={4} strokeLinecap="round" />
          </g>
        );
      }

      case "candy": {
        return (
          <g transform={`translate(0 ${bob}) rotate(-24 60 60)`}>
            <polygon points="18,48 36,60 18,72" fill="#F472B6" stroke={outline} strokeWidth={sw * 0.85} />
            <polygon points="102,48 84,60 102,72" fill="#F472B6" stroke={outline} strokeWidth={sw * 0.85} />
            <rect x={34} y={44} width={52} height={32} rx={16} fill="#EC4899" stroke={outline} strokeWidth={sw} />
            <path d="M 46 44 L 54 76 M 64 44 L 72 76" stroke="#FCE7F3" strokeWidth={5} />
          </g>
        );
      }

      case "coin": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <circle cx={60} cy={60} r={32} fill="#FACC15" stroke={outline} strokeWidth={sw} />
            <circle cx={60} cy={60} r={23} fill="none" stroke="#CA8A04" strokeWidth={2.5} />
            <rect x={52} y={52} width={16} height={16} fill="#FEF9C3" stroke="#CA8A04" strokeWidth={2} />
          </g>
        );
      }

      case "block": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <polygon points="60,22 94,40 60,58 26,40" fill="#60A5FA" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
            <polygon points="26,40 60,58 60,96 26,78" fill="#3B82F6" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
            <polygon points="94,40 60,58 60,96 94,78" fill="#2563EB" stroke={outline} strokeWidth={sw} strokeLinejoin="round" />
          </g>
        );
      }

      case "sun": {
        return (
          <g transform={`rotate(${frame * 0.6} 60 60)`}>
            {Array.from({ length: 8 }, (_, i) => {
              const ang = (i * Math.PI) / 4;
              return (
                <line
                  key={i}
                  x1={60 + Math.cos(ang) * 32}
                  y1={60 + Math.sin(ang) * 32}
                  x2={60 + Math.cos(ang) * 45}
                  y2={60 + Math.sin(ang) * 45}
                  stroke="#F59E0B"
                  strokeWidth={5}
                  strokeLinecap="round"
                />
              );
            })}
            <circle cx={60} cy={60} r={24} fill="#FACC15" stroke={outline} strokeWidth={sw} />
          </g>
        );
      }

      case "rainbow": {
        return (
          <g>
            <path d="M 16 86 A 44 44 0 0 1 104 86" fill="none" stroke="#EF4444" strokeWidth={8} strokeLinecap="round" />
            <path d="M 24 86 A 36 36 0 0 1 96 86" fill="none" stroke="#FACC15" strokeWidth={8} strokeLinecap="round" />
            <path d="M 32 86 A 28 28 0 0 1 88 86" fill="none" stroke="#38BDF8" strokeWidth={8} strokeLinecap="round" />
            <circle cx={22} cy={88} r={10} fill="#FFF" stroke={outline} strokeWidth={2.5} />
            <circle cx={98} cy={88} r={10} fill="#FFF" stroke={outline} strokeWidth={2.5} />
          </g>
        );
      }

      case "rocket": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <polygon points="48,86 60,108 72,86" fill="#F97316" />
            <polygon points="34,68 46,56 46,82" fill="#EF4444" stroke={outline} strokeWidth={sw * 0.85} />
            <polygon points="86,68 74,56 74,82" fill="#EF4444" stroke={outline} strokeWidth={sw * 0.85} />
            <path d="M 60 16 C 78 32, 78 68, 72 86 L 48 86 C 42 68, 42 32, 60 16 Z" fill="#F8FAFC" stroke={outline} strokeWidth={sw} />
            <circle cx={60} cy={50} r={9} fill="#38BDF8" stroke={outline} strokeWidth={sw * 0.85} />
          </g>
        );
      }

      case "trophy": {
        return (
          <g transform={`translate(0 ${bob})`}>
            <path d="M 34 30 L 22 30 Q 18 52 36 54" fill="none" stroke="#F59E0B" strokeWidth={5} />
            <path d="M 86 30 L 98 30 Q 102 52 84 54" fill="none" stroke="#F59E0B" strokeWidth={5} />
            <path d="M 34 24 L 86 24 L 80 60 Q 60 76 40 60 Z" fill="#FACC15" stroke={outline} strokeWidth={sw} />
            <rect x={54} y={68} width={12} height={18} fill="#F59E0B" stroke={outline} strokeWidth={sw * 0.8} />
            <rect x={40} y={86} width={40} height={12} rx={4} fill="#92400E" stroke={outline} strokeWidth={sw * 0.8} />
          </g>
        );
      }

      case "star":
      default: {
        return (
          <g transform={`translate(0 ${bob}) scale(${0.96 + sparklePulse * 0.06})`} style={{ transformOrigin: "60px 60px" }}>
            <polygon
              points="60,16 73,43 103,47 81,68 86,98 60,84 34,98 39,68 17,47 47,43"
              fill={accent || "#FACC15"}
              stroke={outline}
              strokeWidth={sw}
              strokeLinejoin="round"
            />
            <circle cx={53} cy={56} r={3} fill={outline} />
            <circle cx={67} cy={56} r={3} fill={outline} />
            <path d="M 55 64 Q 60 68 65 64" fill="none" stroke={outline} strokeWidth={2.5} strokeLinecap="round" />
          </g>
        );
      }
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      style={{ display: "inline-block", overflow: "visible", flexShrink: 0 }}
    >
      {renderShape()}
      {action === "cross-out" && (
        <g stroke="#EF4444" strokeWidth={6} strokeLinecap="round">
          <line x1={22} y1={22} x2={98} y2={98} />
          <line x1={98} y1={22} x2={22} y2={98} />
        </g>
      )}
      {action === "sparkle" && (
        <g fill="#FDE047" opacity={0.5 + 0.5 * sparklePulse}>
          <circle cx={16} cy={22} r={4} />
          <circle cx={104} cy={26} r={3.5} />
          <circle cx={98} cy={96} r={3} />
        </g>
      )}
    </svg>
  );
};
