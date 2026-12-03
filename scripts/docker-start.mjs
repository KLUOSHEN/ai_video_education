#!/usr/bin/env node
/**
 * 容器启动入口：
 * 1. 自动创建 data / storage / exports 目录；
 * 2. 若挂载了全新的持久化空卷，毫秒级从镜像内 seed-storage / seed-data 恢复 1,087 张 OpenMoji 矢量库与 RAG 索引；
 * 3. 在同一进程内加载 server.js，保证 SIGTERM 优雅退出。
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.resolve(process.env.APP_DATA_DIR || path.join(ROOT, "data"));
const STORAGE_DIR = path.resolve(process.env.APP_STORAGE_DIR || path.join(ROOT, "storage"));
const EXPORTS_DIR = path.resolve(process.env.APP_EXPORTS_DIR || path.join(ROOT, "exports"));

const SEED_DATA = path.join(ROOT, "seed-data");
const SEED_VISUAL_BANK = path.join(ROOT, "seed-storage", "visual-bank");

function ensureSeeded() {
  for (const dir of [DATA_DIR, STORAGE_DIR, EXPORTS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const targetRag = path.join(DATA_DIR, "rag-index.json");
  if (!fs.existsSync(targetRag) && fs.existsSync(path.join(SEED_DATA, "rag-index.json"))) {
    fs.cpSync(SEED_DATA, DATA_DIR, { recursive: true, force: false });
    console.log("[docker-start] 已初始化 RAG 种子索引到", DATA_DIR);
  }

  const targetOm = path.join(STORAGE_DIR, "visual-bank", "openmoji-index.json");
  if (!fs.existsSync(targetOm) && fs.existsSync(path.join(SEED_VISUAL_BANK, "openmoji-index.json"))) {
    const dstBank = path.join(STORAGE_DIR, "visual-bank");
    fs.mkdirSync(dstBank, { recursive: true });
    fs.cpSync(SEED_VISUAL_BANK, dstBank, { recursive: true, force: false });
    console.log("[docker-start] 已初始化 1,000+ OpenMoji 矢量图库到", dstBank);
  }
}

try {
  ensureSeeded();
} catch (err) {
  console.warn("[docker-start] 种子初始化警告（不影响启动）:", err.message || err);
}

const require = createRequire(import.meta.url);
require(path.join(ROOT, "server.js"));
