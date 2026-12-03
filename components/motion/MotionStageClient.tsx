"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Player, type PlayerRef } from "@remotion/player";
import { DEMO_LESSONS } from "./demoLessons";
import { MotionLesson } from "./MotionLesson";
import { Mp4ExportButton } from "./Mp4ExportButton";
import {
  computeTimeline,
  type BgmMood,
  type K12Grade,
  type K12Subject,
  type MotionLessonData,
  type MotionStyleMode,
  type VibeStyleId,
} from "./types";
import { getStylesForSubject, SUBJECT_META, VIBE_STYLES } from "./vibeStyles";

const SPEEDS = [0.75, 1, 1.25, 1.5, 2, 3];
const BGM_OPTIONS: Array<{ id: "auto" | BgmMood | "off"; label: string }> = [
  { id: "auto", label: "随画风自动" },
  { id: "guzheng", label: "东方古筝（语文）" },
  { id: "chiptune", label: "8-bit 芯片乐（数学）" },
  { id: "playful", label: "欢快木琴（英语/启蒙）" },
  { id: "mystery", label: "悬疑钢琴" },
  { id: "wonder", label: "宏大探索" },
  { id: "calm", label: "沉静哲思" },
  { id: "off", label: "关闭 BGM" },
];
const VOICES = [
  { id: "zh-CN-XiaoxiaoNeural", label: "晓晓 · 亲切女声（微软免费 ¥0）" },
  { id: "zh-CN-YunxiNeural", label: "云希 · 活力少年（微软免费 ¥0）" },
  { id: "zh-CN-YunjianNeural", label: "云健 · 故事男声（微软免费 ¥0）" },
  { id: "zh-CN-XiaoyiNeural", label: "晓伊 · 柔和女声（微软免费 ¥0）" },
  { id: "en-US-AnaNeural", label: "Ana · 英语童声（英语课自动双语混配 ¥0）" },
  { id: "none", label: "无旁白 · 纯 BGM + 音效（语文不可选）" },
  { id: "stella", label: "海星 · 女声（DeepSeek 付费备用）" },
  { id: "tide", label: "暗潮 · 男声（DeepSeek 付费备用）" },
];

interface TokenUsageInfo {
  calls: number;
  cacheHitTokens: number;
  cacheMissTokens: number;
  outputTokens: number;
  hitRatePct: number;
  pricingPeriod?: string;
  estimatedCostYuan: number;
}

interface HistoryLessonItem {
  task_id: string;
  query: string;
  category: string;
  sceneCount: number;
  voiced: boolean;
  createdAt: string;
}

const FEATURED_DEMO_IDS = [
  "demo-chinese-caochuan",
  "demo-math-chicken-rabbit",
  "demo-english-phonics",
  "demo-story-shangyang",
];

