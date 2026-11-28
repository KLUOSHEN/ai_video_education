"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Player, type PlayerRef } from "@remotion/player";
import { DEMO_LESSONS } from "./demoLessons";
import { MotionLesson } from "./MotionLesson";
import { MOTION_THEMES } from "./primitives";
import { computeTimeline, type MotionLessonData, type MotionThemeId } from "./types";

const SPEEDS = [0.75, 1, 1.25, 1.5];
const VOICES = [
  { id: "zh-CN-XiaoxiaoNeural", label: "晓晓 · 女声 (微软免费 · 默认)" },
  { id: "zh-CN-YunxiNeural", label: "云希 · 男声 (微软免费)" },
  { id: "zh-CN-YunjianNeural", label: "云健 · 沉稳 (微软免费)" },
  { id: "zh-CN-XiaoyiNeural", label: "晓伊 · 柔和 (微软免费)" },
  { id: "stella", label: "海星 · 女声 (DeepSeek 备用)" },
  { id: "tide", label: "暗潮 · 男声 (DeepSeek 备用)" },
  { id: "none", label: "静音极速预览 (¥0 无语音)" },
];

interface HistoryLessonItem {
  task_id: string;
  query: string;
  category: string;
  sceneCount: number;
  voiced: boolean;
  createdAt: string;
}

