"use client";

import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { BgmMood, K12Subject, VibeStyleId } from "./types";

/**
 * 栈知映 · 少儿语数英 15 套分科视觉风格引擎（参考 vibe-knowledge 风格库原创重构）
 * - 语文（东方美学 5 套）：gufeng 古风绘卷 / ink-paper 水墨纸本 / qinghua 青花瓷韵 / dunhuang 敦煌壁画 / scroll 工笔长卷
 * - 数学（游戏闯关 5 套）：pixel 像素闯关 / farm 田园农场 / rpg 冒险对话 / cards 卡牌对战 / isotype 象形统计
 * - 英语（明亮流行 5 套）：clay 黏土卡哇伊 / variety 综艺花字 / journal 英语手账 / memphis 孟菲斯波普 / sketch 彩笔手绘
 * + 保留原有 6 套经典科技/纪实风格，向下 100% 兼容历史课程。
 */

export const SERIF =
  '"Noto Serif SC","Source Han Serif SC","Source Han Serif CN","Songti SC","STSong","SimSun","Times New Roman",serif';
export const KAITI = '"Kaiti SC","STKaiti","KaiTi","Noto Serif SC",serif';
export const SANS = '"Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui,sans-serif';
export const LATIN = '"Cormorant Garamond","Playfair Display","Times New Roman",Georgia,serif';
export const MONO = '"JetBrains Mono","Cascadia Code","Fira Code",Consolas,monospace';

export interface VibeStyleSpec {
  id: VibeStyleId;
  name: string;
  badge: string;
  subject?: K12Subject;
  family: string;
  tagline: string;
  swatch: [string, string, string]; // 3 preview colors for clean UI style cards
  defaultBgm: BgmMood;
  isLight: boolean;
  bg: string;
  surface: string;
  border: string;
  ink: string;
  muted: string;
  accent: string;
  accentLight: string;
  accentDeep: string;
  accent2: string;
  highlightFill: string;
  captionShadow: string;
  displayFont: string;
  latinFont: string;
  bodyFont: string;
  monoFont: string;
  strokeFilter?: string;
  steppedFps?: number;
  imgFilter: string;
}

export const SUBJECT_META: Record<
  K12Subject,
  {
    id: K12Subject;
    name: string;
    icon: string;
    subtitle: string;
    familyName: string;
    requireVoiceAndSubtitles: boolean;
    defaultVoice: string;
    styles: VibeStyleId[];
    placeholders: { kindergarten: string; primary: string };
  }
> = {
  chinese: {
    id: "chinese",
    name: "语文",
    icon: "📖",
    subtitle: "东方美学 · 必配字幕与人声解说",
    familyName: "东方美学（5套）",
    requireVoiceAndSubtitles: true,
    defaultVoice: "zh-CN-XiaoxiaoNeural",
    styles: ["gufeng", "ink-paper", "qinghua", "dunhuang", "scroll"],
    placeholders: {
      kindergarten: "例如：鹅鹅鹅（咏鹅）、孔融让梨、小蝌蚪找妈妈、春晓",
      primary: "例如：静夜思、商鞅立木、守株待兔、草船借箭、望庐山瀑布",
    },
  },
  math: {
    id: "math",
    name: "数学",
    icon: "🔢",
    subtitle: "游戏闯关 · 幽默有趣讲逻辑数字",
    familyName: "游戏与趣味图解（5套）",
    requireVoiceAndSubtitles: false,
    defaultVoice: "zh-CN-YunxiNeural",
    styles: ["pixel", "farm", "rpg", "cards", "isotype"],
    placeholders: {
      kindergarten: "例如：10以内凑十法、认识圆形和三角形、分苹果学加减",
      primary: "例如：鸡兔同笼、什么是分数、乘法口诀的秘密、植树问题、小数点搬家",
    },
  },
  english: {
    id: "english",
    name: "英语",
    icon: "🔤",
    subtitle: "明亮流行 · 自然拼读与情景联想",
    familyName: "明亮流行与手绘（5套）",
    requireVoiceAndSubtitles: false,
    defaultVoice: "zh-CN-XiaoxiaoNeural",
    styles: ["clay", "variety", "journal", "memphis", "sketch"],
    placeholders: {
      kindergarten: "例如：认识水果 Apple/Banana、彩虹颜色歌、常见小动物单词",
      primary: "例如：自然拼读 CVC 单词、There be 句型怎么用、一般过去时、在动物园用英语对话",
    },
  },
};