export const MotionStageClient: React.FC = () => {
  const searchParams = useSearchParams();
  const isEmbed = searchParams.get("embed") === "1";
  const initialTaskId = searchParams.get("task_id") || "";
  const presetParam = searchParams.get("preset") || "";
  const initialQueryParam = (searchParams.get("q") || "").trim();
  const initialSubjectParam = searchParams.get("subject") || "";
  const initialGradeParam = searchParams.get("grade") || "";
  const initialStyleParam = searchParams.get("style") || "";
  const autoGenParam = searchParams.get("autogen") === "1";

  const resolvedInitialSubject: K12Subject =
    initialSubjectParam === "math" || initialSubjectParam === "english" || initialSubjectParam === "chinese"
      ? initialSubjectParam
      : "chinese";
  const resolvedInitialGrade: K12Grade =
    initialGradeParam === "kindergarten" || initialGradeParam === "primary"
      ? initialGradeParam
      : "primary";
  const resolvedInitialStyle: "auto" | VibeStyleId =
    initialStyleParam && initialStyleParam in VIBE_STYLES
      ? (initialStyleParam as VibeStyleId)
      : "auto";

  const initialLesson = useMemo(() => {
    const matched = DEMO_LESSONS.find((l) => l.id === presetParam);
    return matched || DEMO_LESSONS[0];
  }, [presetParam]);

  const [lesson, setLesson] = useState<MotionLessonData>(initialLesson);
  const [activeTaskId, setActiveTaskId] = useState<string>(initialTaskId);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Clean K12 Subject-First Generation Controls
  const [grade, setGrade] = useState<K12Grade>(resolvedInitialGrade);
  const [subject, setSubject] = useState<K12Subject>(resolvedInitialSubject);
  const [selectedStyle, setSelectedStyle] = useState<"auto" | VibeStyleId>(resolvedInitialStyle);
  const [genQuery, setGenQuery] = useState(initialQueryParam);
  const autoGenFiredRef = useRef(false);
  const autoSubjectRef = useRef(initialSubjectParam === "auto" || (!initialSubjectParam && Boolean(initialQueryParam)));
  const [autoDetectedInfo, setAutoDetectedInfo] = useState("");

  // Advanced Settings Drawer (kept tidy & out of the way!)
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(initialLesson, null, 2));
  const [jsonError, setJsonError] = useState("");

  const [genStyleMode, setGenStyleMode] = useState<MotionStyleMode>("story");
  const [genVoice, setGenVoice] = useState<string>(SUBJECT_META[resolvedInitialSubject].defaultVoice);
  const [genWebSearch, setGenWebSearch] = useState(true);
  const [genImages, setGenImages] = useState(false);
  const [storybookMode, setStorybookMode] = useState(false);
  const [showCompanion, setShowCompanion] = useState(true);
  const [bgmChoice, setBgmChoice] = useState<"auto" | BgmMood | "off">("auto");
  const [customBgmUrl, setCustomBgmUrl] = useState<string | null>(null);
  const [customBgmName, setCustomBgmName] = useState<string>("");
  const [previewStyleOverride, setPreviewStyleOverride] = useState<"auto" | VibeStyleId>("auto");

  // Generation runtime status
  const [generating, setGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState(0);
  const [genStageText, setGenStageText] = useState("");
  const [genError, setGenError] = useState("");
  const [remoteStatus, setRemoteStatus] = useState("");
  const [activeModel, setActiveModel] = useState("");
  const [tokenUsage, setTokenUsage] = useState<TokenUsageInfo | null>(null);
  const [historyItems, setHistoryItems] = useState<HistoryLessonItem[]>([]);
  const [staleServerWarn, setStaleServerWarn] = useState(false);
  const [assetBankStats, setAssetBankStats] = useState<{
    seedSprites: number;
    vectorBankCount?: number;
    cachedImages: number;
    totalSearchable?: number;
  } | null>(null);
  const [assetDrawerOpen, setAssetDrawerOpen] = useState(false);
  const [assetSearchQuery, setAssetSearchQuery] = useState("恐龙");
  const [assetSearchItems, setAssetSearchItems] = useState<Array<{ id: string; title: string; url?: string; source?: string }>>([]);

  const runAssetSearch = useCallback((q: string) => {
    const clean = q.trim();
    if (!clean) return;
    fetch(`/api/v1/assets/search?q=${encodeURIComponent(clean)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => {
        if (Array.isArray(p?.data?.items)) {
          setAssetSearchItems(p.data.items.filter((x: { url?: string }) => Boolean(x.url)).slice(0, 12));
        }
      })
      .catch(() => {});
  }, []);

  const playerRef = useRef<PlayerRef>(null);
  const bgmFileRef = useRef<HTMLInputElement | null>(null);
  const lastBeatKeyRef = useRef<string>("");

  const subjectMeta = SUBJECT_META[subject];
  const subjectStyles = useMemo(() => getStylesForSubject(subject), [subject]);

  const refreshHistory = useCallback(() => {
    if (isEmbed) return;
    fetch("/api/v1/motion/history")
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => {
        if (p?.data?.items && Array.isArray(p.data.items)) {
          setHistoryItems(p.data.items);
        }
      })
      .catch(() => {});
  }, [isEmbed]);

  useEffect(() => {
    refreshHistory();
    if (!isEmbed) {
      fetch("/api/v1/health", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((h) => {
          if (h && h.engineVersion !== "vibe-6.0") setStaleServerWarn(true);
        })
        .catch(() => {});
      fetch("/api/v1/assets/stats", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((p) => {
          if (p?.data) setAssetBankStats(p.data);
        })
        .catch(() => {});
    }
  }, [isEmbed, refreshHistory]);

  const handleSelectSubject = useCallback((nextSub: K12Subject) => {
    autoSubjectRef.current = false;
    setAutoDetectedInfo("");
    setSubject(nextSub);
    setSelectedStyle("auto");
    const meta = SUBJECT_META[nextSub];
    setGenVoice(meta.defaultVoice);
    if (meta.requireVoiceAndSubtitles) {
      setShowSubtitles(true);
    }
  }, []);

  const timeline = useMemo(() => computeTimeline(lesson), [lesson]);
  const hasSyncedAudio = useMemo(
    () => timeline.flatBeats.some((b) => Boolean(b.beat.audio)),
    [timeline.flatBeats],
  );

  const activeBeat = useMemo(() => {
    for (let i = 0; i < timeline.flatBeats.length; i++) {
      if (currentFrame < timeline.flatBeats[i].globalEnd) return timeline.flatBeats[i];
    }
    return timeline.flatBeats[timeline.flatBeats.length - 1] || null;
  }, [currentFrame, timeline.flatBeats]);

  // Poll remote format:3 task
  useEffect(() => {
    if (!activeTaskId) return;
    let cancelled = false;

    async function pollTask() {
      setRemoteStatus("正在连接动画任务…");
      for (let attempt = 0; attempt < 160; attempt++) {
        if (cancelled) return;
        try {
          const r = await fetch(`/api/v1/video/status?task_id=${encodeURIComponent(activeTaskId)}`, {
            cache: "no-store",
          });
          const payload = await r.json();
          if (cancelled) return;
          if (r.status === 429) {
            await new Promise((res) => setTimeout(res, 3000));
            continue;
          }
          if (!r.ok) {
            setRemoteStatus(payload?.error?.message || "未找到远端动画任务");
            setGenerating(false);
            return;
          }
          const d = payload?.data;
          if (!d || d.format !== 3) {
            setRemoteStatus("该任务非纯代码动画");
            setGenerating(false);
            return;
          }
          setGenProgress(d.progress || 0);
          if (d.model) setActiveModel(d.model);
          if (d.token_usage) setTokenUsage(d.token_usage);

          if (d.status === "failed") {
            setGenError(d.error?.message || "动画生成失败");
            setRemoteStatus("");
            setGenerating(false);
            return;
          }

          if (d.status === "slides_ready" && d.lesson && Array.isArray(d.lesson.scenes)) {
            setLesson(d.lesson);
            setJsonDraft(JSON.stringify(d.lesson, null, 2));
            if (d.lesson.subject && d.lesson.subject in SUBJECT_META) {
              setSubject(d.lesson.subject);
            }
            setPreviewStyleOverride("auto");
            setRemoteStatus("");
            setGenStageText("");
            setGenError("");
            setGenerating(false);
            setGenProgress(100);
            setCurrentFrame(0);
            refreshHistory();
            setTimeout(() => playerRef.current?.seekTo(0), 60);
            return;
          }

          let stage = "任务排队中…";
          if (d.status === "searching_web") stage = "1/4 DeepSeek 正在联网查证史料与知识要点…";
          else if (d.status === "generating_outline") stage = "2/4 正在规划 5 幕少儿分镜大纲与画风…";
          else if (d.status === "generating_pages")
            stage = `3/4 正在编排动画分镜 (${d.pages_done || 0}/${d.pages_total || 5} 幕，已开启前缀缓存省钱)…`;
          else if (d.status === "generating_images")
            stage = `正在绘制风格艺术配图 (${d.images_done || 0}/${d.images_total || 2})…`;
          else if (d.status === "generating_tts")
            stage = `4/4 微软免费人声配音与字幕对齐中 (${d.tts_done || 0}/${d.tts_total || "?"} 拍)…`;
          setGenStageText(stage);
          setRemoteStatus(stage);
        } catch {
          if (cancelled) return;
        }
        await new Promise((res) => setTimeout(res, 2000));
      }
      if (!cancelled) {
        setGenerating(false);
        setGenError("生成轮询超时，请稍后刷新重试");
      }
    }

    pollTask();
    return () => {
      cancelled = true;
    };
  }, [activeTaskId, refreshHistory]);

  const handleGenerateLive = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const q = genQuery.trim();
      if (!q || generating) return;
      setGenerating(true);
      setGenError("");
      setGenProgress(5);
      setGenStageText("正在提交给 DeepSeek 动画工坊…");

      const sendAutoSub = autoSubjectRef.current;
      const finalVoice =
        !sendAutoSub && subject === "chinese" && genVoice === "none" ? SUBJECT_META.chinese.defaultVoice : genVoice;
      if (subject === "chinese") setShowSubtitles(true);

      try {
        const res = await fetch("/api/v1/motion/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: q,
            subject: sendAutoSub ? "auto" : subject,
            grade: sendAutoSub && !initialGradeParam ? "auto" : grade,
            styleMode: genStyleMode,
            vibeStyle: selectedStyle,
            enableWebSearch: genWebSearch,
            enableImages: storybookMode || genImages,
            storybookMode,
            voice: sendAutoSub ? "" : finalVoice,
            source: "motion-stage",
          }),
        });
        const payload = await res.json();
        if (!res.ok) throw new Error(payload?.error?.message || `HTTP ${res.status}`);
        const newTaskId = payload?.data?.task_id;
        if (!newTaskId) throw new Error("接口未返回 task_id");
        const detSub = payload?.data?.subject;
        if (detSub && detSub in SUBJECT_META) {
          const typedSub = detSub as K12Subject;
          setSubject(typedSub);
          setGenVoice(payload.data.voice || SUBJECT_META[typedSub].defaultVoice);
          if (SUBJECT_META[typedSub].requireVoiceAndSubtitles) setShowSubtitles(true);
        }
        const detGrade = payload?.data?.grade;
        if (detGrade === "kindergarten" || detGrade === "primary") {
          setGrade(detGrade);
        }
        const cls = payload?.data?.classification;
        if (sendAutoSub && cls?.subjectLabel) {
          setAutoDetectedInfo(
            `✨ 已自动识别为：${cls.subjectIcon || ""} ${cls.subjectLabel} · ${cls.gradeLabel || ""}${cls.reason ? `（${cls.reason}）` : ""}`,
          );
        }
        autoSubjectRef.current = false;
        setPreviewStyleOverride("auto");
        setActiveTaskId(newTaskId);
      } catch (err) {
        setGenerating(false);
        setGenStageText("");
        setGenError(err instanceof Error ? err.message : "提交生成失败");
      }
    },
    [genImages, genQuery, genStyleMode, genVoice, genWebSearch, generating, grade, initialGradeParam, selectedStyle, storybookMode, subject],
  );

  // 从首页/探索广场带参数跳转过来时自动启动生成
  useEffect(() => {
    if (isEmbed || initialTaskId || !autoGenParam || !initialQueryParam || autoGenFiredRef.current) return;
    autoGenFiredRef.current = true;
    handleGenerateLive();
  }, [autoGenParam, handleGenerateLive, initialQueryParam, initialTaskId, isEmbed]);

  // Player listeners + watch.html iframe postMessage bridge
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const onFrame = (e: { detail: { frame: number } }) => {
      const f = e.detail.frame;
      setCurrentFrame(f);
      if (isEmbed && window.parent && window.parent !== window) {
        const beat =
          timeline.flatBeats.find((b) => f >= b.globalStart && f < b.globalEnd) ||
          timeline.flatBeats[timeline.flatBeats.length - 1];
        if (beat) {
          const key = `${beat.sceneIndex}-${beat.beatIndex}`;
          if (key !== lastBeatKeyRef.current) {
            lastBeatKeyRef.current = key;
            window.parent.postMessage(
              { type: "motion_progress", sceneIndex: beat.sceneIndex, beatIndex: beat.beatIndex, frame: f, totalFrames: timeline.totalFrames },
              window.location.origin,
            );
          }
        }
      }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => {
      setIsPlaying(false);
      if (isEmbed && window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "motion_ended" }, window.location.origin);
      }
    };
    player.addEventListener("frameupdate", onFrame);
    player.addEventListener("play", onPlay);
    player.addEventListener("pause", onPause);
    player.addEventListener("ended", onEnded);
    return () => {
      player.removeEventListener("frameupdate", onFrame);
      player.removeEventListener("play", onPlay);
      player.removeEventListener("pause", onPause);
      player.removeEventListener("ended", onEnded);
    };
  }, [isEmbed, timeline.flatBeats, timeline.totalFrames]);

  useEffect(() => {
    if (!isEmbed) return;
    const onMsg = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const msg = ev.data;
      if (!msg || typeof msg !== "object") return;
      const player = playerRef.current;
      if (msg.type === "motion_play") player?.play();
      else if (msg.type === "motion_pause") player?.pause();
      else if (msg.type === "motion_seek_scene") {
        const target =
          timeline.flatBeats.find((b) => b.sceneIndex === Number(msg.sceneIndex) && b.beatIndex === Number(msg.beatIndex || 0)) ||
          timeline.flatBeats.find((b) => b.sceneIndex === Number(msg.sceneIndex));
        if (target) {
          player?.seekTo(target.globalStart);
          if (msg.autoplay) player?.play();
        }
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [isEmbed, timeline.flatBeats]);

  const handleSelectPreset = useCallback((next: MotionLessonData) => {
    setActiveTaskId("");
    setRemoteStatus("");
    setGenError("");
    setGenerating(false);
    setTokenUsage(null);
    setLesson(next);
    setJsonDraft(JSON.stringify(next, null, 2));
    if (next.subject && next.subject in SUBJECT_META) setSubject(next.subject);
    if (next.grade) setGrade(next.grade);
    setPreviewStyleOverride("auto");
    setCurrentFrame(0);
    playerRef.current?.seekTo(0);
  }, []);

  const handleCustomBgmFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCustomBgmUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setCustomBgmName(file.name.slice(0, 20));
    if (bgmChoice === "off") setBgmChoice("auto");
    e.target.value = "";
  }, [bgmChoice]);

  const handleClearCustomBgm = useCallback(() => {
    setCustomBgmUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setCustomBgmName("");
  }, []);

  const handleApplyJson = useCallback(() => {
    try {
      const parsed = JSON.parse(jsonDraft);
      if (!parsed || parsed.version !== 3 || !Array.isArray(parsed.scenes) || !parsed.scenes.length) {
        setJsonError("JSON 必须包含 version: 3 和非空 scenes 数组");
        return;
      }
      setLesson(parsed);
      setJsonError("");
      playerRef.current?.seekTo(0);
    } catch (e) {
      setJsonError(e instanceof Error ? `JSON 语法错误：${e.message}` : "JSON 解析失败");
    }
  }, [jsonDraft]);

  const bgmOverride = bgmChoice === "auto" ? null : bgmChoice;
  const vibeStyleOverride = previewStyleOverride === "auto" ? null : previewStyleOverride;
  const effectiveSubtitles = lesson.subject === "chinese" ? true : showSubtitles;
  const inputProps = useMemo(
    () => ({ lesson, showSubtitles: effectiveSubtitles, showCompanion, bgmOverride, vibeStyleOverride, customBgmUrl }),
    [bgmOverride, customBgmUrl, effectiveSubtitles, lesson, showCompanion, vibeStyleOverride],
  );

  // Full-bleed embed mode for watch.html
  if (isEmbed) {
    return (
      <div style={{ width: "100vw", height: "100vh", background: "#000", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        <Player
          ref={playerRef}
          component={MotionLesson}
          inputProps={inputProps}
          durationInFrames={timeline.totalFrames}
          compositionWidth={lesson.width || 1920}
          compositionHeight={lesson.height || 1080}
          fps={lesson.fps || 30}
          playbackRate={playbackRate}
          controls
          clickToPlay
          allowFullscreen
          spaceKeyToPlayOrPause
          style={{ width: "100%", height: "100%" }}
        />
      </div>
    );
  }

  const featuredDemos = FEATURED_DEMO_IDS.map((id) => DEMO_LESSONS.find((l) => l.id === id)).filter(Boolean) as MotionLessonData[];
  const activeLessonStyle = vibeStyleOverride || lesson.vibeStyle || "gufeng";
  const activeStyleSpec = VIBE_STYLES[activeLessonStyle] || VIBE_STYLES.gufeng;

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "radial-gradient(circle at 20% 0%, #111A33 0%, #090D18 55%, #060911 100%)",
        color: "#F8FAFC",
        fontFamily: "var(--font-tight)",
        padding: "18px 24px 44px",
      }}
    >
      <div style={{ maxWidth: 1240, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
        {/* ════════ Zone 1: 极简单行顶栏 ════════ */}
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
            padding: "12px 18px",
            borderRadius: 16,
            background: "rgba(15, 23, 42, 0.78)",
            border: "1px solid rgba(148, 163, 184, 0.16)",
            backdropFilter: "blur(12px)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <a
              href="/search.html"
              style={{
                textDecoration: "none",
                color: "#CBD5E1",
                fontSize: 13,
                fontWeight: 700,
                padding: "6px 11px",
                borderRadius: 9,
                border: "1px solid rgba(148, 163, 184, 0.22)",
              }}
            >
              ← 返回
            </a>
            <span style={{ fontSize: 17, fontWeight: 800, letterSpacing: 0.4 }}>栈知映 · 少儿语数英动画工坊</span>
            {tokenUsage && (
              <span
                title={`缓存命中 ${tokenUsage.cacheHitTokens} / 未命中 ${tokenUsage.cacheMissTokens} / 输出 ${tokenUsage.outputTokens} tokens`}
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "3px 9px",
                  borderRadius: 999,
                  background: "rgba(251, 191, 36, 0.14)",
                  border: "1px solid rgba(251, 191, 36, 0.38)",
                  color: "#FDE68A",
                }}
              >
                ⚡ 缓存 {tokenUsage.hitRatePct}% · 约 ¥{tokenUsage.estimatedCostYuan.toFixed(3)}
              </span>
            )}
            {activeModel && (
              <span style={{ fontSize: 11, color: "#94A3B8" }}>{activeModel}</span>
            )}
            {assetBankStats && (
              <button
                type="button"
                onClick={() => {
                  const next = !assetDrawerOpen;
                  setAssetDrawerOpen(next);
                  if (next && assetSearchItems.length === 0) runAssetSearch(assetSearchQuery);
                }}
                title="点击检索预览本地统一画风矢量图库（OpenMoji CC-BY-SA-4.0 + 动画精灵）"
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: assetDrawerOpen ? "rgba(56, 189, 248, 0.24)" : "rgba(56, 189, 248, 0.12)",
                  border: "1px solid rgba(56, 189, 248, 0.36)",
                  color: "#7DD3FC",
                  cursor: "pointer",
                }}
              >
                🖼️ 本地矢量库：{(assetBankStats.totalSearchable ?? (assetBankStats.seedSprites + (assetBankStats.vectorBankCount || 0) + assetBankStats.cachedImages)).toLocaleString()} 张 🔍
              </button>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Mp4ExportButton
              lesson={lesson}
              totalFrames={timeline.totalFrames}
              showSubtitles={effectiveSubtitles}
              showCompanion={showCompanion}
              bgmOverride={bgmOverride}
              vibeStyleOverride={vibeStyleOverride}
              customBgmUrl={customBgmUrl}
            />
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              style={{
                border: `1px solid ${advancedOpen ? "rgba(56, 189, 248, 0.55)" : "rgba(148, 163, 184, 0.25)"}`,
                background: advancedOpen ? "rgba(56, 189, 248, 0.15)" : "rgba(15, 23, 42, 0.85)",
                color: advancedOpen ? "#7DD3FC" : "#CBD5E1",
                borderRadius: 10,
                padding: "7px 12px",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              ⚙️ 高级设置
            </button>
          </div>
        </header>

        {assetDrawerOpen && (
          <div
            style={{
              padding: "14px 16px",
              borderRadius: 14,
              background: "rgba(15, 23, 42, 0.85)",
              border: "1px solid rgba(56, 189, 248, 0.3)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: "#E0F2FE" }}>
                🎨 本地矢量图库检索（{assetBankStats?.vectorBankCount || 0} 张 OpenMoji 矢量 + {assetBankStats?.seedSprites || 32} 个动画精灵）
              </span>
              <input
                type="text"
                value={assetSearchQuery}
                onChange={(e) => setAssetSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    runAssetSearch(assetSearchQuery);
                  }
                }}
                placeholder="输入中/英文关键词，如 恐龙、梨、西瓜、rocket…"
                style={{
                  flex: "1 1 200px",
                  maxWidth: 280,
                  padding: "6px 10px",
                  borderRadius: 8,
                  background: "#0F172A",
                  border: "1px solid rgba(148,163,184,0.3)",
                  color: "#F8FAFC",
                  fontSize: 12,
                }}
              />
              <button
                type="button"
                onClick={() => runAssetSearch(assetSearchQuery)}
                style={{
                  border: "none",
                  borderRadius: 8,
                  padding: "6px 12px",
                  background: "#0284C7",
                  color: "#FFF",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                搜索
              </button>
              {["恐龙", "梨", "西瓜", "长颈鹿", "蝴蝶", "火箭", "熊猫", "帆船"].map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => {
                    setAssetSearchQuery(kw);
                    runAssetSearch(kw);
                  }}
                  style={{
                    border: "1px solid rgba(148,163,184,0.25)",
                    borderRadius: 999,
                    padding: "3px 9px",
                    background: "rgba(7,11,20,0.6)",
                    color: "#CBD5E1",
                    fontSize: 11,
                    cursor: "pointer",
                  }}
                >
                  {kw}
                </button>
              ))}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))", gap: 8 }}>
              {assetSearchItems.map((it) => (
                <div
                  key={it.id}
                  style={{
                    padding: "8px 6px",
                    borderRadius: 10,
                    background: "rgba(248, 250, 252, 0.06)",
                    border: "1px solid rgba(148,163,184,0.16)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  {it.url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.url} alt={it.title} style={{ width: 54, height: 54, objectFit: "contain" }} />
                  )}
                  <span style={{ fontSize: 11, color: "#E2E8F0", textAlign: "center", lineHeight: 1.25 }}>
                    {it.title.slice(0, 16)}
                  </span>
                </div>
              ))}
              {assetSearchItems.length === 0 && (
                <span style={{ fontSize: 12, color: "#94A3B8" }}>暂无匹配结果，试试输入“恐龙 / 苹果 / 帆船 / 火箭”。</span>
              )}
            </div>
          </div>
        )}

        {staleServerWarn && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 12,
              background: "rgba(245, 158, 11, 0.16)",
              border: "1px solid rgba(251, 191, 36, 0.55)",
              color: "#FDE68A",
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            ⚠️ 检测到后端仍运行旧版本进程，请在终端按 Ctrl+C 停止旧服务后重新运行 npm start，再刷新页面！
          </div>
        )}

        {/* ════════ Zone 2: 简洁 3 步少儿分科创作卡 ════════ */}
        <form
          onSubmit={handleGenerateLive}
          style={{
            borderRadius: 18,
            padding: "16px 18px",
            background: "rgba(15, 23, 42, 0.72)",
            border: "1px solid rgba(148, 163, 184, 0.18)",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {/* Row 1: 学段 + 语数英大科 Tab */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {(["chinese", "math", "english"] as K12Subject[]).map((subId) => {
                const m = SUBJECT_META[subId];
                const active = subject === subId;
                return (
                  <button
                    key={subId}
                    type="button"
                    disabled={generating}
                    onClick={() => handleSelectSubject(subId)}
                    style={{
                      border: `1.5px solid ${active ? "rgba(56, 189, 248, 0.7)" : "rgba(148, 163, 184, 0.2)"}`,
                      background: active ? "linear-gradient(135deg, rgba(14,165,233,0.22), rgba(99,102,241,0.22))" : "rgba(7, 11, 20, 0.55)",
                      color: active ? "#FFFFFF" : "#94A3B8",
                      borderRadius: 12,
                      padding: "8px 16px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <span style={{ fontSize: 16 }}>{m.icon}</span>
                    <div style={{ textAlign: "left" }}>
                      <div style={{ fontSize: 14, fontWeight: 800 }}>{m.name}</div>
                      <div style={{ fontSize: 11, opacity: 0.78 }}>{m.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6, background: "rgba(7, 11, 20, 0.65)", padding: 4, borderRadius: 11, border: "1px solid rgba(148, 163, 184, 0.18)" }}>
              {([
                { id: "kindergarten", label: "🧸 幼儿园 (3-6岁)" },
                { id: "primary", label: "🎒 小学 (6-12岁)" },
              ] as const).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  disabled={generating}
                  onClick={() => setGrade(g.id)}
                  style={{
                    border: "none",
                    borderRadius: 8,
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    background: grade === g.id ? "rgba(56, 189, 248, 0.25)" : "transparent",
                    color: grade === g.id ? "#E0F2FE" : "#94A3B8",
                  }}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          {/* Row 2: 该科目专属 5 套风格可视化色卡（点击既选中生成风格，又实时预览换肤！） */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, color: "#94A3B8", fontWeight: 700, marginRight: 2 }}>
              {subjectMeta.familyName}：
            </span>
            <button
              type="button"
              disabled={generating}
              onClick={() => {
                setSelectedStyle("auto");
                setPreviewStyleOverride("auto");
              }}
              style={{
                border: `1.5px solid ${selectedStyle === "auto" ? "#FBBF24" : "rgba(148, 163, 184, 0.2)"}`,
                background: selectedStyle === "auto" ? "rgba(251, 191, 36, 0.16)" : "rgba(7, 11, 20, 0.55)",
                color: selectedStyle === "auto" ? "#FDE68A" : "#CBD5E1",
                borderRadius: 10,
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              ✨ AI 自动搭配
            </button>
            {subjectStyles.map((st) => {
              const active = selectedStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  disabled={generating}
                  onClick={() => {
                    setSelectedStyle(st.id);
                    setPreviewStyleOverride(st.id);
                  }}
                  title={st.tagline}
                  style={{
                    border: `1.5px solid ${active ? "#38BDF8" : "rgba(148, 163, 184, 0.2)"}`,
                    background: active ? "rgba(56, 189, 248, 0.16)" : "rgba(7, 11, 20, 0.55)",
                    color: active ? "#FFFFFF" : "#CBD5E1",
                    borderRadius: 10,
                    padding: "5px 11px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                  }}
                >
                  <span style={{ display: "inline-flex", gap: 2 }}>
                    {st.swatch.map((c, idx) => (
                      <span
                        key={idx}
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: 99,
                          background: c,
                          border: "1px solid rgba(255,255,255,0.25)",
                        }}
                      />
                    ))}
                  </span>
                  <span>{st.name}</span>
                </button>
              );
            })}
          </div>

          {/* Row 3: 干净的提问输入栏 + 主生成按钮 */}
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="text"
              value={genQuery}
              onChange={(e) => setGenQuery(e.target.value)}
              disabled={generating}
              placeholder={subjectMeta.placeholders[grade]}
              style={{
                flex: "1 1 420px",
                padding: "11px 15px",
                borderRadius: 12,
                background: "rgba(7, 11, 20, 0.85)",
                border: "1px solid rgba(148, 163, 184, 0.26)",
                color: "#F8FAFC",
                fontSize: 14,
                outline: "none",
              }}
            />
            {subject === "chinese" && (
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  padding: "8px 11px",
                  borderRadius: 10,
                  background: "rgba(52, 211, 153, 0.14)",
                  border: "1px solid rgba(52, 211, 153, 0.35)",
                  color: "#6EE7B7",
                  whiteSpace: "nowrap",
                }}
              >
                🔊 语文必配人声 + 字幕
              </span>
            )}
            <button
              type="button"
              disabled={generating}
              onClick={() => setStorybookMode((v) => !v)}
              title="开启后由 Qwen-Image 3.0 只为关键 2 幕绘制无字绘本级主图 + Ken Burns 慢推镜"
              style={{
                border: `1.5px solid ${storybookMode ? "#FBBF24" : "rgba(148, 163, 184, 0.28)"}`,
                background: storybookMode ? "rgba(251, 191, 36, 0.18)" : "rgba(7, 11, 20, 0.65)",
                color: storybookMode ? "#FDE68A" : "#CBD5E1",
                borderRadius: 12,
                padding: "10px 14px",
                fontSize: 13,
                fontWeight: 800,
                cursor: generating ? "not-allowed" : "pointer",
                whiteSpace: "nowrap",
              }}
            >
              🎨 精品绘本：{storybookMode ? "开" : "关"}
            </button>
            <button
              type="submit"
              disabled={generating || !genQuery.trim()}
              style={{
                border: "none",
                cursor: generating || !genQuery.trim() ? "not-allowed" : "pointer",
                opacity: generating || !genQuery.trim() ? 0.55 : 1,
                padding: "11px 22px",
                borderRadius: 12,
                background: "linear-gradient(90deg, #0284C7, #4F46E5)",
                color: "#FFFFFF",
                fontSize: 14,
                fontWeight: 800,
                whiteSpace: "nowrap",
              }}
            >
              {generating ? `生成中 ${genProgress}%…` : "✨ 生成少儿动画"}
            </button>
          </div>

          {/* 折叠高级设置面板（所有进阶选项整齐收纳在此，不干扰主视线） */}
          {advancedOpen && (
            <div
              style={{
                padding: "12px 14px",
                borderRadius: 12,
                background: "rgba(7, 11, 20, 0.72)",
                border: "1px solid rgba(148, 163, 184, 0.2)",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                gap: 10,
              }}
            >
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#94A3B8" }}>
                <span>配音音色（微软免费 ¥0）</span>
                <select
                  value={subject === "chinese" && genVoice === "none" ? SUBJECT_META.chinese.defaultVoice : genVoice}
                  onChange={(e) => setGenVoice(e.target.value)}
                  style={{ background: "#0F172A", color: "#E2E8F0", border: "1px solid rgba(148,163,184,0.28)", borderRadius: 8, padding: "7px 9px", fontSize: 12 }}
                >
                  {VOICES.filter((v) => !(subject === "chinese" && v.id === "none")).map((v) => (
                    <option key={v.id} value={v.id}>{v.label}</option>
                  ))}
                </select>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#94A3B8" }}>
                <span>制作模式（统一 DeepSeek-V4.1-Flash）</span>
                <select
                  value={genStyleMode}
                  onChange={(e) => setGenStyleMode(e.target.value as MotionStyleMode)}
                  style={{ background: "#0F172A", color: "#E2E8F0", border: "1px solid rgba(148,163,184,0.28)", borderRadius: 8, padding: "7px 9px", fontSize: 12 }}
                >
                  <option value="story">🔥 分科故事片（默认 · 稳定高密）</option>
                  <option value="director">🎨 自由导演 Canvas（手写定制动效）</option>
                  <option value="cinematic">🎬 信息图纪录片</option>
                  <option value="anime">🎌 动漫双人小剧场</option>
                </select>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#94A3B8" }}>
                <span>背景配乐（BGM）</span>
                <select
                  value={bgmChoice}
                  onChange={(e) => setBgmChoice(e.target.value as "auto" | BgmMood | "off")}
                  style={{ background: "#0F172A", color: "#FDE68A", border: "1px solid rgba(148,163,184,0.28)", borderRadius: 8, padding: "7px 9px", fontSize: 12 }}
                >
                  {BGM_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#94A3B8" }}>
                <span>播放倍速</span>
                <select
                  value={playbackRate}
                  onChange={(e) => setPlaybackRate(Number(e.target.value))}
                  style={{ background: "#0F172A", color: "#E2E8F0", border: "1px solid rgba(148,163,184,0.28)", borderRadius: 8, padding: "7px 9px", fontSize: 12 }}
                >
                  {SPEEDS.map((sp) => <option key={sp} value={sp}>{sp}x</option>)}
                </select>
              </label>

              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setGenWebSearch((v) => !v)}
                  style={{
                    border: `1px solid ${genWebSearch ? "#38BDF8" : "rgba(148,163,184,0.25)"}`,
                    background: genWebSearch ? "rgba(56,189,248,0.14)" : "transparent",
                    color: genWebSearch ? "#7DD3FC" : "#94A3B8",
                    borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer",
                  }}
                >
                  🌐 联网查证：{genWebSearch ? "开" : "关"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCompanion((v) => !v)}
                  style={{
                    border: `1px solid ${showCompanion ? "#34D399" : "rgba(148,163,184,0.25)"}`,
                    background: showCompanion ? "rgba(52,211,153,0.14)" : "transparent",
                    color: showCompanion ? "#6EE7B7" : "#94A3B8",
                    borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer",
                  }}
                >
                  🧸 陪伴小主角：{showCompanion ? "开" : "关"}
                </button>
                <button
                  type="button"
                  onClick={() => setGenImages((v) => !v)}
                  style={{
                    border: `1px solid ${genImages ? "#FBBF24" : "rgba(148,163,184,0.25)"}`,
                    background: genImages ? "rgba(251,191,36,0.14)" : "transparent",
                    color: genImages ? "#FDE68A" : "#94A3B8",
                    borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer",
                  }}
                >
                  🎨 Qwen生图：{genImages ? "开" : "关"}
                </button>
                <input
                  ref={bgmFileRef}
                  type="file"
                  accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,.mp3,.wav,.m4a,.ogg"
                  onChange={handleCustomBgmFile}
                  style={{ display: "none" }}
                />
                {customBgmUrl ? (
                  <button
                    type="button"
                    onClick={handleClearCustomBgm}
                    style={{ border: "1px solid #34D399", background: "rgba(52,211,153,0.15)", color: "#6EE7B7", borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                  >
                    🎧 {customBgmName} ×
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => bgmFileRef.current?.click()}
                    style={{ border: "1px solid rgba(148,163,184,0.25)", background: "transparent", color: "#CBD5E1", borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                  >
                    🎵 导入本地 MP3
                  </button>
                )}
                {lesson.subject !== "chinese" && (
                  <button
                    type="button"
                    onClick={() => setShowSubtitles((v) => !v)}
                    style={{ border: "1px solid rgba(148,163,184,0.25)", background: "transparent", color: showSubtitles ? "#7DD3FC" : "#94A3B8", borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                  >
                    字幕：{showSubtitles ? "开" : "关"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setJsonOpen((v) => !v)}
                  style={{ border: "1px solid rgba(148,163,184,0.25)", background: "transparent", color: "#94A3B8", borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  {jsonOpen ? "收起 JSON" : "编辑 JSON"}
                </button>
              </div>
            </div>
          )}

          {autoDetectedInfo && (
            <div style={{ padding: "6px 11px", borderRadius: 10, background: "rgba(56, 189, 248, 0.12)", border: "1px solid rgba(56, 189, 248, 0.34)", color: "#BAE6FD", fontSize: 12, fontWeight: 700 }}>
              {autoDetectedInfo}
            </div>
          )}

          {/* 生成进度条 */}
          {(generating || genStageText || remoteStatus) && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#7DD3FC" }}>
                <span>{genStageText || remoteStatus}</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{genProgress}%</span>
              </div>
              <div style={{ height: 5, borderRadius: 99, background: "rgba(148, 163, 184, 0.16)", overflow: "hidden" }}>
                <div style={{ width: `${Math.max(5, genProgress)}%`, height: "100%", background: "linear-gradient(90deg, #38BDF8, #818CF8)", transition: "width 280ms ease" }} />
              </div>
            </div>
          )}

          {genError && (
            <div style={{ padding: "8px 12px", borderRadius: 10, background: "rgba(239,68,68,0.14)", border: "1px solid rgba(239,68,68,0.4)", color: "#FCA5A5", fontSize: 13 }}>
              ⚠️ {genError}
            </div>
          )}
        </form>

        {/* ════════ Zone 3: 主舞台 16:9 播放器 + 极简底栏 ════════ */}
        <div style={{ display: "grid", gridTemplateColumns: jsonOpen ? "minmax(0, 1.6fr) minmax(340px, 0.85fr)" : "1fr", gap: 16, alignItems: "start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div
              style={{
                borderRadius: 18,
                overflow: "hidden",
                border: "1px solid rgba(148, 163, 184, 0.24)",
                boxShadow: "0 24px 64px rgba(0, 0, 0, 0.55)",
                background: "#000",
                aspectRatio: "16 / 9",
                width: "100%",
              }}
            >
              <Player
                ref={playerRef}
                component={MotionLesson}
                inputProps={inputProps}
                durationInFrames={timeline.totalFrames}
                compositionWidth={lesson.width || 1920}
                compositionHeight={lesson.height || 1080}
                fps={lesson.fps || 30}
                playbackRate={playbackRate}
                controls
                clickToPlay
                allowFullscreen
                spaceKeyToPlayOrPause
                autoPlay={false}
                loop={false}
                style={{ width: "100%", height: "100%" }}
              />
            </div>

            {/* 精简示范 + 最近历史 + 分镜折叠栏 */}
            <div
              style={{
                borderRadius: 14,
                padding: "12px 16px",
                background: "rgba(15, 23, 42, 0.68)",
                border: "1px solid rgba(148, 163, 184, 0.16)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12, color: "#94A3B8", fontWeight: 700 }}>精选示范：</span>
                  {featuredDemos.map((item) => {
                    const active = !activeTaskId && lesson.id === item.id;
                    const label =
                      item.id === "demo-chinese-caochuan"
                        ? "📖 语文·草船借箭"
                        : item.id === "demo-math-chicken-rabbit"
                          ? "🔢 数学·鸡兔同笼"
                          : item.id === "demo-english-phonics"
                            ? "🔤 英语·水果启蒙"
                            : "🏯 商鞅立木";
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectPreset(item)}
                        style={{
                          border: `1px solid ${active ? "#38BDF8" : "rgba(148,163,184,0.2)"}`,
                          background: active ? "rgba(56,189,248,0.18)" : "rgba(7,11,20,0.5)",
                          color: active ? "#E0F2FE" : "#CBD5E1",
                          borderRadius: 999,
                          padding: "4px 12px",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: "#94A3B8" }}>
                  <span>当前画风：<strong style={{ color: "#FDE68A" }}>{activeStyleSpec.badge}</strong></span>
                  <span>{hasSyncedAudio ? "🔊 含配音" : "🎵 仅配乐"} · {Math.round(timeline.totalFrames / (lesson.fps || 30))}秒</span>
                  <button
                    type="button"
                    onClick={() => setTimelineOpen((v) => !v)}
                    style={{
                      border: "1px solid rgba(148,163,184,0.25)",
                      background: "transparent",
                      color: "#CBD5E1",
                      borderRadius: 8,
                      padding: "4px 10px",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {timelineOpen ? "收起分镜 ▲" : `分镜时间轴 (${timeline.scenes.length} 幕) ▼`}
                  </button>
                </div>
              </div>

              {historyItems.length > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", paddingTop: 6, borderTop: "1px solid rgba(148,163,184,0.12)" }}>
                  <span style={{ fontSize: 12, color: "#94A3B8", fontWeight: 700 }}>最近生成：</span>
                  {historyItems.slice(0, 8).map((item) => {
                    const active = activeTaskId === item.task_id;
                    return (
                      <button
                        key={item.task_id}
                        type="button"
                        onClick={() => {
                          setGenerating(false);
                          setGenError("");
                          setActiveTaskId(item.task_id);
                        }}
                        style={{
                          border: `1px solid ${active ? "#38BDF8" : "rgba(148,163,184,0.2)"}`,
                          background: active ? "rgba(56,189,248,0.18)" : "rgba(7,11,20,0.45)",
                          color: active ? "#E0F2FE" : "#CBD5E1",
                          borderRadius: 999,
                          padding: "3px 10px",
                          fontSize: 12,
                          cursor: "pointer",
                          maxWidth: 180,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={item.query}
                      >
                        {item.voiced ? "🔊 " : "🎞️ "}{item.query}
                      </button>
                    );
                  })}
                </div>
              )}

              {timelineOpen && (
                <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(5, timeline.scenes.length)}, minmax(0, 1fr))`, gap: 8, paddingTop: 8, borderTop: "1px solid rgba(148,163,184,0.12)" }}>
                  {timeline.scenes.map((sc) => {
                    const isCur = activeBeat?.sceneIndex === sc.sceneIndex;
                    return (
                      <div
                        key={sc.scene.id}
                        style={{
                          borderRadius: 10,
                          padding: 10,
                          background: isCur ? "rgba(56,189,248,0.12)" : "rgba(7,11,20,0.5)",
                          border: `1px solid ${isCur ? "rgba(56,189,248,0.45)" : "rgba(148,163,184,0.15)"}`,
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            playerRef.current?.seekTo(sc.startFrame);
                            setCurrentFrame(sc.startFrame);
                          }}
                          style={{ border: "none", background: "transparent", padding: 0, textAlign: "left", cursor: "pointer", color: "#F8FAFC" }}
                        >
                          <div style={{ fontSize: 11, color: "#38BDF8", fontWeight: 700 }}>{sc.scene.kicker}</div>
                          <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{sc.scene.title}</div>
                        </button>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          {sc.beats.map((b) => {
                            const bAct = activeBeat?.beat.id === b.beat.id;
                            return (
                              <button
                                key={b.beat.id}
                                type="button"
                                onClick={() => {
                                  playerRef.current?.seekTo(b.globalStart);
                                  setCurrentFrame(b.globalStart);
                                }}
                                style={{
                                  border: "none",
                                  borderRadius: 6,
                                  padding: "2px 7px",
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  background: bAct ? "#38BDF8" : "rgba(148,163,184,0.16)",
                                  color: bAct ? "#020617" : "#CBD5E1",
                                }}
                                title={b.beat.narration}
                              >
                                拍 {b.beatIndex + 1}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {jsonOpen && (
            <div style={{ borderRadius: 16, background: "rgba(15, 23, 42, 0.85)", border: "1px solid rgba(148, 163, 184, 0.22)", padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>分镜 JSON（实时热改）</span>
                <button
                  type="button"
                  onClick={handleApplyJson}
                  style={{ border: "none", background: "#0284C7", color: "#FFF", borderRadius: 8, padding: "5px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  应用预览
                </button>
              </div>
              {jsonError && <div style={{ color: "#FCA5A5", fontSize: 12 }}>{jsonError}</div>}
              <textarea
                value={jsonDraft}
                onChange={(e) => setJsonDraft(e.target.value)}
                rows={26}
                style={{ width: "100%", background: "#050810", color: "#E2E8F0", border: "1px solid rgba(148,163,184,0.22)", borderRadius: 10, padding: 10, fontFamily: "monospace", fontSize: 12 }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
