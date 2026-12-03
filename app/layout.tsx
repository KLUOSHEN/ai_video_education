import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "栈知映 · 少儿语数英 AI 动画工坊",
  description: "面向幼儿园与小学生（3–12岁）的多风格 AI 教学动画生成平台，支持语数英 15 套画风、1,100+ 矢量图库与一键导出真 MP4。",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