export const VIBE_STYLES: Record<VibeStyleId, VibeStyleSpec> = {
  // ════════════ 📖 语文 · 东方美学（5 套）════════════
  gufeng: {
    id: "gufeng",
    name: "古风绘卷",
    badge: "🏯 古风绘卷",
    subject: "chinese",
    family: "东方美学",
    tagline: "暖暗城门剪影 + 鎏金大字 + 朱红印章",
    swatch: ["#3B291B", "#F3BA4B", "#D94A2B"],
    defaultBgm: "guzheng",
    isLight: false,
    bg: "#1B130D",
    surface: "rgba(22, 15, 11, 0.88)",
    border: "rgba(243, 186, 75, 0.36)",
    ink: "#F7F3EA",
    muted: "#B7A995",
    accent: "#F3BA4B",
    accentLight: "#FBE09B",
    accentDeep: "#A67628",
    accent2: "#D94A2B",
    highlightFill: "rgba(243, 186, 75, 0.2)",
    captionShadow: "0 2px 16px rgba(0,0,0,0.92)",
    displayFont: SERIF,
    latinFont: LATIN,
    bodyFont: SANS,
    monoFont: MONO,
    imgFilter: "brightness(0.88) saturate(0.92) sepia(0.18) contrast(1.06)",
  },
  "ink-paper": {
    id: "ink-paper",
    name: "水墨纸本",
    badge: "🖌️ 水墨纸本",
    subject: "chinese",
    family: "东方美学",
    tagline: "温润宣纸 + 远山淡墨 + 宋体竖排朱砂印",
    swatch: ["#F3ECDC", "#231E1A", "#B23A2E"],
    defaultBgm: "guzheng",
    isLight: true,
    bg: "#F3ECDC",
    surface: "rgba(250, 246, 236, 0.92)",
    border: "rgba(42, 36, 32, 0.24)",
    ink: "#231E1A",
    muted: "#6E6458",
    accent: "#B23A2E",
    accentLight: "#D14C3E",
    accentDeep: "#7E241C",
    accent2: "#2C3E47",
    highlightFill: "rgba(178, 58, 46, 0.14)",
    captionShadow: "0 1px 10px rgba(243,236,220,0.95)",
    displayFont: SERIF,
    latinFont: LATIN,
    bodyFont: SERIF,
    monoFont: MONO,
    imgFilter: "brightness(1.02) saturate(0.75) sepia(0.12) contrast(1.04)",
  },
  qinghua: {
    id: "qinghua",
    name: "青花瓷韵",
    badge: "🏺 青花瓷韵",
    subject: "chinese",
    family: "东方美学",
    tagline: "素白釉面 + 钴蓝晕染瓷纹 + 雅致楷书",
    swatch: ["#F7F6F1", "#1C3F94", "#6B92D6"],
    defaultBgm: "guzheng",
    isLight: true,
    bg: "#F7F6F1",
    surface: "rgba(255, 255, 252, 0.94)",
    border: "rgba(28, 63, 148, 0.34)",
    ink: "#162A5A",
    muted: "#5B6F99",
    accent: "#1C3F94",
    accentLight: "#3761C4",
    accentDeep: "#122966",
    accent2: "#B83B2E",
    highlightFill: "rgba(28, 63, 148, 0.12)",
    captionShadow: "0 1px 8px rgba(247,246,241,0.95)",
    displayFont: KAITI,
    latinFont: LATIN,
    bodyFont: SERIF,
    monoFont: MONO,
    imgFilter: "brightness(1.02) saturate(0.85) hue-rotate(185deg) contrast(1.05)",
  },
  dunhuang: {
    id: "dunhuang",
    name: "敦煌壁画",
    badge: "🪷 敦煌壁画",
    subject: "chinese",
    family: "东方美学",
    tagline: "土红石绿壁画底 + 流光金箔字 + 榜题框",
    swatch: ["#8E2F1E", "#2F6B5E", "#F6D37B"],
    defaultBgm: "guzheng",
    isLight: false,
    bg: "#341B14",
    surface: "rgba(44, 24, 18, 0.9)",
    border: "rgba(246, 211, 123, 0.48)",
    ink: "#FBF1DC",
    muted: "#D4BFA0",
    accent: "#F6D37B",
    accentLight: "#FFF0B8",
    accentDeep: "#9C7024",
    accent2: "#3B8F7C",
    highlightFill: "rgba(246, 211, 123, 0.22)",
    captionShadow: "0 2px 14px rgba(20,8,4,0.92)",
    displayFont: SERIF,
    latinFont: LATIN,
    bodyFont: SERIF,
    monoFont: MONO,
    imgFilter: "brightness(0.9) saturate(1.1) sepia(0.22) contrast(1.08)",
  },
  scroll: {
    id: "scroll",
    name: "工笔长卷",
    badge: "📜 工笔长卷",
    subject: "chinese",
    family: "东方美学",
    tagline: "温润绢本长卷 + 红木画轴 + 竖排题签",
    swatch: ["#D8C8A4", "#9E2B1F", "#5D3B22"],
    defaultBgm: "guzheng",
    isLight: true,
    bg: "#DFCFAF",
    surface: "rgba(244, 235, 214, 0.94)",
    border: "rgba(158, 43, 31, 0.36)",
    ink: "#282018",
    muted: "#6B5D4A",
    accent: "#9E2B1F",
    accentLight: "#C43E30",
    accentDeep: "#6E1A11",
    accent2: "#2F5C52",
    highlightFill: "rgba(158, 43, 31, 0.14)",
    captionShadow: "0 1px 8px rgba(223,207,175,0.95)",
    displayFont: SERIF,
    latinFont: LATIN,
    bodyFont: SERIF,
    monoFont: MONO,
    imgFilter: "brightness(0.98) saturate(0.85) sepia(0.2) contrast(1.04)",
  },

  // ════════════ 🔢 数学 · 游戏闯关与趣味图解（5 套）════════════
  pixel: {
    id: "pixel",
    name: "像素闯关",
    badge: "👾 像素闯关",
    subject: "math",
    family: "游戏闯关",
    tagline: "16-bit 关卡 HUD + 金币计数 + 8-bit 芯片乐",
    swatch: ["#1B1540", "#FFD23F", "#FF4D6D"],
    defaultBgm: "chiptune",
    isLight: false,
    bg: "#121026",
    surface: "#1E1A3D",
    border: "#FFD23F",
    ink: "#FFF8E7",
    muted: "#B4AEDB",
    accent: "#FFD23F",
    accentLight: "#FFEE88",
    accentDeep: "#C99312",
    accent2: "#FF4D6D",
    highlightFill: "rgba(255, 210, 63, 0.24)",
    captionShadow: "4px 4px 0px #090714",
    displayFont: MONO,
    latinFont: MONO,
    bodyFont: SANS,
    monoFont: MONO,
    steppedFps: 10,
    imgFilter: "brightness(0.95) saturate(1.15) contrast(1.15)",
  },
  farm: {
    id: "farm",
    name: "田园农场",
    badge: "🌾 田园农场",
    subject: "math",
    family: "游戏闯关",
    tagline: "春日蓝天绿草像素农场 + 木框金币羊皮纸",
    swatch: ["#6EC5E9", "#74B84A", "#F4B942"],
    defaultBgm: "playful",
    isLight: true,
    bg: "#DFF3C8",
    surface: "rgba(253, 245, 224, 0.96)",
    border: "#8B5A2B",
    ink: "#3A2512",
    muted: "#6E5236",
    accent: "#E07A22",
    accentLight: "#F49A3E",
    accentDeep: "#9C4E0E",
    accent2: "#2E8B57",
    highlightFill: "rgba(244, 185, 66, 0.28)",
    captionShadow: "0 2px 6px rgba(255,248,230,0.95)",
    displayFont: SANS,
    latinFont: MONO,
    bodyFont: SANS,
    monoFont: MONO,
    steppedFps: 12,
    imgFilter: "brightness(1.04) saturate(1.12) contrast(1.05)",
  },
  rpg: {
    id: "rpg",
    name: "RPG 冒险",
    badge: "⚔️ RPG 冒险",
    subject: "math",
    family: "游戏闯关",
    tagline: "经典深蓝白边对话框 + 勇者打怪解谜菜单",
    swatch: ["#141A46", "#FFD84A", "#4CC9F0"],
    defaultBgm: "chiptune",
    isLight: false,
    bg: "#0F1436",
    surface: "rgba(20, 26, 70, 0.95)",
    border: "#F4F4F4",
    ink: "#FFFFFF",
    muted: "#AFC2F0",
    accent: "#FFD84A",
    accentLight: "#FFF099",
    accentDeep: "#C49B1A",
    accent2: "#FF5E7E",
    highlightFill: "rgba(255, 216, 74, 0.22)",
    captionShadow: "3px 3px 0px #06091A",
    displayFont: SANS,
    latinFont: MONO,
    bodyFont: SANS,
    monoFont: MONO,
    imgFilter: "brightness(0.9) saturate(1.1) contrast(1.1)",
  },
  cards: {
    id: "cards",
    name: "卡牌对战",
    badge: "🃏 卡牌对战",
    subject: "math",
    family: "游戏闯关",
    tagline: "深绿绒牌桌 + 奶白金边出牌对决数值暴击",
    swatch: ["#0F3B2E", "#E9C46A", "#FF5A4E"],
    defaultBgm: "wonder",
    isLight: false,
    bg: "#0E362A",
    surface: "rgba(253, 247, 232, 0.96)",
    border: "#E9C46A",
    ink: "#FFF9EC",
    muted: "#A6D1C2",
    accent: "#E9C46A",
    accentLight: "#FBE29D",
    accentDeep: "#B08930",
    accent2: "#FF5A4E",
    highlightFill: "rgba(233, 196, 106, 0.24)",
    captionShadow: "0 2px 14px rgba(5,20,15,0.92)",
    displayFont: SANS,
    latinFont: MONO,
    bodyFont: SANS,
    monoFont: MONO,
    imgFilter: "brightness(0.92) saturate(1.05) contrast(1.06)",
  },
  isotype: {
    id: "isotype",
    name: "象形积木",
    badge: "🧱 象形积木",
    subject: "math",
    family: "趣味图解",
    tagline: "米白桌垫 + 具象积木盖章计数，一眼看懂规律",
    swatch: ["#EFE7D6", "#D9A21B", "#C8352B"],
    defaultBgm: "playful",
    isLight: true,
    bg: "#EFE7D6",
    surface: "rgba(255, 252, 245, 0.95)",
    border: "rgba(31, 27, 22, 0.25)",
    ink: "#1F1B16",
    muted: "#6F685D",
    accent: "#D98A16",
    accentLight: "#F2B33D",
    accentDeep: "#9C5E08",
    accent2: "#C8352B",
    highlightFill: "rgba(217, 162, 27, 0.22)",
    captionShadow: "0 1px 8px rgba(239,231,214,0.95)",
    displayFont: SANS,
    latinFont: MONO,
    bodyFont: SANS,
    monoFont: MONO,
    imgFilter: "brightness(1.02) saturate(0.95) contrast(1.04)",
  },

  // ════════════ 🔤 英语 · 明亮流行与手绘启蒙（5 套）════════════
  clay: {
    id: "clay",
    name: "黏土卡哇伊",
    badge: "🧸 黏土萌趣",
    subject: "english",
    family: "明亮流行",
    tagline: "奶油粉薄荷软糖黏土 + 笑脸豆豆 + 果冻弹跳",
    swatch: ["#FFD9E6", "#9EE6D0", "#E05A8A"],
    defaultBgm: "playful",
    isLight: true,
    bg: "#FFE3EE",
    surface: "rgba(255, 255, 255, 0.94)",
    border: "#F6A6C1",
    ink: "#3B2430",
    muted: "#7D596B",
    accent: "#E05A8A",
    accentLight: "#FF7BA9",
    accentDeep: "#B03B65",
    accent2: "#2BA88A",
    highlightFill: "rgba(158, 230, 208, 0.55)",
    captionShadow: "0 2px 0px rgba(255,255,255,0.95)",
    displayFont: SANS,
    latinFont: SANS,
    bodyFont: SANS,
    monoFont: MONO,
    imgFilter: "brightness(1.05) saturate(1.12) contrast(1.02)",
  },
  variety: {
    id: "variety",
    name: "综艺花字秀",
    badge: "🌟 综艺花字",
    subject: "english",
    family: "明亮流行",
    tagline: "明黄旋转放射底 + 白描边弹跳花字 + 贴纸",
    swatch: ["#FFD23F", "#FF3B5C", "#2D6BFF"],
    defaultBgm: "playful",
    isLight: true,
    bg: "#FFD23F",
    surface: "rgba(255, 255, 255, 0.96)",
    border: "#2B1B5A",
    ink: "#2B1B5A",
    muted: "#5A448E",
    accent: "#FF3B5C",
    accentLight: "#FF6B85",
    accentDeep: "#C71D3C",
    accent2: "#2D6BFF",
    highlightFill: "rgba(255, 255, 255, 0.85)",
    captionShadow: "3px 3px 0px #2B1B5A",
    displayFont: SANS,
    latinFont: SANS,
    bodyFont: SANS,
    monoFont: MONO,
    imgFilter: "brightness(1.04) saturate(1.18) contrast(1.06)",
  },
  journal: {
    id: "journal",
    name: "英语手账本",
    badge: "📒 英语手账",
    subject: "english",
    family: "明亮流行",
    tagline: "点阵笔记本 + 彩色和纸胶带 + 便利贴荧光笔",
    swatch: ["#FBF8F1", "#FFE873", "#2D5BD8"],
    defaultBgm: "playful",
    isLight: true,
    bg: "#FBF8F1",
    surface: "rgba(255, 253, 245, 0.96)",
    border: "#D8CEBC",
    ink: "#2B2B2B",
    muted: "#6B655B",
    accent: "#2D5BD8",
    accentLight: "#5480F5",
    accentDeep: "#1B3EA0",
    accent2: "#E85D75",
    highlightFill: "rgba(255, 232, 115, 0.72)",
    captionShadow: "0 1px 6px rgba(251,248,241,0.95)",
    displayFont: KAITI,
    latinFont: SANS,
    bodyFont: SANS,
    monoFont: MONO,
    imgFilter: "brightness(1.02) saturate(1.04) contrast(1.03)",
  },
  memphis: {
    id: "memphis",
    name: "孟菲斯波普",
    badge: "🎨 孟菲斯波普",
    subject: "english",
    family: "明亮流行",
    tagline: "奶油波普几何积木 + 粗黑描边硬投影拼词",
    swatch: ["#FFF4E0", "#FF5D8F", "#2EC4B6"],
    defaultBgm: "playful",
    isLight: true,
    bg: "#FFF4E0",
    surface: "#FFFFFF",
    border: "#111111",
    ink: "#141414",
    muted: "#57524A",
    accent: "#FF5D8F",
    accentLight: "#FF85AB",
    accentDeep: "#C93463",
    accent2: "#2EC4B6",
    highlightFill: "rgba(255, 201, 60, 0.65)",
    captionShadow: "3px 3px 0px #FFC93C",
    displayFont: SANS,
    latinFont: SANS,
    bodyFont: SANS,
    monoFont: MONO,
    imgFilter: "brightness(1.03) saturate(1.15) contrast(1.06)",
  },
  sketch: {
    id: "sketch",
    name: "彩笔手绘本",
    badge: "✏️ 彩笔手绘",
    subject: "english",
    family: "手绘绘本",
    tagline: "米白绘本纸 + 铅笔勾线 + 暖彩马克笔手写",
    swatch: ["#FBF8F2", "#E46A4A", "#F2C14E"],
    defaultBgm: "calm",
    isLight: true,
    bg: "#FBF8F2",
    surface: "rgba(255, 253, 248, 0.95)",
    border: "#C9C0B0",
    ink: "#23201C",
    muted: "#6B645A",
    accent: "#D7392B",
    accentLight: "#E86255",
    accentDeep: "#9C2117",
    accent2: "#2A7B88",
    highlightFill: "rgba(242, 193, 78, 0.45)",
    captionShadow: "0 1px 6px rgba(251,248,242,0.95)",
    displayFont: KAITI,
    latinFont: SANS,
    bodyFont: KAITI,
    monoFont: MONO,
    strokeFilter: "url(#vibeChalkFilter)",
    imgFilter: "brightness(1.03) saturate(1.02) contrast(1.04)",
  },

  // ════════════ 经典保留风格（向下兼容历史任务）════════════
  "obsidian-gold": {
    id: "obsidian-gold",
    name: "暗金纪实",
    badge: "🎬 暗金纪实",
    family: "暗场概念",
    tagline: "黑曜石底 + 古铜金衬线 + 赭红点缀",
    swatch: ["#0B0A09", "#D4AF6A", "#E27A52"],
    defaultBgm: "mystery",
    isLight: false,
    bg: "#0B0A09",
    surface: "rgba(22, 17, 12, 0.78)",
    border: "rgba(212, 175, 106, 0.34)",
    ink: "#F1E7D3",
    muted: "#958A79",
    accent: "#D4AF6A",
    accentLight: "#F2D79B",
    accentDeep: "#9C7A3F",
    accent2: "#E27A52",
    highlightFill: "rgba(212, 175, 106, 0.22)",
    captionShadow: "0 2px 20px rgba(0,0,0,0.95)",
    displayFont: SERIF,
    latinFont: LATIN,
    bodyFont: SERIF,
    monoFont: MONO,
    imgFilter: "brightness(0.88) saturate(0.92) sepia(0.16) contrast(1.06)",
  },
  blueprint: {
    id: "blueprint",
    name: "蓝图专利图",
    badge: "📐 蓝图专利",
    family: "图解设计",
    tagline: "普鲁士蓝网格 + 构造尺寸线 + 红笔批注",
    swatch: ["#113A6A", "#EAF2FF", "#FF6B5B"],
    defaultBgm: "wonder",
    isLight: false,
    bg: "#113A6A",
    surface: "rgba(11, 41, 78, 0.82)",
    border: "rgba(234, 242, 255, 0.42)",
    ink: "#F0F6FF",
    muted: "#9EC0E6",
    accent: "#EAF2FF",
    accentLight: "#FFFFFF",
    accentDeep: "#7FA9D6",
    accent2: "#FF6B5B",
    highlightFill: "rgba(255, 107, 91, 0.22)",
    captionShadow: "0 2px 14px rgba(8,26,52,0.95)",
    displayFont: MONO,
    latinFont: MONO,
    bodyFont: SANS,
    monoFont: MONO,
    imgFilter: "brightness(0.82) saturate(0.65) hue-rotate(185deg) contrast(1.12)",
  },
  chalkboard: {
    id: "chalkboard",
    name: "粉笔黑板",
    badge: "🖍️ 粉笔黑板",
    family: "图解设计",
    tagline: "墨绿黑板 + 粉笔肌理 + 楷体板书",
    swatch: ["#173731", "#F5D76E", "#F28B82"],
    defaultBgm: "calm",
    isLight: false,
    bg: "#173731",
    surface: "rgba(17, 42, 37, 0.84)",
    border: "rgba(238, 236, 227, 0.36)",
    ink: "#F1EFE6",
    muted: "#A6BEB7",
    accent: "#F5D76E",
    accentLight: "#FFF0A6",
    accentDeep: "#C2A445",
    accent2: "#F28B82",
    highlightFill: "rgba(245, 215, 110, 0.2)",
    captionShadow: "0 2px 10px rgba(8,22,19,0.9)",
    displayFont: KAITI,
    latinFont: KAITI,
    bodyFont: KAITI,
    monoFont: MONO,
    strokeFilter: "url(#vibeChalkFilter)",
    imgFilter: "brightness(0.85) saturate(0.85) contrast(1.08)",
  },
  "neon-cyber": {
    id: "neon-cyber",
    name: "霓虹赛博",
    badge: "⚡ 霓虹赛博",
    family: "暗场概念",
    tagline: "深紫雨夜 + 青/品红霓虹灯管",
    swatch: ["#100622", "#00F0FF", "#FF2BD6"],
    defaultBgm: "synthwave",
    isLight: false,
    bg: "#070512",
    surface: "rgba(16, 9, 34, 0.84)",
    border: "rgba(0, 240, 255, 0.42)",
    ink: "#F4F2FF",
    muted: "#9F92C4",
    accent: "#00F0FF",
    accentLight: "#8AF8FF",
    accentDeep: "#0099B8",
    accent2: "#FF2BD6",
    highlightFill: "rgba(255, 43, 214, 0.24)",
    captionShadow: "0 0 16px rgba(0,240,255,0.45)",
    displayFont: SANS,
    latinFont: MONO,
    bodyFont: SANS,
    monoFont: MONO,
    imgFilter: "brightness(0.86) saturate(1.18) contrast(1.12)",
  },
  editorial: {
    id: "editorial",
    name: "瑞士杂志",
    badge: "📰 瑞士杂志",
    family: "印刷纸艺",
    tagline: "暖白新闻纸 + 刊头双线 + 浓墨红块",
    swatch: ["#F6F1E7", "#1E1B17", "#B3261E"],
    defaultBgm: "calm",
    isLight: true,
    bg: "#F6F1E7",
    surface: "#EDE5D6",
    border: "rgba(30, 27, 23, 0.28)",
    ink: "#1E1B17",
    muted: "#6B6257",
    accent: "#B3261E",
    accentLight: "#D63A31",
    accentDeep: "#7F1914",
    accent2: "#1E1B17",
    highlightFill: "rgba(179, 38, 30, 0.14)",
    captionShadow: "0 1px 10px rgba(246,241,231,0.92)",
    displayFont: SERIF,
    latinFont: LATIN,
    bodyFont: SERIF,
    monoFont: MONO,
    imgFilter: "brightness(0.98) saturate(0.88) contrast(1.08)",
  },
  investigation: {
    id: "investigation",
    name: "视觉调查",
    badge: "🔍 视觉调查",
    family: "剪辑纪实",
    tagline: "暗房灯台 + 拍立得证物 + 荧光划线",
    swatch: ["#101216", "#FFD60A", "#FF3B30"],
    defaultBgm: "tension",
    isLight: false,
    bg: "#101216",
    surface: "rgba(26, 29, 36, 0.88)",
    border: "rgba(239, 230, 208, 0.28)",
    ink: "#F3EDE0",
    muted: "#959CA8",
    accent: "#FFD60A",
    accentLight: "#FFE766",
    accentDeep: "#B89700",
    accent2: "#FF3B30",
    highlightFill: "rgba(255, 214, 10, 0.34)",
    captionShadow: "0 2px 18px rgba(0,0,0,0.96)",
    displayFont: SERIF,
    latinFont: MONO,
    bodyFont: SERIF,
    monoFont: MONO,
    imgFilter: "brightness(0.92) saturate(0.82) contrast(1.12)",
  },
};