export const MotionStageClient: React.FC = () => {
  const searchParams = useSearchParams();
  const isEmbed = searchParams.get("embed") === "1";
  const initialTaskId = searchParams.get("task_id") || "";
  const presetParam = searchParams.get("preset") || "";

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
  const [jsonOpen, setJsonOpen] = useState(false);
  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(initialLesson, null, 2));
  const [jsonError, setJsonError] = useState("");
  const [remoteStatus, setRemoteStatus] = useState<string>("");

  // Live DeepSeek-V4.1-Flash generation controls
  const [genQuery, setGenQuery] = useState("");
  const [genVoice, setGenVoice] = useState(VOICES[0].id);
  const [generating, setGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState(0);
  const [genStageText, setGenStageText] = useState("");
  const [genError, setGenError] = useState("");
  const [activeModel, setActiveModel] = useState("");
  const [historyItems, setHistoryItems] = useState<HistoryLessonItem[]>([]);

  const playerRef = useRef<PlayerRef>(null);
  const lastBeatKeyRef = useRef<string>("");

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
  }, [refreshHistory]);

  const timeline = useMemo(() => computeTimeline(lesson), [lesson]);
  const hasSyncedAudio = useMemo(
    () => timeline.flatBeats.some((b) => Boolean(b.beat.audio)),
    [timeline.flatBeats],
  );

  const activeBeat = useMemo(() => {
    for (let i = 0; i < timeline.flatBeats.length; i++) {
      if (currentFrame < timeline.flatBeats[i].globalEnd) {
        return timeline.flatBeats[i];
      }
    }
    return timeline.flatBeats[timeline.flatBeats.length - 1] || null;
  }, [currentFrame, timeline.flatBeats]);

  // Poll and load remote format:3 lesson whenever activeTaskId is set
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
            setRemoteStatus(payload?.error?.message || "未找到远端动画任务，已保留当前演示");
            setGenerating(false);
            return;
          }
          const d = payload?.data;
          if (!d || d.format !== 3) {
            setRemoteStatus("该任务非 format:3 纯代码动画，已展示示范课件");
            setGenerating(false);
            return;
          }
          setGenProgress(d.progress || 0);
          if (d.model) setActiveModel(d.model);

          if (d.status === "failed") {
            const msg = d.error?.message || "动画生成失败";
            setGenError(msg);
            setRemoteStatus("");
            setGenerating(false);
            return;
          }

          if (d.status === "slides_ready" && d.lesson && Array.isArray(d.lesson.scenes)) {
            setLesson(d.lesson);
            setJsonDraft(JSON.stringify(d.lesson, null, 2));
            setRemoteStatus("");
            setGenStageText("");
            setGenError("");
            setGenerating(false);
            setGenProgress(100);
            setCurrentFrame(0);
            refreshHistory();
            setTimeout(() => {
              playerRef.current?.seekTo(0);
            }, 60);
            return;
          }

          // Live stage feedback
          let stage = "任务排队中…";
          if (d.status === "generating_outline") stage = "DeepSeek-V4.1-Flash 正在规划 4 幕动画大纲…";
          else if (d.status === "generating_pages")
            stage = `DeepSeek-V4.1-Flash 正在并发编排分镜 (${d.pages_done || 0}/${d.pages_total || 4} 幕)…`;
          else if (d.status === "generating_tts")
            stage = `正在并发合成配音与真实词级时间戳 (${d.tts_done || 0}/${d.tts_total || "?"} 拍)…`;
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
  }, [activeTaskId]);

  const handleGenerateLive = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const q = genQuery.trim();
      if (!q || generating) return;
      setGenerating(true);
      setGenError("");
      setGenProgress(5);
      setGenStageText("正在提交给 DeepSeek-V4.1-Flash…");
      try {
        const res = await fetch("/api/v1/motion/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: q,
            style: lesson.theme,
            voice: genVoice,
            source: "motion-stage",
          }),
        });
        const payload = await res.json();
        if (!res.ok) throw new Error(payload?.error?.message || `HTTP ${res.status}`);
        const newTaskId = payload?.data?.task_id;
        if (!newTaskId) throw new Error("接口未返回 task_id");
        setActiveTaskId(newTaskId);
      } catch (err) {
        setGenerating(false);
        setGenStageText("");
        setGenError(err instanceof Error ? err.message : "提交生成失败");
      }
    },
    [genQuery, genVoice, generating, lesson.theme],
  );

  // Attach Player frame/play/pause/ended listeners
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    const onFrame = (e: { detail: { frame: number } }) => {
      setCurrentFrame(e.detail.frame);
    };
    const onPlay = () => {
      setIsPlaying(true);
      if (isEmbed && window.parent !== window) {
        window.parent.postMessage({ type: "motion_play_state", playing: true }, "*");
      }
    };
    const onPause = () => {
      setIsPlaying(false);
      if (isEmbed && window.parent !== window) {
        window.parent.postMessage({ type: "motion_play_state", playing: false }, "*");
      }
    };
    const onEnded = () => {
      setIsPlaying(false);
      if (isEmbed && window.parent !== window) {
        window.parent.postMessage({ type: "motion_ended", taskId: activeTaskId }, "*");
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
  }, [isEmbed, activeTaskId]);

  // Emit beat_change to parent host (watch.html notes & progress sync)
  useEffect(() => {
    if (!activeBeat) return;
    const key = `${activeBeat.sceneIndex}:${activeBeat.beatIndex}`;
    if (key === lastBeatKeyRef.current) return;
    lastBeatKeyRef.current = key;
    if (isEmbed && window.parent !== window) {
      window.parent.postMessage(
        {
          type: "motion_beat_change",
          sceneIndex: activeBeat.sceneIndex,
          beatIndex: activeBeat.beatIndex,
          frame: currentFrame,
        },
        "*",
      );
    }
  }, [activeBeat, currentFrame, isEmbed]);

  // Receive inbound commands from watch.html parent via postMessage
  useEffect(() => {
    if (!isEmbed) return;
    const onMsg = (ev: MessageEvent) => {
      const msg = ev.data;
      if (!msg || typeof msg !== "object") return;
      const player = playerRef.current;
      if (msg.type === "motion_play") player?.play();
      else if (msg.type === "motion_pause") player?.pause();
      else if (msg.type === "motion_seek_beat") {
        const target = timeline.flatBeats.find(
          (b) => b.sceneIndex === msg.sceneIndex && b.beatIndex === (msg.beatIndex ?? 0),
        );
        if (target) {
          player?.seekTo(target.globalStart);
          if (msg.autoplay) player?.play();
        }
      } else if (msg.type === "motion_load_lesson" && msg.lesson?.scenes) {
        setLesson(msg.lesson);
      }
    };
    window.addEventListener("message", onMsg);
    if (window.parent !== window) {
      window.parent.postMessage({ type: "motion_ready" }, "*");
    }
    return () => window.removeEventListener("message", onMsg);
  }, [isEmbed, timeline.flatBeats]);

  const handleSelectPreset = useCallback(
    (next: MotionLessonData) => {
      const withCurrentTheme: MotionLessonData = { ...next, theme: lesson.theme };
      setActiveTaskId("");
      setActiveModel("");
      setRemoteStatus("");
      setGenError("");
      setLesson(withCurrentTheme);
      setJsonDraft(JSON.stringify(withCurrentTheme, null, 2));
      setJsonError("");
      setCurrentFrame(0);
      playerRef.current?.seekTo(0);
      playerRef.current?.play();
    },
    [lesson.theme],
  );

  const handleThemeChange = useCallback((theme: MotionThemeId) => {
    setLesson((prev) => {
      const updated = { ...prev, theme };
      setJsonDraft(JSON.stringify(updated, null, 2));
      return updated;
    });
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

  const seekToFrame = useCallback((frame: number) => {
    playerRef.current?.seekTo(frame);
    setCurrentFrame(frame);
  }, []);

  const inputProps = useMemo(() => ({ lesson, showSubtitles }), [lesson, showSubtitles]);

  // Full-bleed embed mode for watch.html iframe integration
  if (isEmbed) {
    return (
      <div
        style={{
          width: "100vw",
          height: "100vh",
          background: "#000",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          position: "relative",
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
          style={{ width: "100%", height: "100%" }}
        />
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "radial-gradient(circle at 20% 0%, #101B36 0%, #070B14 55%, #050810 100%)",
        color: "#F8FAFC",
        fontFamily: "var(--font-tight)",
        padding: "20px 28px 40px",
      }}
    >
      <div style={{ maxWidth: 1460, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Top Studio Toolbar */}
        <header
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 14,
            padding: "14px 20px",
            borderRadius: 18,
            background: "rgba(15, 23, 42, 0.78)",
            border: "1px solid rgba(148, 163, 184, 0.2)",
            backdropFilter: "blur(12px)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <a
              href="/search.html"
              style={{
                padding: "6px 12px",
                borderRadius: 10,
                background: "rgba(148, 163, 184, 0.12)",
                color: "#CBD5E1",
                textDecoration: "none",
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              ← 返回栈知映
            </a>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 17, fontWeight: 800, color: "#F8FAFC" }}>
                  栈知映 · 纯代码动画课堂（Remotion）
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "2px 9px",
                    borderRadius: 999,
                    background: "rgba(56, 189, 248, 0.16)",
                    border: "1px solid rgba(56, 189, 248, 0.4)",
                    color: "#38BDF8",
                  }}
                >
                  {activeModel ? `DeepSeek (${activeModel})` : "DeepSeek-V4.1-Flash 就绪"}
                </span>
                {hasSyncedAudio && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 9px",
                      borderRadius: 999,
                      background: "rgba(52, 211, 153, 0.16)",
                      border: "1px solid rgba(52, 211, 153, 0.45)",
                      color: "#34D399",
                    }}
                  >
                    🔊 已同步逐拍配音与词级字幕
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: "#94A3B8", marginTop: 2 }}>
                输入任意知识点即可调用 DeepSeek-V4.1-Flash-1017 编排 4 幕纯代码动画并自动配音；也可切换内置示范课程
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {/* Demo Preset Switcher */}
            <div
              style={{
                display: "flex",
                padding: 3,
                borderRadius: 12,
                background: "rgba(2, 6, 23, 0.65)",
                border: "1px solid rgba(148, 163, 184, 0.16)",
              }}
            >
              {DEMO_LESSONS.map((item) => {
                const active = !activeTaskId && lesson.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPreset(item)}
                    style={{
                      border: "none",
                      cursor: "pointer",
                      padding: "6px 13px",
                      borderRadius: 9,
                      fontSize: 13,
                      fontWeight: 700,
                      background: active ? "linear-gradient(90deg, #0284C7, #4F46E5)" : "transparent",
                      color: active ? "#FFFFFF" : "#94A3B8",
                    }}
                  >
                    {item.id === "demo-transformer-attention"
                      ? "示范：自注意力公式"
                      : item.id === "demo-tcp-handshake"
                        ? "示范：TCP 握手"
                        : "示范：快速排序"}
                  </button>
                );
              })}
            </div>

            <select
              value={lesson.theme}
              onChange={(e) => handleThemeChange(e.target.value as MotionThemeId)}
              style={{
                background: "rgba(15, 23, 42, 0.9)",
                color: "#E2E8F0",
                border: "1px solid rgba(148, 163, 184, 0.25)",
                borderRadius: 10,
                padding: "7px 12px",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {(Object.keys(MOTION_THEMES) as MotionThemeId[]).map((tid) => (
                <option key={tid} value={tid}>
                  主题：{MOTION_THEMES[tid].name}
                </option>
              ))}
            </select>

            <select
              value={playbackRate}
              onChange={(e) => setPlaybackRate(Number(e.target.value))}
              style={{
                background: "rgba(15, 23, 42, 0.9)",
                color: "#E2E8F0",
                border: "1px solid rgba(148, 163, 184, 0.25)",
                borderRadius: 10,
                padding: "7px 10px",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {SPEEDS.map((sp) => (
                <option key={sp} value={sp}>
                  倍速 {sp}x
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowSubtitles((v) => !v)}
              style={{
                border: `1px solid ${showSubtitles ? "rgba(56, 189, 248, 0.5)" : "rgba(148, 163, 184, 0.25)"}`,
                background: showSubtitles ? "rgba(56, 189, 248, 0.14)" : "transparent",
                color: showSubtitles ? "#38BDF8" : "#94A3B8",
                borderRadius: 10,
                padding: "7px 12px",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {showSubtitles ? "词级字幕：开" : "词级字幕：关"}
            </button>

            <button
              type="button"
              onClick={() => setJsonOpen((v) => !v)}
              style={{
                border: `1px solid ${jsonOpen ? "rgba(129, 140, 248, 0.6)" : "rgba(148, 163, 184, 0.25)"}`,
                background: jsonOpen ? "rgba(129, 140, 248, 0.18)" : "rgba(255, 255, 255, 0.04)",
                color: jsonOpen ? "#C7D2FE" : "#E2E8F0",
                borderRadius: 10,
                padding: "7px 13px",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {jsonOpen ? "收起分镜 JSON" : "查看 / 编辑分镜 JSON"}
            </button>
          </div>
        </header>

        {/* Live DeepSeek-V4.1-Flash Generation Bar */}
        <form
          onSubmit={handleGenerateLive}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            padding: "14px 18px",
            borderRadius: 16,
            background: "rgba(15, 23, 42, 0.72)",
            border: "1px solid rgba(56, 189, 248, 0.28)",
          }}
        >
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="text"
              value={genQuery}
              onChange={(e) => setGenQuery(e.target.value)}
              disabled={generating}
              placeholder="输入任意知识点实时生成纯代码动画（例如：Redis 持久化 RDB 与 AOF、B+ 树索引、HTTPS TLS 握手、动态规划背包问题）"
              style={{
                flex: "1 1 420px",
                padding: "10px 14px",
                borderRadius: 12,
                background: "rgba(7, 11, 20, 0.85)",
                border: "1px solid rgba(148, 163, 184, 0.25)",
                color: "#F8FAFC",
                fontSize: 14,
                outline: "none",
              }}
            />
            <select
              value={genVoice}
              onChange={(e) => setGenVoice(e.target.value)}
              disabled={generating}
              style={{
                background: "rgba(7, 11, 20, 0.85)",
                color: "#E2E8F0",
                border: "1px solid rgba(148, 163, 184, 0.25)",
                borderRadius: 12,
                padding: "10px 12px",
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  配音：{v.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={generating || !genQuery.trim()}
              style={{
                border: "none",
                cursor: generating || !genQuery.trim() ? "not-allowed" : "pointer",
                opacity: generating || !genQuery.trim() ? 0.55 : 1,
                padding: "10px 20px",
                borderRadius: 12,
                background: "linear-gradient(90deg, #0284C7, #4F46E5)",
                color: "#FFFFFF",
                fontSize: 14,
                fontWeight: 800,
                whiteSpace: "nowrap",
              }}
            >
              {generating ? `生成中 ${genProgress}%…` : "✨ DeepSeek 实时生成动画课"}
            </button>
          </div>

          {(generating || genStageText || remoteStatus) && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#7DD3FC" }}>
                <span>{genStageText || remoteStatus}</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{genProgress}%</span>
              </div>
              <div
                style={{
                  height: 5,
                  borderRadius: 999,
                  background: "rgba(148, 163, 184, 0.16)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.max(5, genProgress)}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: "linear-gradient(90deg, #38BDF8, #818CF8)",
                    transition: "width 280ms ease",
                  }}
                />
              </div>
            </div>
          )}

          {genError && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 10,
                background: "rgba(251, 113, 133, 0.14)",
                border: "1px solid rgba(251, 113, 133, 0.4)",
                color: "#FDA4AF",
                fontSize: 13,
              }}
            >
              生成失败：{genError}
            </div>
          )}

          {historyItems.length > 0 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
                paddingTop: 4,
                borderTop: "1px solid rgba(148, 163, 184, 0.14)",
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: "#94A3B8" }}>
                📚 已生成的历史视频（点击直接回看）：
              </span>
              {historyItems.slice(0, 10).map((item) => {
                const isSelected = activeTaskId === item.task_id;
                return (
                  <button
                    key={item.task_id}
                    type="button"
                    onClick={() => {
                      setGenError("");
                      setActiveTaskId(item.task_id);
                    }}
                    style={{
                      border: `1px solid ${isSelected ? "#38BDF8" : "rgba(148, 163, 184, 0.24)"}`,
                      background: isSelected ? "rgba(56, 189, 248, 0.18)" : "rgba(7, 11, 20, 0.65)",
                      color: isSelected ? "#F8FAFC" : "#CBD5E1",
                      borderRadius: 999,
                      padding: "4px 12px",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                    title={`${item.query} (${item.voiced ? "含配音" : "静音"})`}
                  >
                    {item.voiced ? "🔊 " : "🎞️ "}
                    {item.query}
                  </button>
                );
              })}
            </div>
          )}
        </form>

        {/* Main Workspace: 16:9 Stage + Optional Live DeepSeek JSON Inspector */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: jsonOpen ? "minmax(0, 1.55fr) minmax(360px, 0.85fr)" : "1fr",
            gap: 18,
            alignItems: "start",
          }}
        >
          {/* Left: 16:9 Remotion Player + Chapter/Beat Scrubber */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div
              style={{
                borderRadius: 20,
                overflow: "hidden",
                border: "1px solid rgba(56, 189, 248, 0.28)",
                boxShadow: "0 24px 70px rgba(0, 0, 0, 0.55)",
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

            {/* Interactive Scene & Beat Jump Strip */}
            <div
              style={{
                borderRadius: 18,
                background: "rgba(15, 23, 42, 0.72)",
                border: "1px solid rgba(148, 163, 184, 0.18)",
                padding: "16px 18px",
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: 13,
                  color: "#94A3B8",
                }}
              >
                <span style={{ fontWeight: 700, color: "#E2E8F0" }}>
                  分镜节拍时间轴（点击任意节拍立即精确跳转至对应帧）
                </span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>
                  状态：{isPlaying ? "播放中" : "已暂停"} · 帧 {currentFrame} / {timeline.totalFrames} ({lesson.fps} fps)
                </span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, timeline.scenes.length))}, minmax(0, 1fr))`,
                  gap: 12,
                }}
              >
                {timeline.scenes.map((sc) => {
                  const isActiveScene = activeBeat?.sceneIndex === sc.sceneIndex;
                  return (
                    <div
                      key={sc.scene.id}
                      style={{
                        borderRadius: 14,
                        padding: "12px 14px",
                        background: isActiveScene
                          ? "rgba(56, 189, 248, 0.1)"
                          : "rgba(15, 23, 42, 0.65)",
                        border: `1px solid ${isActiveScene ? "rgba(56, 189, 248, 0.55)" : "rgba(148, 163, 184, 0.14)"}`,
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#38BDF8" }}>
                          {sc.scene.kicker}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 7px",
                            borderRadius: 6,
                            background: "rgba(148, 163, 184, 0.14)",
                            color: "#CBD5E1",
                            fontFamily: "Consolas, monospace",
                          }}
                        >
                          {sc.scene.template}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: "#F1F5F9", lineHeight: 1.35 }}>
                        {sc.scene.title}
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 2 }}>
                        {sc.beats.map((b) => {
                          const isCurBeat =
                            activeBeat?.sceneIndex === b.sceneIndex &&
                            activeBeat?.beatIndex === b.beatIndex;
                          return (
                            <button
                              key={b.beat.id}
                              type="button"
                              onClick={() => seekToFrame(b.globalStart)}
                              style={{
                                textAlign: "left",
                                cursor: "pointer",
                                padding: "6px 9px",
                                borderRadius: 9,
                                border: `1px solid ${isCurBeat ? "#38BDF8" : "rgba(148, 163, 184, 0.12)"}`,
                                background: isCurBeat
                                  ? "rgba(56, 189, 248, 0.2)"
                                  : "rgba(2, 6, 23, 0.35)",
                                color: isCurBeat ? "#F8FAFC" : "#94A3B8",
                                fontSize: 12,
                                lineHeight: 1.4,
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                              }}
                              title={b.beat.narration}
                            >
                              <strong style={{ color: isCurBeat ? "#38BDF8" : "#64748B", marginRight: 5 }}>
                                #{b.beatIndex + 1}
                              </strong>
                              {b.beat.narration}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Live Editable DeepSeek JSON Schema Inspector */}
          {jsonOpen && (
            <div
              style={{
                borderRadius: 18,
                background: "rgba(15, 23, 42, 0.85)",
                border: "1px solid rgba(129, 140, 248, 0.35)",
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#E0E7FF" }}>
                    DeepSeek 输出 · format: 3 分镜 JSON
                  </div>
                  <div style={{ fontSize: 12, color: "#94A3B8" }}>
                    直接修改任意标题、节点、代码或口播词，点击应用即可实时重绘
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleApplyJson}
                  style={{
                    border: "none",
                    cursor: "pointer",
                    padding: "7px 14px",
                    borderRadius: 10,
                    background: "linear-gradient(90deg, #0284C7, #4F46E5)",
                    color: "#FFFFFF",
                    fontSize: 13,
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  应用到播放器
                </button>
              </div>

              {jsonError && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "rgba(251, 113, 133, 0.14)",
                    border: "1px solid rgba(251, 113, 133, 0.45)",
                    color: "#FDA4AF",
                    fontSize: 12,
                  }}
                >
                  {jsonError}
                </div>
              )}

              <textarea
                value={jsonDraft}
                onChange={(e) => setJsonDraft(e.target.value)}
                spellCheck={false}
                style={{
                  width: "100%",
                  height: 620,
                  borderRadius: 12,
                  background: "#070B14",
                  color: "#CBD5E1",
                  border: "1px solid rgba(148, 163, 184, 0.2)",
                  padding: 12,
                  fontFamily: "Consolas, 'JetBrains Mono', monospace",
                  fontSize: 12,
                  lineHeight: 1.5,
                  resize: "vertical",
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
