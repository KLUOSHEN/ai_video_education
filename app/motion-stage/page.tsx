import React, { Suspense } from "react";
import type { Metadata } from "next";
import "katex/dist/katex.min.css";
import { MotionStageClient } from "@/components/motion/MotionStageClient";

export const metadata: Metadata = {
  title: "栈知映 · 少儿语数英 AI 动画工坊",
  description: "面向幼儿园与小学生的语/数/英 15 套风格 AI 教学动画工坊，支持免费人声卡拉 OK 字幕、1,100+ 矢量图库与一键导出 MP4。",
};

export default function MotionStagePage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: "100vh",
            background: "#070B14",
            color: "#94A3B8",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 15,
          }}
        >
          正在初始化动画课堂引擎…
        </div>
      }
    >
      <MotionStageClient />
    </Suspense>
  );
}