export const VIBE_STYLE_LIST: VibeStyleSpec[] = Object.values(VIBE_STYLES);

export function getStylesForSubject(subject: K12Subject): VibeStyleSpec[] {
  return SUBJECT_META[subject].styles.map((id) => VIBE_STYLES[id]);
}

export function resolveVibeStyle(id?: string | null): VibeStyleSpec {
  if (id && id in VIBE_STYLES) return VIBE_STYLES[id as VibeStyleId];
  return VIBE_STYLES["gufeng"];
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

const GRAIN_URI =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 0.95  0 0 0 0 0.85  0 0 0 0.6 0'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>\")";

const PAPER_GRAIN_URI =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='p'><feTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.35  0 0 0 0 0.28  0 0 0 0 0.2  0 0 0 0.14 0'/></filter><rect width='100%25' height='100%25' filter='url(%23p)'/></svg>\")";

export const VibeSvgDefs: React.FC = () => (
  <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
    <defs>
      <filter id="vibeChalkFilter" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.0" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </defs>
  </svg>
);

export const VibeBackdrop: React.FC<{ styleId: VibeStyleId; sceneIndex?: number; topic?: string }> = ({
  styleId,
  sceneIndex = 0,
  topic = "",
}) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const spec = resolveVibeStyle(styleId);
  const frame = spec.steppedFps
    ? Math.floor(rawFrame / Math.max(1, Math.round(fps / spec.steppedFps))) * Math.round(fps / spec.steppedFps)
    : rawFrame;

  const particles = useMemo(() => {
    const r = seeded(20261201);
    return Array.from({ length: 48 }, () => ({
      x: r() * 1920,
      y: r() * 1080,
      size: 1.5 + r() * 3,
      speed: 0.18 + r() * 0.5,
      sway: 12 + r() * 26,
      phase: r() * Math.PI * 2,
      len: 18 + r() * 30,
    }));
  }, []);

  // ── 📖 语文 · 东方美学 5 套 ──
  if (styleId === "ink-paper") {
    const pan = Math.sin(frame / 140) * 32;
    const sealSpring = spring({ frame: frame - 8, fps, config: { damping: 14, stiffness: 120 } });
    return (
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 85% 80% at 50% 42%, #F8F3E6 0%, #EFE5D0 60%, #E0D2B6 100%)", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          <defs><filter id="inkMtn"><feGaussianBlur stdDeviation="10" /></filter></defs>
          <g transform={`translate(${pan * 0.4} 0)`} filter="url(#inkMtn)" opacity={0.14}>
            <path d="M -100 840 Q 260 560 580 720 T 1240 650 T 2020 790 L 2020 1120 L -100 1120 Z" fill="#2A2420" />
          </g>
          <g transform={`translate(${-pan * 0.7} 0)`} filter="url(#inkMtn)" opacity={0.09}>
            <path d="M -100 910 Q 420 690 880 830 T 1740 730 L 2020 1120 L -100 1120 Z" fill="#3D3731" />
          </g>
          <rect x={44} y={36} width={1832} height={1008} fill="none" stroke="rgba(42,36,32,0.16)" strokeWidth={1.5} />
        </svg>
        <AbsoluteFill style={{ backgroundImage: PAPER_GRAIN_URI, opacity: 0.65 }} />
        <div
          style={{
            position: "absolute", right: 78, bottom: 54, width: 58, height: 58,
            border: "3px solid #B23A2E", borderRadius: 6, background: "rgba(178,58,46,0.1)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontFamily: SERIF, fontSize: 22, fontWeight: 800, color: "#B23A2E",
            transform: `scale(${interpolate(sealSpring, [0, 1], [1.7, 1])}) rotate(-4deg)`,
            opacity: Math.min(1, sealSpring * 1.2),
          }}
        >
          知映
        </div>
      </AbsoluteFill>
    );
  }

  if (styleId === "qinghua") {
    const ripple = Math.sin(frame / 45) * 18;
    return (
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 80% 75% at 50% 48%, #FFFFFF 0%, #F7F6F1 60%, #E7EEF8 100%)", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          <defs>
            <radialGradient id="qhBloom" cx="15%" cy="18%" r="45%">
              <stop offset="0%" stopColor="#1C3F94" stopOpacity={0.14} />
              <stop offset="100%" stopColor="#1C3F94" stopOpacity={0} />
            </radialGradient>
            <radialGradient id="qhBloom2" cx="86%" cy="82%" r="42%">
              <stop offset="0%" stopColor="#1C3F94" stopOpacity={0.15} />
              <stop offset="100%" stopColor="#1C3F94" stopOpacity={0} />
            </radialGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#qhBloom)" />
          <rect width={1920} height={1080} fill="url(#qhBloom2)" />
          {/* 青花双线回纹瓷框 */}
          <rect x={44} y={36} width={1832} height={1008} fill="none" stroke="#1C3F94" strokeOpacity={0.48} strokeWidth={3} />
          <rect x={56} y={48} width={1808} height={984} fill="none" stroke="#1C3F94" strokeOpacity={0.22} strokeWidth={1.5} strokeDasharray="14 6" />
          {/* 底部青花海浪云纹 */}
          <g opacity={0.16} transform={`translate(${ripple} 0)`}>
            <path d="M-60,960 Q140,860 340,960 T740,960 T1140,960 T1540,960 T1980,960 L1980,1080 L-60,1080 Z" fill="#1C3F94" />
            <path d="M-60,995 Q160,910 380,995 T820,995 T1260,995 T1700,995 T2020,995 L2020,1080 L-60,1080 Z" fill="#3761C4" />
          </g>
        </svg>
        <div
          style={{
            position: "absolute", right: 78, bottom: 52, width: 56, height: 56,
            border: "2.5px solid #1C3F94", borderRadius: 4,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontFamily: KAITI, fontSize: 22, fontWeight: 900, color: "#1C3F94",
          }}
        >
          青花
        </div>
      </AbsoluteFill>
    );
  }

  if (styleId === "dunhuang") {
    const glow = 0.5 + 0.5 * Math.sin(frame / 30);
    return (
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 75% 70% at 50% 45%, #5C2618 0%, #341812 58%, #1C0D0A 100%)", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          {/* 敦煌石绿+青金藻井祥云光环 */}
          <g transform={`rotate(${frame * 0.05} 960 470)`} opacity={0.2 + glow * 0.08}>
            <circle cx={960} cy={470} r={340} fill="none" stroke="#F6D37B" strokeWidth={2} strokeDasharray="10 8" />
            <circle cx={960} cy={470} r={430} fill="none" stroke="#2F6B5E" strokeWidth={12} strokeOpacity={0.5} />
            <circle cx={960} cy={470} r={520} fill="none" stroke="#F6D37B" strokeWidth={1.5} />
          </g>
          {/* 四角敦煌宝相花边框 */}
          <rect x={44} y={36} width={1832} height={1008} fill="none" stroke="#F6D37B" strokeOpacity={0.45} strokeWidth={2.5} />
          <rect x={54} y={46} width={1812} height={988} fill="none" stroke="#3B8F7C" strokeOpacity={0.55} strokeWidth={2} />
        </svg>
        <AbsoluteFill style={{ backgroundImage: GRAIN_URI, opacity: 0.1, mixBlendMode: "screen" }} />
      </AbsoluteFill>
    );
  }

  if (styleId === "scroll") {
    const openP = interpolate(frame, [0, 24], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    return (
      <AbsoluteFill style={{ background: "#2A1E15", overflow: "hidden" }}>
        {/* 中央绢本画心（随入场展开） */}
        <div
          style={{
            position: "absolute",
            left: 56, right: 56, top: 34, bottom: 34,
            background: "radial-gradient(ellipse 85% 80% at 50% 48%, #EFE4C8 0%, #DFCFAF 68%, #CBB891 100%)",
            boxShadow: "inset 0 0 60px rgba(70,48,24,0.28)",
            transform: `scaleX(${0.92 + 0.08 * openP})`,
          }}
        >
          <AbsoluteFill style={{ backgroundImage: PAPER_GRAIN_URI, opacity: 0.6 }} />
          <div style={{ position: "absolute", inset: 18, border: "1.5px solid rgba(158,43,31,0.34)" }} />
        </div>
        {/* 左右红木画轴 */}
        <div style={{ position: "absolute", left: 16, top: 18, bottom: 18, width: 42, borderRadius: 12, background: "linear-gradient(90deg, #3A2214, #704328 50%, #3A2214)", boxShadow: "6px 0 24px rgba(0,0,0,0.6)" }} />
        <div style={{ position: "absolute", right: 16, top: 18, bottom: 18, width: 42, borderRadius: 12, background: "linear-gradient(90deg, #3A2214, #704328 50%, #3A2214)", boxShadow: "-6px 0 24px rgba(0,0,0,0.6)" }} />
      </AbsoluteFill>
    );
  }

  // ── 🔢 数学 · 游戏闯关 5 套 ──
  if (styleId === "pixel") {
    const coins = Math.min(999, 10 + sceneIndex * 25 + Math.floor(frame / 18));
    return (
      <AbsoluteFill style={{ background: "linear-gradient(180deg, #0D0B1F 0%, #1B1540 58%, #281B4A 100%)", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          {particles.slice(0, 34).map((p, i) => {
            if (Math.floor(frame / 12 + i) % 3 === 0) return null;
            return <rect key={i} x={Math.floor(p.x / 8) * 8} y={Math.floor((p.y * 0.72) / 8) * 8} width={6} height={6} fill={i % 4 === 0 ? "#FFD23F" : "#8BE9FD"} opacity={0.68} />;
          })}
          <rect x={0} y={1028} width={1920} height={52} fill="#2A204E" />
          <rect x={0} y={1022} width={1920} height={6} fill="#FFD23F" opacity={0.8} />
        </svg>
        <div style={{ position: "absolute", left: 72, right: 72, top: 24, display: "flex", justifyContent: "space-between", fontFamily: MONO, fontSize: 20, fontWeight: 900, letterSpacing: 3, color: "#FFF8E7", textShadow: "3px 3px 0 #090714" }}>
          <span>STAGE 1-{sceneIndex + 1}</span>
          <span style={{ color: "#FFD23F" }}>★ COIN × {String(coins).padStart(3, "0")}</span>
          <span style={{ color: "#FF4D6D" }}>HP ♥♥♥♥♥</span>
        </div>
      </AbsoluteFill>
    );
  }

  if (styleId === "farm") {
    const cloudX = (frame * 1.1) % 2100 - 150;
    const goldCount = 50 + sceneIndex * 30 + Math.floor(frame / 15) * 5;
    return (
      <AbsoluteFill style={{ background: "linear-gradient(180deg, #74C7EE 0%, #B8E7FA 55%, #84C958 55%, #5A9D39 100%)", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          {/* 像素蓬松白云 */}
          <g transform={`translate(${cloudX} 95)`} fill="#FFFFFF" opacity={0.9}>
            <rect x={0} y={24} width={150} height={36} /><rect x={28} y={0} width={92} height={30} />
          </g>
          <g transform={`translate(${(cloudX + 860) % 2100 - 150} 150)`} fill="#FFFFFF" opacity={0.85}>
            <rect x={0} y={20} width={120} height={30} /><rect x={22} y={0} width={76} height={24} />
          </g>
          {/* 远山绿丘与木栅栏 */}
          <path d="M0,620 Q340,510 720,595 T1480,570 T1920,610 L1920,1080 L0,1080 Z" fill="#6BB344" />
          {Array.from({ length: 24 }, (_, i) => (
            <rect key={i} x={i * 84 + 14} y={625} width={18} height={68} fill="#8B5A2B" />
          ))}
          <rect x={0} y={644} width={1920} height={12} fill="#A6703D" />
          <rect x={0} y={672} width={1920} height={12} fill="#A6703D" />
          {/* 小花小苹果点缀 */}
          {[140, 390, 680, 1240, 1520, 1780].map((x, i) => (
            <g key={x} transform={`translate(${x} ${760 + (i % 3) * 55})`}>
              <circle cx={0} cy={0} r={10} fill={i % 2 === 0 ? "#FF6B6B" : "#FFD93D"} />
              <circle cx={0} cy={0} r={4} fill="#FFF" />
            </g>
          ))}
        </svg>
        {/* 右上角星露谷风木框时钟/金币 HUD */}
        <div
          style={{
            position: "absolute", right: 56, top: 30, padding: "10px 22px",
            background: "#FDF3D6", border: "4px solid #8B5A2B", borderRadius: 10,
            boxShadow: "4px 4px 0 rgba(58,37,18,0.45)",
            fontFamily: MONO, fontSize: 18, fontWeight: 900, color: "#4A2E14",
            display: "flex", gap: 18,
          }}
        >
          <span>☀️ DAY {sceneIndex + 1}</span>
          <span style={{ color: "#D97706" }}>🪙 {goldCount} G</span>
        </div>
      </AbsoluteFill>
    );
  }

  if (styleId === "rpg") {
    return (
      <AbsoluteFill style={{ background: "linear-gradient(180deg, #090C24 0%, #172054 58%, #0E1330 100%)", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          {/* 像素地城砖纹与星光 */}
          {particles.slice(0, 28).map((p, i) => (
            <rect key={i} x={Math.floor(p.x / 10) * 10} y={Math.floor((p.y * 0.55) / 10) * 10} width={6} height={6} fill="#FFD84A" opacity={0.45} />
          ))}
          <rect x={36} y={32} width={1848} height={1016} fill="none" stroke="#F4F4F4" strokeWidth={4} />
          <rect x={44} y={40} width={1832} height={1000} fill="none" stroke="#4CC9F0" strokeOpacity={0.5} strokeWidth={2} />
        </svg>
        <div style={{ position: "absolute", left: 66, top: 48, padding: "6px 18px", background: "#141A46", border: "3px solid #F4F4F4", fontFamily: MONO, fontSize: 18, fontWeight: 900, color: "#FFD84A" }}>
          ⚔️ QUEST 0{sceneIndex + 1} · LV.99 数学勇者
        </div>
      </AbsoluteFill>
    );
  }

  if (styleId === "cards") {
    return (
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 75% 70% at 50% 48%, #185745 0%, #0E362A 62%, #072018 100%)", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          <rect x={54} y={42} width={1812} height={996} rx={36} fill="none" stroke="#E9C46A" strokeOpacity={0.42} strokeWidth={3} strokeDasharray="16 10" />
          <circle cx={960} cy={520} r={240} fill="none" stroke="#E9C46A" strokeOpacity={0.14} strokeWidth={2} />
        </svg>
        <div style={{ position: "absolute", right: 78, top: 56, fontFamily: MONO, fontSize: 17, fontWeight: 800, color: "#E9C46A", letterSpacing: 3 }}>
          🃏 ROUND {sceneIndex + 1} · BATTLE TABLE
        </div>
      </AbsoluteFill>
    );
  }

  if (styleId === "isotype") {
    return (
      <AbsoluteFill style={{ backgroundColor: "#EFE7D6", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          <defs>
            <pattern id="isoDots" width={36} height={36} patternUnits="userSpaceOnUse">
              <circle cx={18} cy={18} r={1.6} fill="rgba(31,27,22,0.12)" />
            </pattern>
          </defs>
          <rect width={1920} height={1080} fill="url(#isoDots)" />
          <line x1={80} y1={96} x2={1840} y2={96} stroke="#1F1B16" strokeOpacity={0.2} strokeWidth={2} />
        </svg>
        <div style={{ position: "absolute", right: 84, top: 44, fontFamily: MONO, fontSize: 16, fontWeight: 800, color: "#8F877A", letterSpacing: 2 }}>
          🧱 1 BLOCK = 1 UNIT · VISUAL MATH
        </div>
      </AbsoluteFill>
    );
  }

  // ── 🔤 英语 · 明亮流行与手绘 5 套 ──
  if (styleId === "clay") {
    const bob = Math.sin(frame / 18) * 10;
    return (
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 85% 80% at 50% 42%, #FFF0F6 0%, #FFD9E6 65%, #FFC4D9 100%)", overflow: "hidden" }}>
        {/* 软萌 3D 黏土装饰球与豆豆笑脸 */}
        <div style={{ position: "absolute", left: 70, top: 110 + bob, width: 130, height: 130, borderRadius: 42, background: "#9EE6D0", boxShadow: "inset -10px -12px 18px rgba(43,168,138,0.35), inset 10px 10px 18px rgba(255,255,255,0.7), 0 14px 0 rgba(224,90,138,0.18)" }} />
        <div style={{ position: "absolute", right: 90, top: 140 - bob, width: 110, height: 110, borderRadius: "50%", background: "#FFE08A", boxShadow: "inset -8px -10px 16px rgba(217,140,20,0.3), inset 8px 8px 16px rgba(255,255,255,0.75), 0 12px 0 rgba(224,90,138,0.16)" }} />
        <div style={{ position: "absolute", left: 160, bottom: 130 - bob * 0.7, width: 92, height: 92, borderRadius: 28, background: "#C9B6FF", boxShadow: "inset -8px -10px 14px rgba(100,80,190,0.28), inset 8px 8px 14px rgba(255,255,255,0.72)", transform: "rotate(12deg)" }} />
        <div style={{ position: "absolute", right: 150, bottom: 140 + bob * 0.8, width: 104, height: 104, borderRadius: 34, background: "#B9E3FF", boxShadow: "inset -8px -10px 14px rgba(56,140,210,0.28), inset 8px 8px 14px rgba(255,255,255,0.75)", transform: "rotate(-10deg)" }} />
      </AbsoluteFill>
    );
  }

  if (styleId === "variety") {
    return (
      <AbsoluteFill style={{ backgroundColor: "#FFD23F", overflow: "hidden" }}>
        {/* 旋转综艺放射条纹 */}
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          <g transform={`rotate(${frame * 0.25} 960 540)`} opacity={0.28}>
            {Array.from({ length: 16 }, (_, i) => (
              <polygon
                key={i}
                points="960,540 880,-600 1040,-600"
                fill="#FFFFFF"
                transform={`rotate(${i * 22.5} 960 540)`}
              />
            ))}
          </g>
        </svg>
        <div style={{ position: "absolute", left: 32, right: 32, top: 28, bottom: 28, border: "6px solid #2B1B5A", borderRadius: 24, pointerEvents: "none" }} />
      </AbsoluteFill>
    );
  }

  if (styleId === "journal") {
    return (
      <AbsoluteFill style={{ backgroundColor: "#FBF8F1", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          <defs>
            <pattern id="jDots" width={32} height={32} patternUnits="userSpaceOnUse">
              <circle cx={16} cy={16} r={1.8} fill="#C8C0B2" />
            </pattern>
          </defs>
          <rect width={1920} height={1080} fill="url(#jDots)" />
        </svg>
        {/* 顶部和纸胶带装饰 */}
        <div style={{ position: "absolute", left: 90, top: 24, width: 220, height: 32, background: "rgba(255,179,199,0.72)", transform: "rotate(-2deg)" }} />
        <div style={{ position: "absolute", right: 110, top: 28, width: 240, height: 32, background: "rgba(158,230,208,0.78)", transform: "rotate(1.8deg)" }} />
        <div style={{ position: "absolute", left: 74, top: 90, bottom: 90, width: 3, background: "rgba(232,93,117,0.35)" }} />
      </AbsoluteFill>
    );
  }

  if (styleId === "memphis") {
    const rot = frame * 0.4;
    return (
      <AbsoluteFill style={{ backgroundColor: "#FFF4E0", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          {/* 漂浮波普几何图形：锯齿、空心三角、撞色圆 */}
          <circle cx={140} cy={180} r={48} fill="#FF5D8F" stroke="#111" strokeWidth={5} />
          <polygon points="1760,110 1830,225 1690,225" fill="#2EC4B6" stroke="#111" strokeWidth={5} transform={`rotate(${rot * 0.4} 1760 180)`} />
          <rect x={1690} y={810} width={76} height={76} fill="#FFC93C" stroke="#111" strokeWidth={5} transform={`rotate(${-rot * 0.35} 1728 848)`} />
          <polyline points="80,860 120,820 160,860 200,820 240,860" fill="none" stroke="#2E86DE" strokeWidth={8} strokeLinecap="round" />
          <circle cx={1780} cy={490} r={24} fill="none" stroke="#FF5D8F" strokeWidth={6} />
        </svg>
      </AbsoluteFill>
    );
  }

  if (styleId === "sketch") {
    return (
      <AbsoluteFill style={{ backgroundColor: "#FBF8F2", overflow: "hidden" }}>
        <AbsoluteFill style={{ backgroundImage: PAPER_GRAIN_URI, opacity: 0.45 }} />
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          {/* 轻铅笔绘本画框 + 暖色马克笔角标涂抹 */}
          <rect x={48} y={40} width={1824} height={1000} fill="none" stroke="#B9B2A6" strokeWidth={2} strokeDasharray="10 6" />
          <path d="M90,90 Q180,78 290,94" fill="none" stroke="#F2C14E" strokeOpacity={0.55} strokeWidth={24} strokeLinecap="round" />
          <path d="M1610,980 Q1710,965 1820,982" fill="none" stroke="#E46A4A" strokeOpacity={0.35} strokeWidth={22} strokeLinecap="round" />
        </svg>
      </AbsoluteFill>
    );
  }

  // ── 经典保留背景 ──
  if (styleId === "blueprint") {
    const scanY = (frame * 2.2) % 1080;
    return (
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 80% 75% at 50% 45%, #164C88 0%, #103766 60%, #0B2547 100%)", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          <defs>
            <pattern id="bpGrid40" width={40} height={40} patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(234,242,255,0.1)" strokeWidth={1} /></pattern>
            <pattern id="bpGrid200" width={200} height={200} patternUnits="userSpaceOnUse"><rect width={200} height={200} fill="url(#bpGrid40)" /><path d="M 200 0 L 0 0 0 200" fill="none" stroke="rgba(234,242,255,0.22)" strokeWidth={1.4} /></pattern>
          </defs>
          <rect width={1920} height={1080} fill="url(#bpGrid200)" />
          <rect x={42} y={36} width={1836} height={1008} fill="none" stroke="rgba(234,242,255,0.55)" strokeWidth={2} />
          <line x1={50} y1={scanY} x2={1870} y2={scanY} stroke="rgba(234,242,255,0.12)" strokeWidth={1.5} />
        </svg>
      </AbsoluteFill>
    );
  }

  if (styleId === "chalkboard") {
    return (
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 78% 72% at 50% 45%, #235047 0%, #173832 58%, #0E2420 100%)", overflow: "hidden" }}>
        <AbsoluteFill style={{ backgroundImage: GRAIN_URI, opacity: 0.11, mixBlendMode: "screen" }} />
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 22, background: "linear-gradient(180deg, #6E4A2E 0%, #4A2F1B 100%)", borderTop: "2px solid #8A6140" }} />
        <div style={{ position: "absolute", left: 160, bottom: 20, width: 64, height: 10, borderRadius: 4, background: "#EEECE3" }} />
        <div style={{ position: "absolute", left: 245, bottom: 20, width: 46, height: 10, borderRadius: 4, background: "#F5D76E" }} />
      </AbsoluteFill>
    );
  }

  if (styleId === "neon-cyber") {
    const gridShift = (frame * 2.4) % 60;
    return (
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 75% 65% at 50% 42%, #240B42 0%, #100622 55%, #05030B 100%)", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, opacity: 0.24 }}>
          {Array.from({ length: 13 }, (_, i) => <line key={`v${i}`} x1={960 + (i - 6) * 70} y1={740} x2={960 + (i - 6) * 260} y2={1080} stroke="#FF2BD6" strokeWidth={1.2} />)}
          {Array.from({ length: 8 }, (_, i) => <line key={`h${i}`} x1={0} y1={740 + Math.pow((i * 60 + gridShift) / 480, 1.55) * 340} x2={1920} y2={740 + Math.pow((i * 60 + gridShift) / 480, 1.55) * 340} stroke="#00F0FF" strokeWidth={1} strokeOpacity={0.65} />)}
        </svg>
        <AbsoluteFill style={{ backgroundImage: "repeating-linear-gradient(180deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 3px, rgba(0,0,0,0.22) 4px)" }} />
      </AbsoluteFill>
    );
  }

  if (styleId === "editorial") {
    return (
      <AbsoluteFill style={{ backgroundColor: "#F6F1E7", overflow: "hidden" }}>
        <AbsoluteFill style={{ backgroundImage: PAPER_GRAIN_URI, opacity: 0.45 }} />
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          <line x1={80} y1={50} x2={1840} y2={50} stroke="#1E1B17" strokeWidth={2.5} />
          <line x1={80} y1={56} x2={1840} y2={56} stroke="#1E1B17" strokeWidth={1} />
        </svg>
        <div style={{ position: "absolute", left: 82, top: 20, right: 82, display: "flex", justifyContent: "space-between", fontFamily: MONO, fontSize: 13, letterSpacing: 3, color: "#524A40", fontWeight: 700 }}>
          <span>VIBE REVIEW</span>
          <span>{(topic || "ESSAY").slice(0, 20)} · P.{String(sceneIndex + 1).padStart(2, "0")}</span>
        </div>
      </AbsoluteFill>
    );
  }

  if (styleId === "investigation") {
    return (
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 68% 62% at 50% 45%, #1E242E 0%, #12151B 58%, #090B0E 100%)", overflow: "hidden" }}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          <path d="M 64 104 L 64 56 L 112 56 M 1856 104 L 1856 56 L 1808 56 M 64 976 L 64 1024 L 112 1024 M 1856 976 L 1856 1024 L 1808 1024" fill="none" stroke="rgba(255,214,10,0.45)" strokeWidth={2.5} />
        </svg>
        <AbsoluteFill style={{ backgroundImage: GRAIN_URI, opacity: 0.06, mixBlendMode: "screen" }} />
      </AbsoluteFill>
    );
  }

  // 默认：gufeng / obsidian-gold 暗金电影底
  return (
    <AbsoluteFill style={{ backgroundColor: "#0B0A09", overflow: "hidden" }}>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 70% 60% at 50% 46%, rgba(92, 68, 38, 0.38) 0%, rgba(11, 10, 9, 0) 75%)" }} />
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, opacity: 0.075 }}>
        <g transform={`rotate(${frame * 0.02} 960 540)`}>
          {[260, 420, 600, 820].map((r, i) => <circle key={r} cx={960} cy={540} r={r} fill="none" stroke="#D4AF6A" strokeWidth={1} strokeDasharray={i % 2 === 0 ? "2 10" : "none"} />)}
        </g>
      </svg>
      <AbsoluteFill style={{ backgroundImage: GRAIN_URI, opacity: 0.075, mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};
