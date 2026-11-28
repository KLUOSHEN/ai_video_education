import React, { Suspense } from "react";
import type { Metadata } from "next";
import "katex/dist/katex.min.css";
import { MotionStageClient } from "@/components/motion/MotionStageClient";

export const metadata: Metadata = {
  title: "栈知映 · 纯代码动画课堂（Remotion 试点）",
  description: "基于 Remotion 的 60fps 程序化教学动画实时播放器。",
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
