"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { MotionLesson } from "./MotionLesson";
import type { BgmMood, MotionLessonData, VibeStyleId } from "./types";

export interface Mp4ExportButtonProps {
  lesson: MotionLessonData;
  totalFrames: number;
  showSubtitles: boolean;
  showCompanion?: boolean;
  bgmOverride: BgmMood | "off" | null;
  vibeStyleOverride: VibeStyleId | null;
  customBgmUrl: string | null;
}

export const Mp4ExportButton: React.FC<Mp4ExportButtonProps> = ({
  lesson,
  totalFrames,
  showSubtitles,
  showCompanion = true,
  bgmOverride,
  vibeStyleOverride,
  customBgmUrl,
}) => {
  const [quality, setQuality] = useState<"720p" | "1080p">("720p");
  const [exporting, setExporting] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [statusText, setStatusText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadName, setDownloadName] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  // Clean up object URL when lesson changes or unmounts
  useEffect(() => {
    setDownloadUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setStatusText("");
    setErrorMsg("");
    setProgressPct(0);
  }, [lesson.id]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const triggerDownload = useCallback((url: string, filename: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    setErrorMsg("");
    setProgressPct(1);
    setStatusText("检测浏览器 WebCodecs 硬件编码能力…");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { canRenderMediaOnWeb, renderMediaOnWeb } = await import("@remotion/web-renderer");
      const width = lesson.width || 1920;
      const height = lesson.height || 1080;
      const fps = lesson.fps || 30;
      const scale = quality === "720p" ? 1280 / width : 1;

      const cap = await canRenderMediaOnWeb({
        container: "mp4",
        videoCodec: "h264",
        width,
        height,
        scale,
        muted: false,
      });

      const fatalIssues = (cap.issues || []).filter((i) => i.severity === "error");
      if (!cap.canRender) {
        throw new Error(
          fatalIssues.map((i) => i.message).join("；") ||
            "当前浏览器不支持 WebCodecs MP4 编码，请使用最新版 Chrome 或 Edge 浏览器。",
        );
      }

      setStatusText(`正在浏览器本地渲染 ${quality} MP4（0/${totalFrames} 帧）…`);

      const { getBlob } = await renderMediaOnWeb({
        composition: {
          id: `stackknow-${lesson.id}`,
          component: MotionLesson as unknown as React.ComponentType<Record<string, unknown>>,
          durationInFrames: Math.max(30, totalFrames),
          fps,
          width,
          height,
        },
        inputProps: {
          lesson,
          showSubtitles,
          showCompanion,
          bgmOverride,
          vibeStyleOverride,
          customBgmUrl,
        },
        container: "mp4",
        videoCodec: cap.resolvedVideoCodec || "h264",
        audioCodec: cap.resolvedAudioCodec || "aac",
        scale,
        muted: false,
        signal: controller.signal,
        onProgress: (p) => {
          const pct = Math.min(99, Math.max(1, Math.round((p.progress || 0) * 100)));
          setProgressPct(pct);
          setStatusText(`本地编码 ${quality} MP4：${pct}%（${p.encodedFrames || p.renderedFrames || 0}/${totalFrames} 帧）`);
        },
      });

      setStatusText("正在保存到项目 exports/ 文件夹…");
      const blob = await getBlob();
      const safeTopic = String(lesson.topic || "stackknow-video")
        .replace(/[\\/:*?"<>|]+/g, "_")
        .slice(0, 36);
      const filename = `${safeTopic}-${quality}.mp4`;
      const url = URL.createObjectURL(blob);
      setDownloadUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setDownloadName(filename);

      // 自动写入当前项目目录下的 exports/ 文件夹
      try {
        const saveRes = await fetch(`/api/v1/motion/export?filename=${encodeURIComponent(filename)}`, {
          method: "POST",
          headers: { "Content-Type": "video/mp4" },
          body: blob,
        });
        const saveJson = await saveRes.json().catch(() => null);
        if (!saveRes.ok || !saveJson?.data?.relativePath) {
          throw new Error(saveJson?.error?.message || `HTTP ${saveRes.status}`);
        }
        setProgressPct(100);
        setDownloadName(saveJson.data.filename || filename);
        setStatusText(
          `✅ 已保存到 ${saveJson.data.relativePath}（${(blob.size / (1024 * 1024)).toFixed(1)} MB）`,
        );
      } catch (saveErr) {
        // 服务端落盘异常时兜底走浏览器下载，避免渲染白费
        setProgressPct(100);
        setStatusText(
          `⚠️ 未能写入 exports/（${saveErr instanceof Error ? saveErr.message : "请重启服务"}），已改为浏览器下载`,
        );
        triggerDownload(url, filename);
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setStatusText("已取消 MP4 导出");
      } else {
        setErrorMsg(err instanceof Error ? err.message : "浏览器端 MP4 导出失败");
        setStatusText("");
      }
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  }, [bgmOverride, customBgmUrl, exporting, lesson, quality, showSubtitles, totalFrames, triggerDownload, vibeStyleOverride]);

  const handleCancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <select
        value={quality}
        onChange={(e) => setQuality(e.target.value as "720p" | "1080p")}
        disabled={exporting}
        title="导出分辨率：720p 导出快、体积小；1080p 全高清"
        style={{
          background: "rgba(15, 23, 42, 0.9)",
          color: "#E2E8F0",
          border: "1px solid rgba(148, 163, 184, 0.28)",
          borderRadius: 10,
          padding: "7px 8px",
          fontSize: 12,
          fontWeight: 700,
          cursor: exporting ? "not-allowed" : "pointer",
        }}
      >
        <option value="720p">720p (快)</option>
        <option value="1080p">1080p (高清)</option>
      </select>

      {!exporting ? (
        <button
          type="button"
          onClick={handleExport}
          title="使用浏览器本地 WebCodecs 引擎一键导出含 BGM + 音效 + 配音的真实 .mp4 文件（不占服务器 CPU）"
          style={{
            border: "1px solid rgba(52, 211, 153, 0.55)",
            background: "linear-gradient(90deg, rgba(16,185,129,0.22), rgba(14,165,233,0.22))",
            color: "#6EE7B7",
            borderRadius: 10,
            padding: "7px 13px",
            fontSize: 13,
            fontWeight: 800,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          ⬇️ 导出真 MP4
        </button>
      ) : (
        <button
          type="button"
          onClick={handleCancel}
          style={{
            border: "1px solid rgba(248, 113, 113, 0.55)",
            background: "rgba(239, 68, 68, 0.16)",
            color: "#FCA5A5",
            borderRadius: 10,
            padding: "7px 12px",
            fontSize: 12,
            fontWeight: 800,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          ⏹ 取消导出 ({progressPct}%)
        </button>
      )}

      {downloadUrl && !exporting && (
        <button
          type="button"
          onClick={() => triggerDownload(downloadUrl, downloadName)}
          title="若也想在浏览器下载目录保留一份，点此另存"
          style={{
            border: "1px solid rgba(56, 189, 248, 0.45)",
            background: "rgba(56, 189, 248, 0.14)",
            color: "#7DD3FC",
            borderRadius: 10,
            padding: "7px 10px",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          浏览器另存
        </button>
      )}

      {(statusText || errorMsg) && (
        <span
          style={{
            fontSize: 12,
            color: errorMsg ? "#FCA5A5" : "#7DD3FC",
            maxWidth: 320,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
          title={errorMsg || statusText}
        >
          {errorMsg ? `⚠️ ${errorMsg}` : statusText}
        </span>
      )}
    </div>
  );
};
