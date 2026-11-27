"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Player, type PlayerRef } from "@remotion/player";
import { DEMO_LESSONS } from "./demoLessons";
import { MotionLesson } from "./MotionLesson";
import { MOTION_THEMES } from "./primitives";
import { computeTimeline, type MotionLessonData, type MotionThemeId } from "./types";

const SPEEDS = [0.75, 1, 1.25, 1.5];

export const MotionStageClient: React.FC = () => {
  const searchParams = useSearchParams();
  const isEmbed = searchParams.get("embed") === "1";
  const taskId = searchParams.get("task_id") || "";
  const presetParam = searchParams.get("preset") || "";

  const initialLesson = useMemo(() => {
    const matched = DEMO_LESSONS.find((l) => l.id === presetParam);
    return matched || DEMO_LESSONS[0];
  }, [presetParam]);

  const [lesson, setLesson] = useState<MotionLessonData>(initialLesson);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(initialLesson, null, 2));
  const [jsonError, setJsonError] = useState("");
  const [remoteStatus, setRemoteStatus] = useState<string>("");

  const playerRef = useRef<PlayerRef>(null);
  const lastBeatKeyRef = useRef<string>("");

  const timeline = useMemo(() => computeTimeline(lesson), [lesson]);

  const activeBeat = useMemo(() => {
    for (let i = 0; i < timeline.flatBeats.length; i++) {
      if (currentFrame < timeline.flatBeats[i].globalEnd) {
        return timeline.flatBeats[i];
      }
    }
    return timeline.flatBeats[timeline.flatBeats.length - 1] || null;
  }, [currentFrame, timeline.flatBeats]);

  // Load remote format:3 lesson if ?task_id= is provided (Phase 2 backend integration ready)
  useEffect(() => {
    if (!taskId) return;
    let cancelled = false;
    setRemoteStatus("正在加载云端动画课件…");
    fetch(`/api/v1/video/status?task_id=${encodeURIComponent(taskId)}`)
      .then((r) => r.json())
      .then((payload) => {
        if (cancelled) return;
        const d = payload && payload.data;
        if (d && d.format === 3 && d.lesson && Array.isArray(d.lesson.scenes)) {
          setLesson(d.lesson);
          setJsonDraft(JSON.stringify(d.lesson, null, 2));
          setRemoteStatus("");
        } else {
          setRemoteStatus("该任务非 format:3 动画格式，已展示示范课件");
        }
      })
      .catch(() => {
        if (!cancelled) setRemoteStatus("未能读取远端任务，已展示示范课件");
      });
    return () => {
      cancelled = true;
    };
  }, [taskId]);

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
        window.parent.postMessage({ type: "motion_ended", taskId }, "*");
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
  }, [isEmbed, taskId]);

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
        if (target) player?.seekTo(target.globalStart);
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

  const handleSelectPreset = useCallback((next: MotionLessonData) => {
    const withCurrentTheme: MotionLessonData = { ...next, theme: lesson.theme };
    setLesson(withCurrentTheme);
    setJsonDraft(JSON.stringify(withCurrentTheme, null, 2));
    setJsonError("");
    setCurrentFrame(0);
    playerRef.current?.seekTo(0);
    playerRef.current?.play();
  }, [lesson.theme]);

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

  const inputProps = useMemo(
    () => ({ lesson, showSubtitles }),
    [lesson, showSubtitles],
  );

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
      <div style={{ maxWidth: 1460, margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 }}>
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
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 17, fontWeight: 800, color: "#F8FAFC" }}>
                  纯代码动画课堂 · Remotion 试点舞台
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: "rgba(56, 189, 248, 0.16)",
                    border: "1px solid rgba(56, 189, 248, 0.4)",
                    color: "#38BDF8",
                  }}
                >
                  format: 3 视觉 Demo
                </span>
              </div>
              <div style={{ fontSize: 12, color: "#94A3B8", marginTop: 2 }}>
                当前内置示范分镜 JSON（零 API Key 可即时试播）；接入 DeepSeek API + Edge-TTS 后将实时生成任意知识点与人声
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {/* Lesson Switcher */}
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
                const active = lesson.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPreset(item)}
                    style={{
                      border: "none",
                      cursor: "pointer",
                      padding: "6px 14px",
                      borderRadius: 9,
                      fontSize: 13,
                      fontWeight: 700,
                      background: active ? "linear-gradient(90deg, #0284C7, #4F46E5)" : "transparent",
                      color: active ? "#FFFFFF" : "#94A3B8",
                    }}
                  >
                    {item.id === "demo-tcp-handshake" ? "TCP 三次握手" : "快速排序实战"}
                  </button>
                );
              })}
            </div>

            {/* Theme Switcher */}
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

            {/* Playback speed */}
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

        {remoteStatus && (
          <div
            style={{
              padding: "8px 14px",
              borderRadius: 10,
              background: "rgba(251, 191, 36, 0.12)",
              border: "1px solid rgba(251, 191, 36, 0.35)",
              color: "#FDE68A",
              fontSize: 13,
            }}
          >
            {remoteStatus}
          </div>
        )}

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
                  gridTemplateColumns: `repeat(${Math.min(4, timeline.scenes.length)}, minmax(0, 1fr))`,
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
                    DeepSeek 目标输出 · format: 3 分镜 JSON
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
