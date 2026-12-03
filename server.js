"use strict";

/**
 * Zero-dependency backend for the static learning pages.
 * API prefix: /api/v1. Static files are served from this directory.
 */
const http = require("node:http");
const fs = require("node:fs/promises");
const fssync = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { URL } = require("node:url");
const MOTION_SCHEMA = require("./motion-schema");
const EDGE_TTS = require("./edge-tts");
const QWEN_IMAGE = require("./qwen-image");
const WEB_SEARCH = require("./web-search");
const CANVAS_SANDBOX = require("./canvas-sandbox");
const VISUAL_ASSET_RAG = require("./visual-asset-rag");
const K12_CLASSIFIER = require("./k12-classifier");
loadEnv(path.join(__dirname, ".env"));
// 检索增强生成(RAG)模块——文档切片/向量化/检索/持久化, 见 rag.js
const rag = require("./rag");
function dataRoot() {
  return process.env.APP_DATA_DIR || path.join(__dirname, "data");
}
const RAG_INDEX = new rag.RagIndex(
  process.env.RAG_INDEX_FILE || path.join(dataRoot(), "rag-index.json"),
);
const PORT = Number(process.env.PORT || 3000);
// Django 后端代理: /ai-api/* → AI_CLASSROOM_BASE/api/*
const AI_CLASSROOM_BASE = (
  process.env.AI_CLASSROOM_BASE || "http://localhost:8000"
).replace(/\/$/, "");
const AI_PROXY_PREFIX = "/ai-api";
const ROOT = __dirname;
// Next.js 静态导出产物（Hero 落地页及其资源），作为静态托管的第二根目录
const OUT_DIR = path.join(ROOT, "out");
const DATA_DIR = path.resolve(
  process.env.APP_DATA_DIR || path.join(ROOT, "data"),
);
const STORAGE_DIR = path.resolve(
  process.env.APP_STORAGE_DIR || path.join(ROOT, "storage"),
);
const EXPORTS_DIR = path.resolve(process.env.APP_EXPORTS_DIR || path.join(ROOT, "exports"));
const STORE_FILE = path.join(DATA_DIR, "store.json");
const API_PREFIX = "/api/v1";
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = boundedInteger(process.env.RATE_LIMIT_MAX, 60, 1, 10_000);
const TRUST_PROXY = /^(1|true|yes)$/i.test(process.env.TRUST_PROXY || "");
// 根目录同时包含服务端源码与浏览器页面，因此静态托管必须显式列出公开内容。
// 新增页面或浏览器脚本时同步更新此白名单，避免 .env、数据库和源码被下载。
const PUBLIC_ROOT_FILES = new Set([
  "index.html",
  "index.txt",
  "404.html",
  "_not-found.html",
  "_not-found.txt",
  "ai-test.html",
  "generate.html",
  "knowledge.html",
  "landing.html",
  "mistake.html",
  "motion-stage.html",
  "motion-stage.txt",
  "search.html",
  "skilltree.html",
  "watch.html",
  "lucide-unify.js",
  "mdrender.js",
  "skilltree-data.js",
  "vortex.js",
]);
const PUBLIC_ROOT_DIRECTORIES = new Set([
  "_next",
  "_not-found",
  "motion-stage",
  "originkit",
]);
const PUBLIC_NESTED_FILES = new Set([
  "skill/index.html",
  "skilltree-app/generate.html",
  "skilltree-app/lucide-unify.js",
  "skilltree-app/skilltree-data.js",
  "skilltree-app/skilltree.html",
  "shu/icon.svg",
  "shu/index.html",
  "shu/lucide-unify.js",
  "shu/manifest.json",
  "shu/skilltree-data.js",
  "shu/sw.js",
  "shu/专升本高数技能树.html",
  "mouse-controlled-gecko/fostindex.html",
  "mouse-controlled-gecko/kjs.mp4",
  "mouse-controlled-gecko/newkj.mp4",
]);
const encryptionKey = crypto
  .createHash("sha256")
  .update(process.env.DATA_ENCRYPTION_KEY || "development-only-key-change-me")
  .digest();
const rateBuckets = new Map();
const stats = {
  startedAt: new Date().toISOString(),
  requests: 0,
  errors: 0,
  generated: 0,
};

function boundedInteger(value, fallback, min, max) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max
    ? parsed
    : fallback;
}

function loadEnv(file) {
  if (!fssync.existsSync(file)) return;
  for (const line of fssync.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]])
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
}

class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

class JsonStore {
  constructor(file) {
    this.file = file;
    this.data = {
      searches: [],
      tasks: [],
      videoTasks: [],
      coursewareTasks: [],
      questions: [],
      attempts: [],
      mistakes: [],
      diagnostics: [],
      notes: [],
      workflowTasks: [],
    };
    this.writeQueue = Promise.resolve();
  }
  async init() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.mkdir(path.join(STORAGE_DIR, "audio"), { recursive: true });
    await fs.mkdir(path.join(STORAGE_DIR, "video"), { recursive: true });
    await fs.mkdir(path.join(STORAGE_DIR, "poster"), { recursive: true });
    try {
      this.data = {
        ...this.data,
        ...JSON.parse(await fs.readFile(this.file, "utf8")),
      };
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.persist();
    }
  }
  persist() {
    this.writeQueue = this.writeQueue.then(() =>
      fs.writeFile(this.file, JSON.stringify(this.data, null, 2), "utf8"),
    );
    return this.writeQueue;
  }
  async add(collection, record) {
    this.data[collection].push(record);
    await this.persist();
    return record;
  }
  find(collection, id) {
    return this.data[collection].find((entry) => entry.id === id);
  }
  async update(collection, id, update) {
    const item = this.find(collection, id);
    if (!item) return null;
    Object.assign(item, update, { updatedAt: new Date().toISOString() });
    await this.persist();
    return item;
  }
}
const store = new JsonStore(STORE_FILE);

function requestId() {
  return crypto.randomUUID();
}
function now() {
  return new Date().toISOString();
}
function cleanText(value, name = "text") {
  if (typeof value !== "string")
    throw new ApiError(400, "INVALID_INPUT", `${name} 必须是字符串`);
  const normalized = value
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[\t ]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!normalized) throw new ApiError(400, "EMPTY_TEXT", `${name} 不能为空`);
  if (normalized.length > 4000)
    throw new ApiError(413, "TEXT_TOO_LONG", `${name} 最多 4000 个字符`);
  if (
    /(<script\b|javascript:|data:text\/html|ignore\s+(all|previous)\s+instructions)/i.test(
      normalized,
    )
  )
    throw new ApiError(
      422,
      "UNSAFE_CONTENT",
      "输入包含不支持的可执行或提示注入内容",
    );
  return normalized;
}
// 解析 LLM 返回的 JSON：剥离 Markdown 代码围栏；若因裸反斜杠（LaTeX 如 \log、\sqrt、\frac、\Theta）
// 导致 JSON.parse 抛 "Bad escaped character in JSON"，则把"反斜杠后跟不视为 JSON 转义的字符"的
// 裸反斜杠加倍后重试。视为合法转义、原样保留的只有：\\、\"、\/、\n、\r、\uXXXX（b/f/t 也当作
// LaTeX 加倍，因为该场景下几乎不可能是有意的退格/换页/制表转义），已格式良好的 JSON 直接返回。
const JSON_ESCAPE = /["\\/nru]/;
// 把 JSON 字符串【内部】的原始控制字符（<0x20）转义为 \uXXXX。
// LLM 常在多行 text 里直接输出换行/制表等原始控制符，导致 JSON.parse 抛
// "Bad control character in string literal"。此函数只改字符串内、不影响
// JSON 结构空白（结构空白在字符串外，原样保留）。
function sanitizeControlChars(json) {
  let out = '', inStr = false, esc = false;
  for (let i = 0; i < json.length; i++) {
    const ch = json[i];
    if (inStr) {
      if (esc) { out += ch; esc = false; }
      else if (ch === '\\') { out += ch; esc = true; }
      else if (ch === '"') { inStr = false; out += ch; }
      else {
        const code = ch.charCodeAt(0);
        out += code < 0x20 ? '\\u' + ('000' + code.toString(16)).slice(-4) : ch;
      }
    } else {
      if (ch === '"') inStr = true;
      out += ch;
    }
  }
  return out;
}
function parseLLMJson(raw) {
  const cleaned = sanitizeControlChars(
    String(raw || "")
      .replace(/```json\n?|\n?```/g, "")
      .trim()
  );
  try {
    return JSON.parse(cleaned);
  } catch (error) {
    /* 回退：修复裸反斜杠后重试 */
  }
  const repaired = cleaned.replace(/\\+/g, (run, offset, str) => {
    const next = str[offset + run.length];
    return next && JSON_ESCAPE.test(next)
      ? run
      : run.length % 2
        ? run + "\\"
        : run;
  });
  return JSON.parse(repaired);
}
function enumValue(value, allowed, fallback, name) {
  if (value === undefined || value === null) return fallback;
  if (!allowed.includes(value))
    throw new ApiError(
      400,
      "INVALID_INPUT",
      `${name} 必须为 ${allowed.join("、")} 之一`,
    );
  return value;
}
// 把 LLM 返回的任意嵌套 JSON 渲染成可读 Markdown（AI 笔记兜底）
function jsonToMarkdown(obj, depth) {
  depth = depth || 0;
  if (obj === null || obj === undefined) return "";
  if (typeof obj !== "object") return String(obj);
  if (Array.isArray(obj))
    return obj.map((v) => "- " + jsonToMarkdown(v, depth + 1).replace(/\n/g, "\n  ")).join("\n");
  const lines = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === "object") {
      lines.push((depth > 0 ? "#".repeat(Math.min(6, depth + 2)) : "##") + " " + k);
      lines.push(jsonToMarkdown(v, depth + 1));
    } else {
      lines.push("**" + k + "**：" + String(v));
    }
  }
  return lines.join("\n");
}
function safeFileName(prefix, ext) {
  return `${prefix}-${Date.now()}-${crypto.randomUUID()}${ext}`;
}
function publicAsset(file) {
  return `/storage/${file.replaceAll(path.sep, "/")}`;
}
// AES-256-GCM: optional user references are never written to the JSON store in plaintext.
function encryptSensitive(value) {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || value.length > 256)
    throw new ApiError(
      400,
      "INVALID_INPUT",
      "userRef 必须是不超过 256 字符的字符串",
    );
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey, iv);
  const data = Buffer.concat([
    cipher.update(value.normalize("NFC"), "utf8"),
    cipher.final(),
  ]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${data.toString("base64url")}`;
}
function errorPayload(error, id) {
  return {
    error: {
      code: error.code || "INTERNAL_ERROR",
      message: error.expose
        ? error.message
        : error.status
          ? error.message
          : "服务器内部错误",
      details: error.details,
    },
    requestId: id,
  };
}
function send(res, status, payload, requestIdValue) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "x-request-id": requestIdValue,
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(payload));
}
async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES)
      throw new ApiError(
        413,
        "PAYLOAD_TOO_LARGE",
        `请求体不能超过 ${Math.round(MAX_BODY_BYTES / 1024 / 1024)}MB`,
      );
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new ApiError(400, "INVALID_JSON", "请求体必须是有效 JSON");
  }
}
function getClientIp(req) {
  const forwarded = TRUST_PROXY ? req.headers["x-forwarded-for"] : null;
  return (forwarded || req.socket.remoteAddress || "unknown")
    .toString()
    .split(",")[0]
    .trim();
}
let lastRateLimitSweep = 0;
function allowRequest(req) {
  const ip = getClientIp(req);
  const stamp = Date.now();
  const bucket = rateBuckets.get(ip) || [];
  const recent = bucket.filter((time) => time > stamp - RATE_LIMIT_WINDOW_MS);
  if (stamp - lastRateLimitSweep > RATE_LIMIT_WINDOW_MS) {
    for (const [key, timestamps] of rateBuckets) {
      if (!timestamps.some((time) => time > stamp - RATE_LIMIT_WINDOW_MS))
        rateBuckets.delete(key);
    }
    lastRateLimitSweep = stamp;
  }
  if (recent.length >= RATE_LIMIT_MAX) return false;
  recent.push(stamp);
  rateBuckets.set(ip, recent);
  return true;
}
function auth(req) {
  if (!process.env.API_KEY) return;
  const token =
    req.headers.authorization?.replace(/^Bearer\s+/i, "") ||
    req.headers["x-api-key"];
  const expected = Buffer.from(process.env.API_KEY);
  const actual = Buffer.from(token || "");
  if (
    expected.length !== actual.length ||
    !crypto.timingSafeEqual(expected, actual)
  )
    throw new ApiError(401, "UNAUTHORIZED", "缺少或无效的 API 凭证");
}
function log(event, fields = {}) {
  console.log(JSON.stringify({ time: now(), event, ...fields }));
}
function mime(file) {
  return (
    {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".gif": "image/gif",
      ".ico": "image/x-icon",
      ".wav": "audio/wav",
      ".mp3": "audio/mpeg",
      ".m4a": "audio/mp4",
      ".ogg": "audio/ogg",
      ".webm": "video/webm",
      ".mp4": "video/mp4",
      ".woff": "font/woff",
      ".woff2": "font/woff2",
      ".ttf": "font/ttf",
      ".eot": "application/vnd.ms-fontobject",
      ".zip": "application/zip",
    }[path.extname(file).toLowerCase()] || "application/octet-stream"
  );
}

function isPublicStaticPath(requestPath) {
  const parts = requestPath.split("/").filter(Boolean);
  if (parts.length === 1) {
    return PUBLIC_ROOT_FILES.has(parts[0]) || /^__next\.[\w.-]+\.txt$/.test(parts[0]);
  }
  if (parts[0] === "assets" && parts[1] === "visual-bank" && /\.(png|jpe?g|webp|svg)$/i.test(parts[parts.length - 1])) {
    return true;
  }
  return PUBLIC_NESTED_FILES.has(parts.join("/")) || PUBLIC_ROOT_DIRECTORIES.has(parts[0]);
}

function getTopic(text) {
  const entries = [
    [/快速排序|排序|sort/i, ["快速排序", "算法"]],
    [/TCP|握手|网络|HTTP|HTTPS/i, ["TCP 协议基础", "计算机网络"]],
    [/进程|线程|死锁|操作系统/i, ["进程与线程", "操作系统"]],
    [/二叉树|树|遍历/i, ["二叉树遍历", "数据结构"]],
    [/数据库|SQL|事务/i, ["数据库事务", "数据库"]],
    [/二分|查找|search/i, ["二分查找", "算法"]],
  ];
  const match = entries.find(([pattern]) => pattern.test(text));
  return match
    ? { title: match[1][0], subject: match[1][1] }
    : { title: text.slice(0, 40), subject: "综合学习" };
}
function buildLessonPlan(questionText, topic) {
  const stepLibrary = {
    快速排序: [
      "确定基准值 pivot，并说明它用于划分待排序区间。",
      "从两端扫描，把小于基准值的元素移到左侧、大于基准值的元素移到右侧。",
      "基准值归位后，对左右两个子区间递归执行相同过程。",
    ],
    "TCP 协议基础": [
      "先明确通信双方：客户端与服务器，以及建立可靠连接的目标。",
      "按时间顺序标出 SYN、SYN+ACK、ACK 三次报文，并说明每一次确认的作用。",
      "结合时序图核对连接建立后双方均具备收发能力。",
    ],
    进程与线程: [
      "先区分资源拥有者与执行单位，建立进程、线程两个概念框。",
      "从地址空间、调度开销、通信方式三个维度逐项比较。",
      "结合并发程序场景总结何时选择进程或线程。",
    ],
    二叉树遍历: [
      "标出根节点、左子树和右子树，建立树形结构图。",
      "按题目要求确定访问顺序，并在每次访问节点时做编号标记。",
      "将访问序列逐项写出，再检查每个节点是否恰好访问一次。",
    ],
    数据库事务: [
      "识别操作是否需要作为一个整体完成，确定事务边界。",
      "用 ACID 四个维度分析原子性、一致性、隔离性和持久性。",
      "结合提交、回滚与并发访问验证最终结果。",
    ],
    二分查找: [
      "确认待查数据已经有序，标出左右边界和中间位置。",
      "比较目标值与中间值，排除不可能的一半区间。",
      "重复更新边界，直到找到目标或区间为空。",
    ],
  };
  const steps = stepLibrary[topic.title] || [
    "完整阅读题干，圈出已知条件、求解目标与限制条件。",
    "将题干转化为相关概念、公式或结构图，明确可使用的方法。",
    "按由已知到结论的顺序逐步推导，每一步都说明依据。",
  ];
  const scenes = [
    {
      index: 1,
      name: "完整题目展示与目标定位",
      visual: "全屏展示完整题干；高亮已知条件、问题和关键词",
      narration: `现在来看完整题目：${questionText}。先不要急于计算，先圈出题目给出的条件，并明确本题最终需要求什么。`,
    },
    {
      index: 2,
      name: "解题思路与核心知识点",
      visual: `知识点卡片：${topic.title}；用关系图连接条件与目标`,
      narration: `这道题考查的是${topic.title}。我们的总体思路是先建立正确的分析框架，再按步骤逐一推导。`,
    },
    ...steps.map((step, index) => ({
      index: index + 3,
      name: `关键步骤 ${index + 1}`,
      visual:
        index === 1
          ? "逐步标注、箭头与关系/流程图分析"
          : "公式、表格或结构图上的动态高亮",
      narration: `第 ${index + 1} 步，${step}`,
    })),
    {
      index: steps.length + 3,
      name: "结论检验与方法总结",
      visual: "高亮最终结论；用检查清单回顾关键步骤",
      narration: `最后回顾：先读懂题意，再抓住${topic.title}的核心方法，按照刚才的步骤完成推导，并用题目条件检查结论是否合理。`,
    },
  ];
  return {
    questionText,
    topic: topic.title,
    learningGoal: `理解“${topic.title}”题目的分析路径并能独立完成同类题。`,
    solutionSteps: steps,
    solutionOverview: `题目完整呈现后，依次完成条件提取、核心方法匹配、分步推导和结论检验。`,
    scenes,
    narration: scenes.map((scene) => scene.narration).join("\n"),
  };
}
function generateQuestions(text, config = {}) {
  const difficulty = enumValue(
    config.difficulty,
    ["easy", "medium", "hard"],
    "medium",
    "difficulty",
  );
  const requested =
    Array.isArray(config.types) && config.types.length
      ? config.types
      : ["choice", "true_false", "fill_blank"];
  const types = requested.map((type) =>
    enumValue(type, ["choice", "true_false", "fill_blank"], null, "题型"),
  );
  const count = Math.min(Math.max(Number(config.count || 3), 1), 10);
  const topic = getTopic(text);
  const idBase = crypto.randomUUID();
  const facts = {
    快速排序: ["分治", "基准值 pivot", "O(n log n)"],
    "TCP 协议基础": ["可靠传输", "三次握手", "确认机制"],
    进程与线程: ["资源分配", "CPU 调度", "并发执行"],
    二叉树遍历: ["前序遍历", "中序遍历", "后序遍历"],
    数据库事务: ["原子性", "一致性", "隔离性"],
    二分查找: ["有序", "中间元素", "O(log n)"],
  };
  const terms = facts[topic.title] || [topic.title, "核心概念", "实践应用"];
  const questions = [];
  for (let index = 0; index < count; index += 1) {
    const type = types[index % types.length];
    const key = terms[index % terms.length];
    const id = `${idBase}-${index}`;
    if (type === "choice")
      questions.push({
        id,
        type,
        difficulty,
        content: `关于“${topic.title}”，下列哪一项最符合本节的核心关键词？`,
        options: [key, "随机猜测", "与主题无关的结论", "跳过学习"],
        correctAnswer: key,
        explanation: `“${key}”是“${topic.title}”的重要学习要点。`,
      });
    if (type === "true_false")
      questions.push({
        id,
        type,
        difficulty,
        content: `判断题：学习“${topic.title}”时，理解“${key}”有助于掌握主题。`,
        options: ["正确", "错误"],
        correctAnswer: "正确",
        explanation: `“${key}”与“${topic.title}”直接相关。`,
      });
    if (type === "fill_blank")
      questions.push({
        id,
        type,
        difficulty,
        content: `填空题：“${topic.title}”的一个核心关键词是 ______。`,
        options: [],
        correctAnswer: key,
        acceptedAnswers: [key.toLowerCase()],
        explanation: `参考答案为“${key}”。`,
      });
  }
  return { topic, questions };
}
function grade(question, answer) {
  const submitted = cleanText(answer, "answer");
  const norm = (value) => String(value).normalize("NFC").trim().toLowerCase();
  const candidates = [
    question.correctAnswer,
    ...(question.acceptedAnswers || []),
  ].map(norm);
  if (candidates.includes(norm(submitted))) return true;
  if (question.type === "choice") {
    const opts = Array.isArray(question.options) ? question.options : [];
    const correct = String(question.correctAnswer ?? "").trim();
    // 提交形式可能是字母 A-D，也可能是选项文本；correctAnswer 也兼容字母或文本两种编码。
    const letterIdx = ["A", "B", "C", "D"].indexOf(submitted.toUpperCase());
    if (
      letterIdx >= 0 &&
      opts[letterIdx] != null &&
      norm(opts[letterIdx]) === norm(correct)
    )
      return true;
    if (
      /^[A-D]$/i.test(correct) &&
      submitted.toUpperCase() === correct.toUpperCase()
    )
      return true;
  }
  return false;
}

// ── 学情采集：客户端标识 / 知识点 / 归因 / 诊断聚合 ──
function getClientId(req) {
  const provided = (req.headers["x-client-id"] || "").toString().trim();
  if (/^[A-Za-z0-9-]{8,64}$/.test(provided)) return provided;
  return "ip:" + getClientIp(req).replace(/[^A-Za-z0-9.:]/g, "_");
}
function normalizeTopic(raw, fallbackText) {
  if (raw && typeof raw === "object" && raw.title)
    return {
      title: String(raw.title).slice(0, 60),
      subject: String(raw.subject || "综合学习").slice(0, 40),
    };
  const parsed = getTopic(String(raw || fallbackText || "综合学习"));
  return { title: parsed.title, subject: parsed.subject };
}
const MISTAKE_CAUSES = [
  "concept",
  "confusion",
  "method",
  "misread",
  "careless",
  "calc",
  "unknown",
];
function mistakeCauseLabel(cause) {
  return (
    {
      concept: "概念不清",
      confusion: "概念混淆",
      careless: "粗心失误",
      method: "方法不当",
      misread: "审题失误",
      calc: "计算失误",
      unknown: "暂无法判断",
    }[cause] || "暂无法判断"
  );
}
function masteryLevel(attempts, correct) {
  if (!attempts) return "未接触";
  const rate = correct / attempts;
  if (attempts >= 3 && rate >= 0.8) return "掌握";
  if (rate >= 0.6) return "一般";
  return "薄弱";
}
// 错题归因（DeepSeek-V4.1-Flash，失败回退 unknown + 通用建议）
async function analyzeMistakeWithLLM(record) {
  const cfg = getDeepSeekConfig();
  if (!cfg.apiKey)
    return {
      cause: "unknown",
      causeText: "未配置 DEEPSEEK_API_KEY，无法进行 AI 归因",
      suggestion: `建议重新学习「${record.topic.title}」相关知识点后重做本题。`,
    };
  const system = "你是资深学科教师，擅长诊断学生错题根因。只输出合法 JSON。";
  const prompt = `学生答错了一道题，请像老师一样诊断真正的错误原因，并给出针对性学习建议。
题目：${record.question}
正确答案：${record.correctAnswer}
学生答案：${record.userAnswer}
选项：${Array.isArray(record.options) && record.options.length ? record.options.join("、") : "（无选项信息）"}
知识点：${record.topic.title}（${record.topic.subject}）
题型：${record.type}

请先对比"学生答案"与"正确答案"，判断差异属于哪一类，再选最贴切的一个类别：
- concept(概念不清)：完全没掌握相关概念或知识点本身
- confusion(概念混淆)：混淆了两个相近概念或相近选项
- method(方法不当)：概念基本懂，但解题思路、步骤或方法选错了
- misread(审题失误)：看错题意、漏看或误解题目条件
- careless(粗心失误)：本会做，因笔误、漏项、抄错、看错序号等低级失误
- calc(计算失误)：计算或推导过程中数值、符号、运算出错
- unknown(信息不足)：从现有信息无法判断具体原因

严格按如下 JSON 输出（不要任何其他内容）：
{"cause":"concept|confusion|method|misread|careless|calc|unknown","causeText":"一句话点明具体错误原因（不超过 30 字）","suggestion":"具体可操作的学习建议，引用对应知识点或学习资源"}`;
  const startedAt = Date.now();
  log("mistake.analyze.request", { mistakeId: record.id, topic: record.topic.title });
  try {
    const json = await llmJson({
      provider: "deepseek",
      system,
      user: prompt,
      maxTokens: 512,
      temperature: 0.3,
      timeoutMs: 60_000,
      label: "错题归因",
      jsonMode: true,
      disableThinking: true,
    });
    if (!json) throw new Error("归因返回无法解析");
    const cause = MISTAKE_CAUSES.includes(String(json.cause).toLowerCase())
      ? String(json.cause).toLowerCase()
      : "unknown";
    const result = {
      cause,
      causeText: String(json.causeText || "").slice(0, 200),
      suggestion: String(json.suggestion || "").slice(0, 300),
    };
    log("mistake.analyze.success", { mistakeId: record.id, cause, ms: Date.now() - startedAt });
    return result;
  } catch (e) {
    log("mistake.analyze.failed", { mistakeId: record.id, code: e.code || "UNKNOWN", message: e.message, ms: Date.now() - startedAt });
    return {
      cause: "unknown",
      causeText: "AI 归因暂时不可用",
      suggestion: `建议先复习「${record.topic.title}」相关知识点，再重做本题。`,
    };
  }
}
function buildDiagnostics(clientId, from, to) {
  const inRange = (ts) => {
    const t = new Date(ts || 0).getTime();
    return Number.isFinite(t) && (!from || t >= from) && (!to || t <= to);
  };
  const list = store.data.attempts.filter(
    (a) => a.clientId === clientId && inRange(a.createdAt),
  );
  const total = list.length;
  const correct = list.filter((a) => a.correct).length;
  const byTopic = new Map();
  for (const a of list) {
    const key = a.topic?.title || "未分类";
    const entry = byTopic.get(key) || {
      topic: key,
      subject: a.topic?.subject || "综合学习",
      attempts: 0,
      correct: 0,
    };
    entry.attempts++;
    if (a.correct) entry.correct++;
    byTopic.set(key, entry);
  }
  const topics = [...byTopic.values()]
    .map((t) => ({
      ...t,
      correctRate: t.attempts ? t.correct / t.attempts : 0,
      masteryLevel: masteryLevel(t.attempts, t.correct),
    }))
    .sort((x, y) => x.correctRate - y.correctRate);
  const mistakes = store.data.mistakes.filter(
    (m) => m.clientId === clientId && inRange(m.createdAt),
  );
  const reviewed = mistakes.filter((m) => m.reviewed).length;
  const trendMap = new Map();
  for (const a of list) {
    const day = String(a.createdAt || "").slice(0, 10);
    if (!day) continue;
    const entry = trendMap.get(day) || { date: day, attempts: 0, correct: 0 };
    entry.attempts++;
    if (a.correct) entry.correct++;
    trendMap.set(day, entry);
  }
  const trend = [...trendMap.values()]
    .map((t) => ({ ...t, accuracy: t.attempts ? t.correct / t.attempts : 0 }))
    .sort((x, y) => x.date.localeCompare(y.date));
  return {
    summary: {
      totalAttempts: total,
      correctCount: correct,
      accuracy: total ? Math.round((correct / total) * 100) / 100 : 0,
      topics,
      weakTopics: topics.filter((t) => t.masteryLevel === "薄弱"),
      mistakeCount: mistakes.length,
      reviewedCount: reviewed,
      reviewRate: mistakes.length
        ? Math.round((reviewed / mistakes.length) * 100) / 100
        : 0,
      trend,
    },
  };
}

async function callProvider(url, apiKey, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok)
    throw new ApiError(
      502,
      "PROVIDER_ERROR",
      `第三方生成服务返回 ${response.status}`,
    );
  const result = await response.json();
  const assetUrl = result.url || result.data?.url || result.output?.url;
  if (!assetUrl || typeof assetUrl !== "string")
    throw new ApiError(
      502,
      "PROVIDER_INVALID_RESPONSE",
      "第三方服务未返回媒体 URL",
    );
  return assetUrl;
}
async function writeSilentWav(text, speed) {
  const seconds = Math.max(
    1,
    Math.min(10, Math.ceil(text.length / (15 * speed))),
  );
  const rate = 8000;
  const bytes = seconds * rate * 2;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + bytes, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(bytes, 40);
  const file = path.join("audio", safeFileName("tts", ".wav"));
  await fs.writeFile(
    path.join(STORAGE_DIR, file),
    Buffer.concat([header, Buffer.alloc(bytes)]),
  );
  return {
    url: publicAsset(file),
    mimeType: "audio/wav",
    provider: "local-development",
    durationSeconds: seconds,
  };
}
// ── 豆包 Seedance 视频生成 ──
async function createDoubaoTask(query) {
  if (!process.env.ARK_API_KEY)
    throw new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "未配置 ARK_API_KEY，请在 .env 中设置",
    );
  const model = process.env.ARK_VIDEO_MODEL || "doubao-seedance-1-0-pro-250528";
  const prompt = `专业的教学内容可视化动画，关于：${query}。深色背景上，使用清晰的大号中文字体逐步展示该知识点的核心概念、定义、公式、流程图、代码示例和关键步骤，配合手绘风格的箭头、高亮框和动态标注来强调重点，文字始终清晰可读，镜头平滑移动聚焦不同内容区域，纯图形化表达，无人物、无水印 --resolution 480p --ratio 16:9 --duration 12 --camera_fixed false --watermark false`;
  const res = await fetch(
    "https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.ARK_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        content: [{ type: "text", text: prompt }],
      }),
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(
      502,
      "PROVIDER_ERROR",
      `豆包返回 ${res.status}: ${err.error?.message || "未知错误"}`,
    );
  }
  const data = await res.json();
  if (!data.id) throw new ApiError(502, "PROVIDER_ERROR", "豆包未返回任务 ID");
  return data.id;
}

async function getDoubaoTaskStatus(taskId) {
  if (!process.env.ARK_API_KEY)
    throw new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "未配置 ARK_API_KEY，请在 .env 中设置",
    );
  const res = await fetch(
    `https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks/${taskId}`,
    {
      headers: { Authorization: `Bearer ${process.env.ARK_API_KEY}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(
      502,
      "PROVIDER_ERROR",
      `豆包返回 ${res.status}: ${err.error?.message || "未知错误"}`,
    );
  }
  const data = await res.json();
  if (data.status === "failed" && data.extra?.error) {
    log("video.failed", { taskId, error: data.extra.error });
  }
  return {
    status: data.status,
    video_url: data.status === "succeeded" ? data.content?.video_url : null,
    error: data.extra?.error,
    updated_at: data.updated_at,
  };
}

// ════════════ 统一 LLM 路由：仅保留 DeepSeek（主力）与 豆包 ARK（暂存备用）════════════
function llmProviderConfig(provider = "deepseek") {
  if (provider === "ark") {
    const apiKey = process.env.ARK_API_KEY;
    if (!apiKey) throw new ApiError(503, "SERVICE_UNAVAILABLE", "未配置 ARK_API_KEY（豆包暂存备用）");
    return {
      apiKey,
      model: process.env.ARK_CHAT_MODEL || "doubao-1-5-pro-32k-250115",
      endpoint: "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
    };
  }
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new ApiError(503, "SERVICE_UNAVAILABLE", "未配置 DEEPSEEK_API_KEY");
  const base = (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
  return {
    apiKey,
    model: process.env.DEEPSEEK_MODEL || "deepseek-flash",
    endpoint: base + "/chat/completions",
  };
}

// 一次 chat 调用，返回解析后的 JSON（自动走 parseLLMJson 容错）
async function llmJson({
  provider = "deepseek",
  model,
  system,
  user,
  maxTokens = 4096,
  temperature = 0.4,
  timeoutMs = 120_000,
  label = "",
  jsonMode = true,
  disableThinking = true,
}) {
  const cfg = llmProviderConfig(provider);
  const reqBody = {
    model: model || cfg.model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    max_tokens: maxTokens,
    temperature,
  };
  if (jsonMode && provider === "deepseek") reqBody.response_format = { type: "json_object" };
  if (provider === "deepseek") {
    reqBody.thinking = { type: disableThinking ? "disabled" : "enabled" };
    if (!disableThinking && reqBody.max_tokens < 12000) reqBody.max_tokens = 12000;
  }
  const res = await fetch(cfg.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify(reqBody),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(502, "PROVIDER_ERROR", `${provider} 返回 ${res.status}: ${err.error?.message || "未知错误"}`);
  }
  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content?.trim();
  if (!raw) throw new Error(`LLM 未返回内容${label ? `（${label}）` : ""}`);
  const parsed = parseLLMJson(raw);
  const u = data.usage || {};
  const usage = {
    hit: Number(u.prompt_cache_hit_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0) || 0,
    miss: Number(u.prompt_cache_miss_tokens ?? Math.max(0, (Number(u.prompt_tokens) || 0) - (Number(u.prompt_cache_hit_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0) || 0))) || 0,
    output: Number(u.completion_tokens || 0) || 0,
  };
  return { parsed, usage };
}

function isDeepSeekPeakBeijingTime(date = new Date()) {
  // 北京时间 UTC+8，工作日 9:00-12:00 / 14:00-18:00 为高峰（其余含周末为闲时半价）
  const bj = new Date(date.getTime() + 8 * 3600 * 1000);
  const day = bj.getUTCDay();
  if (day === 0 || day === 6) return false;
  const h = bj.getUTCHours();
  return (h >= 9 && h < 12) || (h >= 14 && h < 18);
}

function createUsageTracker(modelName = "deepseek-flash") {
  const acc = { calls: 0, cacheHitTokens: 0, cacheMissTokens: 0, outputTokens: 0, model: modelName };
  return {
    add(usage, model) {
      if (model) acc.model = model;
      if (!usage) return;
      acc.calls += 1;
      acc.cacheHitTokens += Number(usage.hit || 0);
      acc.cacheMissTokens += Number(usage.miss || 0);
      acc.outputTokens += Number(usage.output || 0);
    },
    summary() {
      const totalIn = acc.cacheHitTokens + acc.cacheMissTokens;
      const hitRatePct = totalIn > 0 ? Math.round((acc.cacheHitTokens / totalIn) * 1000) / 10 : 0;
      const peak = isDeepSeekPeakBeijingTime();
      const mult = peak ? 2 : 1;
      // 统一 DeepSeek-V4.1-Flash 官方价（元/百万 tokens）：闲时 hit=0.02 miss=1.0 out=4.0（高峰 2x）
      const rHit = 0.02 * mult;
      const rMiss = 1.0 * mult;
      const rOut = 4.0 * mult;
      const costYuan =
        (acc.cacheHitTokens * rHit + acc.cacheMissTokens * rMiss + acc.outputTokens * rOut) / 1_000_000;
      return {
        ...acc,
        totalInputTokens: totalIn,
        hitRatePct,
        pricingPeriod: peak ? "peak" : "off-peak",
        estimatedCostYuan: Number(costYuan.toFixed(4)),
      };
    },
  };
}

// 默认仅使用 DeepSeek-V4.1-Flash-1017；豆包 ARK 仅作暂存备用回退
async function llmJsonWithFallback(opts) {
  const preferred = String(opts.preferredProvider || "deepseek").trim().toLowerCase();
  const candidates = [...new Set([preferred, "deepseek", "ark"])].filter((p) => {
    if (p === "deepseek") return !!process.env.DEEPSEEK_API_KEY;
    if (p === "ark") return !!process.env.ARK_API_KEY;
    return false;
  });
  if (!candidates.length) {
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "未配置 DEEPSEEK_API_KEY");
  }
  let lastErr = null;
  for (const provider of candidates) {
    try {
      const cfg = llmProviderConfig(provider);
      const { parsed: json, usage } = await llmJson({
        ...opts,
        provider,
        model: opts.providerModels?.[provider] || undefined,
        jsonMode: opts.jsonMode !== false && provider === "deepseek",
        disableThinking: provider === "deepseek" && !opts.enableThinking,
      });
      return { json, usage, provider, model: opts.providerModels?.[provider] || cfg.model };
    } catch (e) {
      lastErr = e;
      log("llm.fallback", { provider, label: opts.label || "", message: e.message });
    }
  }
  throw lastErr || new ApiError(502, "PROVIDER_ERROR", "所有模型调用均失败");
}

// 纯文本/代码模式调用（供 Pro 自由导演模式直接生成高质量 Canvas 2D 代码，避免 JSON 字符串转义出错）
async function llmTextWithFallback(opts) {
  const preferred = String(opts.preferredProvider || "deepseek").trim().toLowerCase();
  const candidates = [...new Set([preferred, "deepseek", "ark"])].filter((p) => {
    if (p === "deepseek") return !!process.env.DEEPSEEK_API_KEY;
    if (p === "ark") return !!process.env.ARK_API_KEY;
    return false;
  });
  if (!candidates.length) {
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "未配置 DEEPSEEK_API_KEY");
  }
  let lastErr = null;
  for (const provider of candidates) {
    try {
      const cfg = llmProviderConfig(provider);
      const model = opts.providerModels?.[provider] || cfg.model;
      const reqBody = {
        model,
        messages: [
          { role: "system", content: opts.system },
          { role: "user", content: opts.user },
        ],
        max_tokens: opts.maxTokens || 4800,
        temperature: opts.temperature ?? 0.55,
      };
      if (provider === "deepseek") {
        reqBody.thinking = { type: opts.enableThinking ? "enabled" : "disabled" };
        if (opts.enableThinking && reqBody.max_tokens < 12000) reqBody.max_tokens = 12000;
      }
      const res = await fetch(cfg.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify(reqBody),
        signal: AbortSignal.timeout(opts.timeoutMs || 120_000),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new ApiError(502, "PROVIDER_ERROR", `${provider} 返回 ${res.status}: ${err.error?.message || "未知错误"}`);
      }
      const data = await res.json();
      const text = data.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error(`LLM 未返回文本内容${opts.label ? `（${opts.label}）` : ""}`);
      const u = data.usage || {};
      const usage = {
        hit: Number(u.prompt_cache_hit_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0) || 0,
        miss: Number(u.prompt_cache_miss_tokens ?? Math.max(0, (Number(u.prompt_tokens) || 0) - (Number(u.prompt_cache_hit_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0) || 0))) || 0,
        output: Number(u.completion_tokens || 0) || 0,
      };
      return { text, usage, provider, model };
    } catch (e) {
      lastErr = e;
      log("llm.text.fallback", { provider, label: opts.label || "", message: e.message });
    }
  }
  throw lastErr || new ApiError(502, "PROVIDER_ERROR", "所有代码模型调用均失败");
}

// ════════════ 纯代码动画课件（format: 3）：统一 DeepSeek-V4.1-Flash 编排 + 自由导演 Canvas ════════════

const DEEPSEEK_VOICES = ["stella", "tide"];
function resolveTtsChoice(rawVoice) {
  const v = String(rawVoice || process.env.DEFAULT_TTS_VOICE || "zh-CN-XiaoxiaoNeural").trim();
  const lower = v.toLowerCase();
  if (lower === "none" || lower === "mute" || lower === "silent") {
    return { provider: "none", voice: "none" };
  }
  if (DEEPSEEK_VOICES.includes(lower)) {
    return { provider: "deepseek", voice: lower };
  }
  const matchedEdge = EDGE_TTS.EDGE_VOICES.find((ev) => ev.toLowerCase() === lower);
  if (matchedEdge) return { provider: "edge", voice: matchedEdge };
  return { provider: "edge", voice: "zh-CN-XiaoxiaoNeural" };
}
// 兼容旧调用点名称
function normalizeDeepSeekVoice(rawVoice) {
  return resolveTtsChoice(rawVoice).voice;
}
function buildMotionPagesMirror(lesson) {
  return (lesson?.scenes || []).map((sc) => ({
    title: sc.title,
    subtitle: sc.kicker,
    text: (sc.beats || []).map((b) => b.narration).join(" "),
    narration: (sc.beats || []).map((b) => ({
      text: b.narration,
      audio: b.audio || null,
      target: null,
      fx: "none",
    })),
  }));
}

function motionLessonToMarkdown(lesson, query) {
  const lines = [`# ${query || lesson?.topic || "学习笔记"}`, "", `> 生成时间：${now()}`, "", "---", ""];
  (lesson?.scenes || []).forEach((sc, i) => {
    lines.push(`## ${i + 1}. ${sc.title}`, "");
    if (sc.kicker) lines.push(`> ${sc.kicker} · 模板：${sc.template}`, "");
    (sc.beats || []).forEach((b, j) => {
      lines.push(`- **[节拍 ${j + 1}]** ${b.narration}`);
    });
    if (sc.template === "code-trace" && sc.props?.code) {
      lines.push("", "```" + (sc.props.language || ""), sc.props.code, "```");
    }
    if (sc.template === "formula-derive" && Array.isArray(sc.props?.steps)) {
      sc.props.steps.forEach((st) => lines.push("", `**${st.label}**：`, "$", st.latex, "$"));
    }
    lines.push("", "---", "");
  });
  return lines.join("\n");
}

// 🔥 自由导演流水线（统一 DeepSeek-V4.1-Flash 编剧 + 并发手写每幕专属 Canvas 2D 电影代码 + VM 安全试演自修复）
async function generateDirectorLessonStaged(query, persona, style, taskId, onProgress, opts = {}) {
  const report = (patch) => {
    try { onProgress && onProgress(patch); } catch (e) {}
  };
  const flashModel = String(process.env.DEEPSEEK_MODEL || "deepseek-flash").trim();
  const requestedVibe = MOTION_SCHEMA.VIBE_STYLES.includes(String(opts.vibeStyle || "").trim())
    ? String(opts.vibeStyle).trim()
    : null;

  let webRes = { items: [], contextText: "", sources: [] };
  if (opts.enableWebSearch !== false && WEB_SEARCH.hasDeepSeekSearchKey()) {
    report({ status: "searching_web", progress: 5 });
    try {
      webRes = await WEB_SEARCH.searchWebFacts(query, { count: 6 });
      log("motion.director.web_search", { taskId, hits: webRes.items.length });
    } catch (e) {
      log("motion.director.web_search_failed", { taskId, message: e.message });
    }
  }

  report({ status: "generating_outline", progress: 12, webSourcesCount: webRes.sources.length, model: flashModel });
  const kbContext = await retrieveKnowledge(query, 3);
  const bpPrompt = MOTION_SCHEMA.buildDirectorBlueprintPrompt(query, persona, kbContext, {
    vibeStyle: requestedVibe || "auto",
    webContext: webRes.contextText,
  });

  let bpRes;
  bpRes = await llmJsonWithFallback({
    providerModels: { deepseek: flashModel },
    enableThinking: false,
    system: bpPrompt.system,
    user: bpPrompt.user,
    maxTokens: 4500,
    temperature: 0.65,
    timeoutMs: 90_000,
    label: "Pro导演分镜蓝图",
    jsonMode: true,
  });
  const { json: blueprint, usage: bpUsage, provider, model } = bpRes;
  const tracker = createUsageTracker(model);
  tracker.add(bpUsage, model);

  const acts = Array.isArray(blueprint?.acts) ? blueprint.acts.slice(0, 4) : [];
  if (!acts.length) throw new ApiError(502, "GENERATION_FAILED", "Pro 导演分镜蓝图生成为空");

  const resolvedVibeStyle =
    requestedVibe ||
    (MOTION_SCHEMA.VIBE_STYLES.includes(String(blueprint?.vibeStyle || "").trim())
      ? String(blueprint.vibeStyle).trim()
      : "obsidian-gold");

  const totalActs = acts.length;
  const actsSummary = acts.map((a, ai) => `第${ai + 1}幕：${a.title} — ${String(a.visualBlueprint || "").slice(0, 50)}`).join("\n");
  report({ status: "generating_pages", progress: 22, total: totalActs, done: 0, model, vibeStyle: resolvedVibeStyle });

  const builtScenes = new Array(totalActs).fill(null);
  let done = 0;

  const runAct = async (act, idx) => {
      const codePrompt = MOTION_SCHEMA.buildDirectorCanvasCodePrompt(act, idx, totalActs, {
        query,
        vibeStyle: resolvedVibeStyle,
        outlineSummary: actsSummary,
      });
      let validCode = null;
      let lastErr = "";
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const userPrompt =
            attempt === 0
              ? codePrompt.user
              : `${codePrompt.user}\n\n【上一次代码试演未通过，请直接修复并重新输出完整代码】错误原因：${lastErr}`;
          const { text, usage: actUsage } = await llmTextWithFallback({
            preferredProvider: provider,
            providerModels: { deepseek: flashModel },
            enableThinking: false,
            system: codePrompt.system,
            user: userPrompt,
            maxTokens: 3800,
            temperature: attempt === 0 ? 0.5 : 0.3,
            timeoutMs: 110_000,
            label: `自由导演第${idx + 1}幕Canvas`,
          });
          tracker.add(actUsage, flashModel);
          const check = CANVAS_SANDBOX.validateCanvasCode(text, {
            beatCount: (act.beats || []).length || 3,
            minDrawCalls: 10,
          });
          if (check.ok) {
            validCode = check.code;
            log("motion.director.canvas_ok", { taskId, idx, attempt, drawCalls: check.drawCalls, len: check.code.length });
            break;
          }
          lastErr = check.error || "未知校验失败";
          log("motion.director.canvas_retry", { taskId, idx, attempt, reason: lastErr });
        } catch (e) {
          lastErr = e.message;
          log("motion.director.canvas_err", { taskId, idx, attempt, message: e.message });
        }
      }

      const rawBeats = Array.isArray(act.beats) && act.beats.length
        ? act.beats.slice(0, 4).map((b, bi) => ({
            id: `s${idx + 1}-b${bi + 1}`,
            narration: String(b?.narration || b?.text || "").trim(),
            action: {
              emphasis: Array.isArray(b?.emphasis) ? b.emphasis : undefined,
              sfx: b?.sfx,
            },
          }))
        : [{ id: `s${idx + 1}-b1`, narration: String(act.title || query).slice(0, 26), action: { sfx: "boom" } }];

      if (validCode) {
        builtScenes[idx] = {
          id: `s${idx + 1}`,
          template: "custom-canvas",
          kicker: act.kicker || `0${idx + 1} · 演进`,
          title: act.title || `第 ${idx + 1} 幕`,
          transition: "fade",
          props: {
            era: act.era || "",
            place: act.place || "",
            source: act.source || "",
            sourceZh: act.sourceZh || "",
            ...(act.needImage && act.imagePrompt ? { imagePrompt: act.imagePrompt } : {}),
            visualSummary: act.visualBlueprint || act.title || "",
            code: validCode,
          },
          beats: rawBeats,
        };
      } else {
        // 极端情况下优雅回退为高冲击力 kinetic 字幕幕，绝不白屏
        builtScenes[idx] = {
          id: `s${idx + 1}`,
          template: "cinematic",
          kicker: act.kicker || `0${idx + 1} · 演进`,
          title: act.title || `第 ${idx + 1} 幕`,
          transition: "fade",
          props: {
            era: act.era || "",
            place: act.place || "",
            source: act.source || "",
            sourceZh: act.sourceZh || "",
            ...(act.needImage && act.imagePrompt ? { imagePrompt: act.imagePrompt } : {}),
            visual: {
              kind: "kinetic",
              kicker: act.title || query,
              lines: rawBeats.map((b, bi) => ({
                text: b.narration.slice(0, 22),
                highlight: (b.action?.emphasis || [])[0] || undefined,
                accent: bi === rawBeats.length - 1 ? "red" : "gold",
              })),
            },
          },
          beats: rawBeats,
        };
      }
      done++;
      report({ status: "generating_pages", progress: 22 + Math.round((done / totalActs) * 40), total: totalActs, done, model, vibeStyle: resolvedVibeStyle });
  };
  // 首幕预热 DeepSeek 前缀硬盘缓存，随后第 2~N 幕并发命中 30x 缓存优惠！
  if (acts.length > 0) await runAct(acts[0], 0);
  if (acts.length > 1) await Promise.all(acts.slice(1).map((act, i) => runAct(act, i + 1)));

  // 第 5 幕：电影金色片名落幕 + 真实文献线索
  const end = blueprint?.ending && typeof blueprint.ending === "object" ? blueprint.ending : {};
  const refs = Array.isArray(end.references) && end.references.length
    ? end.references
    : webRes.sources.map((s) => (s.site ? `${s.title}（${s.site}）` : s.title)).slice(0, 5);
  builtScenes.push({
    id: `s${totalActs + 1}`,
    template: "cinematic",
    kicker: `0${totalActs + 1} · 落幕`,
    title: String(end.title || query).slice(0, 20),
    transition: "fade",
    props: {
      visual: {
        kind: "title",
        title: String(end.title || query).slice(0, 18),
        latin: String(end.latin || "VIBE KNOWLEDGE FILM").slice(0, 48),
        tagline: String(end.tagline || "看见表象之下的真实秩序").slice(0, 32),
        credit: "栈知映 · Pro 导演",
        references: refs,
      },
    },
    beats: [{ id: `s${totalActs + 1}-b1`, narration: "", action: { reveal: 1, sfx: "chime" } }],
  });

  const { lesson, errors } = MOTION_SCHEMA.validateMotionLesson(
    {
      category: blueprint?.category || "深度精讲",
      bgm: blueprint?.bgm,
      vibeStyle: resolvedVibeStyle,
      scenes: builtScenes.filter(Boolean),
    },
    { taskId, query, style, styleMode: "director", subject: opts.subject, grade: opts.grade, vibeStyle: resolvedVibeStyle, sources: webRes.sources },
  );
  const tokenUsage = tracker.summary();
  log("motion.usage.summary", { taskId, styleMode: "director", ...tokenUsage });
  if (errors.length) log("motion.director.schema_fixed", { taskId, count: errors.length, sample: errors.slice(0, 5) });
  return { lesson, provider, model, tokenUsage };
}

async function generateMotionLessonStaged(query, persona, style, taskId, onProgress, styleMode = "cinematic", opts = {}) {
  if (styleMode === "director") {
    return generateDirectorLessonStaged(query, persona, style, taskId, onProgress, opts);
  }
  const report = (patch) => {
    try { onProgress && onProgress(patch); } catch (e) {}
  };
  const maxScenes = styleMode === "cinematic" ? 6 : styleMode === "story" ? 5 : 4;
  const chosenModel = String(process.env.DEEPSEEK_MODEL || "deepseek-flash").trim();
  const requestedVibe = MOTION_SCHEMA.VIBE_STYLES.includes(String(opts.vibeStyle || "").trim())
    ? String(opts.vibeStyle).trim()
    : null;

  let webRes = { items: [], contextText: "", sources: [] };
  if (opts.enableWebSearch !== false && WEB_SEARCH.hasDeepSeekSearchKey()) {
    report({ status: "searching_web", progress: 5 });
    try {
      webRes = await WEB_SEARCH.searchWebFacts(query, { count: 6 });
      log("motion.web_search.ok", { taskId, hits: webRes.items.length, chars: webRes.contextText.length });
    } catch (e) {
      log("motion.web_search.failed", { taskId, message: e.message });
    }
  }

  report({ status: "generating_outline", progress: 10, webSourcesCount: webRes.sources.length });
  const kbContext = await retrieveKnowledge(query, 3);
  const outlinePrompt = MOTION_SCHEMA.buildMotionOutlinePrompt(query, persona, kbContext, styleMode, {
    vibeStyle: requestedVibe || "auto",
    subject: opts.subject,
    grade: opts.grade,
    webContext: webRes.contextText,
  });
  const { json: outlineJson, usage: outlineUsage, provider, model } = await llmJsonWithFallback({
    providerModels: { deepseek: chosenModel },
    system: outlinePrompt.system,
    user: outlinePrompt.user,
    maxTokens: 2200,
    temperature: 0.45,
    timeoutMs: 60_000,
    label: "动画大纲",
    jsonMode: true,
  });
  const tracker = createUsageTracker(model);
  tracker.add(outlineUsage, model);
  const rawOutline = Array.isArray(outlineJson?.scenes) ? outlineJson.scenes : [];
  if (!rawOutline.length) throw new ApiError(502, "GENERATION_FAILED", "动画课程大纲生成为空");
  const subjectPool = opts.subject && MOTION_SCHEMA.SUBJECT_STYLES[opts.subject] ? MOTION_SCHEMA.SUBJECT_STYLES[opts.subject] : null;
  const aiVibe = String(outlineJson?.vibeStyle || "").trim();
  const resolvedVibeStyle = (styleMode === "story" || styleMode === "cinematic")
    ? requestedVibe ||
      (subjectPool && subjectPool.includes(aiVibe)
        ? aiVibe
        : !subjectPool && MOTION_SCHEMA.VIBE_STYLES.includes(aiVibe)
          ? aiVibe
          : subjectPool ? subjectPool[0] : styleMode === "story" ? "gufeng" : "obsidian-gold")
    : undefined;
  const outline = rawOutline.slice(0, maxScenes).map((sc, i) => {
    const vk = String(sc.visualKind || sc.visual_kind || "").trim();
    return {
      kicker: String(sc.kicker || `${String(i + 1).padStart(2, "0")} · 核心阶段`).slice(0, 30),
      chapterTag: String(sc.chapterTag || sc.kicker || `0${i + 1} · 章节`).slice(0, 24),
      title: String(sc.title || `第 ${i + 1} 幕`).slice(0, 48),
      template: styleMode === "story"
        ? "story-stage"
        : styleMode === "cinematic"
          ? "cinematic"
          : MOTION_SCHEMA.MOTION_TEMPLATES.includes(String(sc.template || "").trim())
            ? String(sc.template).trim()
            : i === 0 ? "title-hero" : i === 1 ? "flow-graph" : i === 2 ? "compare-cards" : "title-hero",
      world: String(sc.world || "gate-crowd").trim(),
      propLabel: String(sc.propLabel || "").slice(0, 18),
      assetQuery: String(sc.assetQuery || "").slice(0, 80),
      visualKind: vk,
      needImage: Boolean(sc.needImage ?? sc.need_image) || vk === "hero-art",
      goal: String(sc.goal || sc.title || "").slice(0, 240),
    };
  });

  const total = outline.length;
  report({ status: "generating_pages", progress: 18, total, done: 0, model, vibeStyle: resolvedVibeStyle });

  const rawScenes = new Array(total).fill(null);
  let done = 0;
  const outlineSummary = outline.map((o, oi) => `第${oi + 1}幕(${o.visualKind || o.template})：${o.title} — ${o.goal}`).join("\n");
  const runScene = async (item, idx) => {
      const prompt = MOTION_SCHEMA.buildMotionScenePrompt(item, idx, total, {
        query,
        persona,
        kbContext,
        webContext: webRes.contextText,
        vibeStyle: resolvedVibeStyle,
        subject: opts.subject,
        grade: opts.grade,
        outlineSummary,
      });
      let sceneObj = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const { json, usage: scUsage } = await llmJsonWithFallback({
            preferredProvider: provider,
            providerModels: { deepseek: chosenModel },
            system: prompt.system,
            user: attempt === 0 ? prompt.user : prompt.user + "\n\n【注意】上一次输出未通过校验，请严格按照 JSON 结构返回合法单幕对象。",
            maxTokens: 2400,
            temperature: 0.4,
            timeoutMs: 90_000,
            label: `动画第${idx + 1}幕`,
            jsonMode: true,
          });
          tracker.add(scUsage, chosenModel);
          const candidate = Array.isArray(json?.scenes) ? json.scenes[0] : json;
          if (candidate && styleMode === "cinematic") candidate.template = "cinematic";
          if (candidate && styleMode === "story") candidate.template = "story-stage";
          const validated = MOTION_SCHEMA.validateMotionScene(candidate, idx);
          if (validated.scene) {
            sceneObj = validated.scene;
            break;
          }
        } catch (e) {
          log("motion.scene.retry", { idx, attempt, message: e.message });
        }
      }
      if (!sceneObj) {
        sceneObj = MOTION_SCHEMA.validateMotionScene(
          styleMode === "cinematic"
            ? {
                id: `s${idx + 1}`,
                template: "cinematic",
                kicker: item.kicker,
                title: item.title,
                props: {
                  era: `第 ${idx + 1} 幕`,
                  place: query.slice(0, 16),
                  visual: idx === total - 1
                    ? { kind: "title", title: query.slice(0, 14), tagline: item.goal.slice(0, 28) || "看见背后的秩序" }
                    : { kind: "bignumber", value: `0${idx + 1}`, label: item.title, sub: item.goal.slice(0, 32) },
                },
                beats: [{ id: `s${idx + 1}-b1`, narration: idx === total - 1 ? "" : (item.goal.slice(0, 26) || item.title) }],
              }
            : {
                id: `s${idx + 1}`,
                template: "title-hero",
                kicker: item.kicker,
                title: item.title,
                props: { headline: item.title, subheadline: item.goal || query, tags: [{ label: "核心要点", detail: item.goal || query }] },
                beats: [{ id: `s${idx + 1}-b1`, narration: item.goal || `来看这一幕的核心内容：${item.title}。`, action: { revealCount: 1 } }],
              },
          idx,
        ).scene;
      }
      rawScenes[idx] = sceneObj;
      done++;
      report({ status: "generating_pages", progress: 16 + Math.round((done / total) * 38), total, done, model });
  };
  // 首幕预热 DeepSeek 硬盘前缀缓存，随后第 2~N 幕并发命中 30x-50x 缓存优惠！
  if (outline.length > 0) await runScene(outline[0], 0);
  if (outline.length > 1) await Promise.all(outline.slice(1).map((item, i) => runScene(item, i + 1)));

  const { lesson, errors } = MOTION_SCHEMA.validateMotionLesson(
    { category: outlineJson?.category || "AI 精讲", bgm: outlineJson?.bgm, vibeStyle: resolvedVibeStyle, scenes: rawScenes.filter(Boolean) },
    { taskId, query, style, styleMode, subject: opts.subject, grade: opts.grade, vibeStyle: resolvedVibeStyle, sources: webRes.sources },
  );
  const tokenUsage = tracker.summary();
  log("motion.usage.summary", { taskId, styleMode, ...tokenUsage });
  if (errors.length) log("motion.schema_fixed", { taskId, count: errors.length, sample: errors.slice(0, 5) });
  return { lesson, provider, model, tokenUsage };
}

// ── 阿里云百炼 Qwen-Image 3.0 电影感场景氛围配图（最多并发绘制 3 幕，单张失败自动回退纯黑金程序化舞台）──
async function generateMotionSceneImages(taskId, lesson, onProgress, opts = {}) {
  if (!QWEN_IMAGE.hasQwenImageKey()) return { total: 0, done: 0, failed: 0 };
  const storybookMode = Boolean(opts.storybookMode);
  const candidates = [];
  (lesson.scenes || []).forEach((sc, si) => {
    const prompt = sc?.props?.imagePrompt;
    if (prompt && !sc.props.imageUrl) {
      const priority = sc?.props?.visual?.kind === "hero-art" ? 0 : si === 0 ? 1 : 2;
      candidates.push({ si, prompt, priority });
    }
  });
  // 精品绘本模式：为关键 2 幕（第 1 幕开篇 + 第 3/4 幕高潮）自动构造无字少儿绘本级主图提示词
  if (storybookMode && candidates.length === 0 && Array.isArray(lesson.scenes) && lesson.scenes.length > 0) {
    const keyIndices = lesson.scenes.length >= 3 ? [0, 2] : [0];
    for (const si of keyIndices) {
      const sc = lesson.scenes[si];
      if (!sc || sc.props?.imageUrl) continue;
      const firstLine = String(sc.beats?.[0]?.narration || "").trim();
      const autoPrompt = `儿童绘本插画主视觉场景：${lesson.topic || sc.title}，${sc.title}，${firstLine}，画面充满童趣故事感，主角生动可爱，宽幅电影构图`.slice(0, 200);
      candidates.push({ si, prompt: autoPrompt, priority: si === 0 ? 0 : 1 });
    }
  }
  candidates.sort((a, b) => a.priority - b.priority || a.si - b.si);
  const jobs = candidates.slice(0, storybookMode ? 2 : 3);
  if (!jobs.length) return { total: 0, done: 0, failed: 0 };

  const imgDir = path.join(STORAGE_DIR, "images");
  await fs.mkdir(imgDir, { recursive: true });
  const batchId = Date.now().toString(36);
  const vibeStyle = lesson.vibeStyle || "obsidian-gold";
  let done = 0;
  let failed = 0;
  try { onProgress && onProgress({ done: 0, total: jobs.length }); } catch (e) {}

  await Promise.all(
    jobs.map(async (job) => {
      try {
        const res = await QWEN_IMAGE.generateQwenImage(job.prompt, { vibeStyle });
        const file = path.join("images", `mi-${String(taskId).slice(0, 8)}-${batchId}-s${job.si}.${res.ext}`);
        await fs.writeFile(path.join(STORAGE_DIR, file), res.buf);
        lesson.scenes[job.si].props.imageUrl = publicAsset(file);
        if (storybookMode) lesson.scenes[job.si].props.storybookArt = true;
        try {
          await VISUAL_ASSET_RAG.registerGeneratedAsset({
            storageDir: STORAGE_DIR,
            query: `${lesson.topic || ""} ${job.prompt}`.trim(),
            fileRelPath: file,
            subject: lesson.subject,
            style: lesson.vibeStyle,
            source: "qwen-image",
          });
        } catch {}
        log("motion.image.scene_ok", { taskId, si: job.si, model: res.model, bytes: res.buf.length });
      } catch (e) {
        failed++;
        log("motion.image.scene_failed", { taskId, si: job.si, message: e.message });
      }
      done++;
      try { onProgress && onProgress({ done, total: jobs.length }); } catch (e) {}
    }),
  );

  log("motion.image.complete", { taskId, total: jobs.length, done, failed });
  return { total: jobs.length, done, failed };
}

// ── DeepSeek 官方 TTS（POST /v1/tools/tts → 标准 WAV，自动修正流式头并计算精确毫秒时长）──
async function deepseekTtsWav(text, voice) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new ApiError(503, "SERVICE_UNAVAILABLE", "未配置 DEEPSEEK_API_KEY");
  const base = (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
  const voiceId = normalizeDeepSeekVoice(voice);
  const res = await fetch(base + "/v1/tools/tts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + apiKey,
    },
    body: JSON.stringify({
      text: String(text || "").trim(),
      voice_id: voiceId,
      format: "wav",
      filter_markdown: true,
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => "");
    throw new ApiError(502, "PROVIDER_ERROR", `DeepSeek TTS 返回 ${res.status}: ${errTxt.slice(0, 200)}`);
  }
  const raw = Buffer.from(await res.arrayBuffer());
  if (raw.length < 44 || raw.subarray(0, 4).toString("ascii") !== "RIFF") {
    throw new ApiError(502, "PROVIDER_ERROR", "DeepSeek TTS 未返回有效 WAV 音频");
  }
  return MOTION_SCHEMA.fixAndMeasureWav(raw);
}

// 纯代码动画逐拍配音：默认使用免费微软 Edge-TTS（含真实 WordBoundary 词级时间戳）；完整保留 DeepSeek 官方 TTS 可选
function isEnglishPrimaryBeatText(text) {
  const s = String(text || "");
  const asciiCount = (s.match(/[A-Za-z]/g) || []).length;
  const cjkCount = (s.match(/[\u4e00-\u9fff]/g) || []).length;
  const total = asciiCount + cjkCount;
  return total > 0 && asciiCount / total >= 0.55;
}

async function createMotionCoursewareTTS(taskId, lesson, rawVoice, onProgress) {
  const jobs = [];
  (lesson.scenes || []).forEach((sc, si) => {
    (sc.beats || []).forEach((b, bi) => {
      if (String(b.narration || "").trim()) {
        jobs.push({
          si,
          bi,
          text: b.narration,
          speaker: b.speaker || b.action?.speaker || null,
          speakLang: b.action?.speakLang || null,
        });
      }
    });
  });
  if (!jobs.length) return { provider: "none", total: 0, failed: 0 };

  const choice = resolveTtsChoice(rawVoice);
  if (choice.provider === "none") {
    const pages = buildMotionPagesMirror(lesson);
    await store.update("coursewareTasks", taskId, { lesson, pages, voice: "none", error: null });
    log("motion.tts.complete", { taskId, provider: "none", voice: "none", total: jobs.length, failed: 0 });
    return { provider: "none", total: jobs.length, failed: 0 };
  }

  const audioDir = path.join(STORAGE_DIR, "audio");
  await fs.mkdir(audioDir, { recursive: true });
  const batchId = Date.now().toString(36);
  const out = {};
  let failed = 0;
  const isKindergarten = lesson.grade === "kindergarten";
  const defaultRate = isKindergarten ? "-8%" : "+4%";
  const defaultPitch = isKindergarten ? "+4Hz" : "+0Hz";

  if (choice.provider === "edge") {
    await EDGE_TTS.calibrateClockSkew(false);
    let cursor = 0;
    let done = 0;
    const concurrency = Math.min(3, jobs.length);
    const worker = async () => {
      while (cursor < jobs.length) {
        const k = cursor++;
        const job = jobs[k];
        try {
          const useEnglishChild =
            lesson.subject === "english" &&
            (job.speakLang === "en" || isEnglishPrimaryBeatText(job.text));
          const beatVoice = useEnglishChild
            ? "en-US-AnaNeural"
            : job.speaker === "kohai"
              ? "zh-CN-YunxiNeural"
              : job.speaker === "senpai"
                ? "zh-CN-XiaoxiaoNeural"
                : choice.voice;
          const beatRate = useEnglishChild ? "-6%" : defaultRate;
          const beatPitch = useEnglishChild ? "+0Hz" : defaultPitch;
          const edgeRes = await EDGE_TTS.synthesizeEdgeTts(job.text, {
            voice: beatVoice,
            rate: beatRate,
            pitch: beatPitch,
          });
          const file = path.join("audio", `mv-${String(taskId).slice(0, 8)}-${batchId}-s${job.si}-b${job.bi}.mp3`);
          await fs.writeFile(path.join(STORAGE_DIR, file), edgeRes.buf);
          out[`${job.si}-${job.bi}`] = {
            audio: publicAsset(file),
            durationMs: edgeRes.durationMs,
            wordTimings: edgeRes.wordTimings,
          };
        } catch (e) {
          failed++;
          log("motion.tts.beat_failed", { provider: "edge", voice: choice.voice, si: job.si, bi: job.bi, message: e.message });
        }
        done++;
        try { onProgress && onProgress({ done, total: jobs.length, provider: "edge" }); } catch (e) {}
      }
    };
    await Promise.all(Array.from({ length: concurrency }, worker));
  } else if (choice.provider === "deepseek" && process.env.DEEPSEEK_API_KEY) {
    let cursor = 0;
    let done = 0;
    const concurrency = Math.min(3, jobs.length);
    const worker = async () => {
      while (cursor < jobs.length) {
        const k = cursor++;
        const job = jobs[k];
        try {
          let wavResult = null;
          for (let attempt = 1; attempt <= 4; attempt++) {
            try {
              const beatDsVoice = job.speaker === "kohai" ? "tide" : job.speaker === "senpai" ? "stella" : choice.voice;
              wavResult = await deepseekTtsWav(job.text, beatDsVoice);
              break;
            } catch (err) {
              if (attempt < 4 && /429|502|503|rate|timeout/i.test(String(err.message))) {
                await new Promise((r) => setTimeout(r, 600 * attempt));
                continue;
              }
              throw err;
            }
          }
          const file = path.join("audio", `mv-${String(taskId).slice(0, 8)}-${batchId}-s${job.si}-b${job.bi}.wav`);
          await fs.writeFile(path.join(STORAGE_DIR, file), wavResult.buf);
          out[`${job.si}-${job.bi}`] = {
            audio: publicAsset(file),
            durationMs: wavResult.durationMs,
          };
        } catch (e) {
          failed++;
          log("motion.tts.beat_failed", { provider: "deepseek", voice: choice.voice, si: job.si, bi: job.bi, message: e.message });
        }
        done++;
        try { onProgress && onProgress({ done, total: jobs.length, provider: "deepseek" }); } catch (e) {}
      }
    };
    await Promise.all(Array.from({ length: concurrency }, worker));
  }

  (lesson.scenes || []).forEach((sc, si) => {
    (sc.beats || []).forEach((b, bi) => {
      const item = out[`${si}-${bi}`];
      if (item && item.audio) {
        b.audio = item.audio;
        b.durationMs = item.durationMs;
        b.durationFrames = MOTION_SCHEMA.durationMsToFrames(item.durationMs, lesson.fps || 30, 12);
        if (Array.isArray(item.wordTimings) && item.wordTimings.length) b.wordTimings = item.wordTimings;
      }
    });
  });

  const pages = buildMotionPagesMirror(lesson);
  await store.update("coursewareTasks", taskId, { lesson, pages, voice: choice.voice, error: null });
  log("motion.tts.complete", { taskId, provider: choice.provider, voice: choice.voice, total: jobs.length, failed });
  return { provider: choice.provider, total: jobs.length, failed };
}

// ── AI 生成选择题（DeepSeek-V4.1-Flash，失败由调用方回退本地规则） ──
async function generateQuizViaLLM(query, variantsOf) {
  const cfg = getDeepSeekConfig();
  if (!cfg.apiKey) {
    log("quiz.llm.config_error", { query, message: "未配置 DEEPSEEK_API_KEY" });
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "未配置 DEEPSEEK_API_KEY");
  }
  const isVariant = Boolean(variantsOf && (variantsOf.question || variantsOf.topic));
  const count = isVariant ? 2 : 3;
  const system = isVariant
    ? "你是计算机科学教育出题专家，擅长基于已有题目生成同知识点的变式题。输出必须是合法JSON。"
    : "你是计算机科学教育出题专家，擅长根据知识点生成高质量的单项选择题。输出必须是合法JSON。";
  const prompt = isVariant
    ? `请基于下面这道原题，生成 ${count} 道同知识点的变式题（更换具体数值、场景或设问角度，难度与原题相当或略深，${count} 道题不要重复考查同一细节）。
原题知识点：${variantsOf.topic || query}
原题题干：${variantsOf.question}
原题选项：${Array.isArray(variantsOf.options) && variantsOf.options.length ? variantsOf.options.join(" | ") : "无"}
原题答案：${typeof variantsOf.answer === "number" && Array.isArray(variantsOf.options) && variantsOf.options[variantsOf.answer] ? variantsOf.options[variantsOf.answer] : variantsOf.answer}
原题解析：${variantsOf.explanation || "无"}
严格按如下 JSON 格式输出（不要任何 JSON 之外的内容）：
{"questions":[{"q":"题干","options":["选项A","选项B","选项C","选项D"],"answer":0,"explanation":"解析：先说明正确答案为何正确，再指出其他选项的典型错误原因"}]}
要求：
1. 每题恰好 4 个选项，answer 是正确选项在 options 中的索引（0-3 的数字）
2. 变式题不能与原题或彼此重复，必须更换数值/场景/设问角度
3. 正确选项的位置要随机，不要固定在某一位
4. explanation 60-120 字，先讲正确原因，再讲错误选项错在哪里`
    : `请根据知识点"${query}"生成 ${count} 道单项选择题，难度适中，覆盖核心概念、易错点与应用，${count} 道题不要重复考查同一细节。
严格按如下 JSON 格式输出（不要任何 JSON 之外的内容）：
{"questions":[{"q":"题干","options":["选项A","选项B","选项C","选项D"],"answer":0,"explanation":"解析：先说明正确答案为何正确，再指出其他选项的典型错误原因"}]}
要求：
1. 每题恰好 4 个选项，answer 是正确选项在 options 中的索引（0-3 的数字）
2. 正确选项的位置要随机，不要固定在某一位
3. explanation 60-120 字，先讲正确原因，再讲错误选项错在哪里
4. 题干表述严谨、无歧义，适合教学测评`;
  const startedAt = Date.now();
  log("quiz.llm.request", { query, model: cfg.model, max_tokens: 2048 });
  const json = await llmJson({
    provider: "deepseek",
    system,
    user: prompt,
    maxTokens: 2048,
    temperature: 0.5,
    timeoutMs: 90_000,
    label: "随堂测验",
    jsonMode: true,
    disableThinking: true,
  });
  if (!Array.isArray(json?.questions) || !json.questions.length) {
    throw new Error("题目内容为空");
  }
  const questions = json.questions.slice(0, count).map((item) => {
    const opts = Array.isArray(item.options) && item.options.length >= 2 ? item.options.slice(0, 4) : ["A", "B", "C", "D"];
    let ans = Number(item.answer);
    if (!Number.isInteger(ans) || ans < 0 || ans >= opts.length) ans = 0;
    return {
      q: String(item.q || ""),
      opts,
      ans,
      exp: String(item.explanation || "暂无解析"),
    };
  });
  log("quiz.llm.success", { query, ms: Date.now() - startedAt, questions: questions.length });
  return questions;
}

// ── 变式题本地回退：LLM 失败时基于原题做数值扰动与选项重排 ──
function generateVariantsFallback(original) {
  const opts =
    Array.isArray(original.options) && original.options.length
      ? original.options
      : ["A", "B", "C", "D"];
  const ansText =
    typeof original.answer === "number" && opts[original.answer]
      ? opts[original.answer]
      : "";
  const questions = [];
  for (let k = 0; k < 2; k++) {
    let q = String(original.question || "变式题");
    // 数值扰动：题干中的每个数字 +（k+1）
    q = q.replace(/\d+/g, (m) => String(parseInt(m, 10) + k + 1));
    // 选项重排（内容不变，答案位置随机）
    const idxs = opts.map((_, i) => i);
    for (let i = idxs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
    }
    const shuffled = idxs.map((i) => opts[i]);
    let ans = 0;
    if (ansText && shuffled.includes(ansText)) ans = shuffled.indexOf(ansText);
    questions.push({
      q: `（变式 ${k + 1}）${q}`,
      opts: shuffled,
      ans,
      exp: `${original.explanation || "暂无解析"}（变式题，更换数值与选项顺序，考查同一知识点）`,
    });
  }
  return questions;
}

// ── AI 解题对话（DeepSeek-V4.1-Flash 流式；失败由路由层回退本地分步讲解） ──
async function chatSolveLLM(query, history) {
  const cfg = getDeepSeekConfig();
  if (!cfg.apiKey)
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "未配置 DEEPSEEK_API_KEY");
  const system =
    '你是"栈知映"的少儿 K12 AI 助教老师，面向幼儿园（3-6岁）和小学生（6-12岁），精通小学语文、数学与英语启蒙教学。\n' +
    "输出规范：\n" +
    "1. 语言通俗生动、像温柔有趣的小学老师，多用生活实物或小动物举例子；\n" +
    "2. 自动判断问题属于语文、数学还是英语，并采用对应学科的最佳讲法（语文讲字音诗意、数学分步算式与画图思路、英语带音标/拼读与例句）；\n" +
    "3. 适度使用 ### 小标题、分步编号和简短口诀，数学算式可用 $...$ 清晰展示；\n" +
    "4. 语气温暖鼓励，最后可以出一句小小思考题引导孩子互动。";
  const safeHistory = (Array.isArray(history) ? history : [])
    .slice(-8)
    .map((h) => {
      const role = String(h.role) === "assistant" ? "assistant" : "user";
      let content;
      try { content = cleanText(String(h.content ?? ""), "history"); }
      catch { content = String(h.content ?? "").slice(0, 4000); }
      return { role, content };
    })
    .filter((h) => h.content);
  const kbContext = await retrieveKnowledge(query, 3);
  const sysFinal = kbContext
    ? system + "\n\n以下是题库/讲义中与本问题最相关的「参考知识片段」，请优先依据它们作答（若片段与题目冲突以题目为准）：\n" + kbContext
    : system;
  const messages = [{ role: "system", content: sysFinal }, ...safeHistory, { role: "user", content: query }];
  log("chat.llm.request", { query, turns: safeHistory.length, model: cfg.model, max_tokens: 2048 });
  const res = await fetch(cfg.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ model: cfg.model, messages, stream: true, max_tokens: 2048, thinking: { type: "disabled" } }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    log("chat.llm.http_error", { status: res.status, message: err.error?.message || "未知错误" });
    throw new ApiError(502, "PROVIDER_ERROR", `DeepSeek 返回 ${res.status}: ${err.error?.message || "未知错误"}`);
  }
  return res;
}

// 本地分步讲解（在线 AI 不可用时的备选回复）
function buildFallbackChatReply(query, history) {
  const topic = getTopic(query);
  const plan = buildLessonPlan(query, topic);
  const lines = [`### ${topic.title} 分步讲解`, ""];
  if (Array.isArray(history) && history.length) {
    lines.push("> 在线 AI 暂时不可用，已切换到本地讲解。", "");
  }
  plan.solutionSteps.forEach((step, index) => lines.push(`${index + 1}. ${step}`));
  lines.push("", `**学习目标**：${plan.learningGoal}`);
  lines.push("", '> 提示：追问"为什么"或"再讲细一点"，可继续深入讲解。');
  return lines.join("\n");
}

function buildFallbackIllustratedQA(query, cls) {
  const sub = cls?.subject || "chinese";
  const isKg = cls?.grade === "kindergarten";
  const cleanQ = String(query || "").trim();
  if (sub === "math") {
    return {
      title: `🔢 数学小课堂：${cleanQ.slice(0, 26)}`,
      greeting: isKg ? "嗨，小宝贝！我们一起用积木和水果来数一数！" : "嗨，小数学家！我们用画图和分步算式来破案吧！",
      directAnswer: "这道题属于小学数学思维问题：先把题目里的数字和单位圈出来，再一步步列式计算就能轻松搞定！",
      steps: [
        { heading: "1. 找一找已知条件", body: `先读清楚「${cleanQ.slice(0, 36)}」里一共有哪些数字、谁和谁在比较或分配。`, highlight: "关键：圈数字 + 看单位", visualQuery: "苹果 数字 积木" },
        { heading: "2. 画图拆解过程", body: "把抽象的数量想成可爱的小苹果或小恐龙排排队，加减乘除一眼就能看明白。", highlight: "方法：实物画图 / 列表", visualQuery: "恐龙 西瓜 计数" },
        { heading: "3. 列式计算并检验", body: "列出算式算出结果后，把答案放回原题里再验算一遍，确认数字完全对得上！", highlight: "好习惯：算完验一验", visualQuery: "奖杯 对勾 星星" },
      ],
      memoryTip: "读题先圈数，画图好理解，算完验一验，满分跑不掉！",
      miniQuiz: {
        question: "做数学应用题时，第一步最好先做什么？",
        options: ["先圈出关键数字并理解题意", "随便猜一个数字", "不看单位直接瞎算"],
        answerIndex: 0,
        explain: "先圈出数字和关键词，看清求什么，才能列出正确的算式哦！",
      },
      aiImagePrompt: `卡通可爱数学绘本插画，小动物和水果帮小朋友数数做题：${cleanQ.slice(0, 40)}`,
    };
  }
  if (sub === "english") {
    return {
      title: `🔤 英语快乐屋：${cleanQ.slice(0, 26)}`,
      greeting: isKg ? "Hello! 跟着黏土熊 Bubu 一起开心学英语吧！" : "Hi there! 今天我们用自然拼读和情景例句记住它！",
      directAnswer: "学英语最重要的是把字母发音、画面联想和简单例句连在一起，张嘴多读两遍就会啦！",
      steps: [
        { heading: "1. 拆音节记发音", body: `针对「${cleanQ.slice(0, 36)}」，先把长单词拆成好读的小音节，跟着节拍慢速拼一拼。`, highlight: "Phonics：听音拼读", visualQuery: "字母 音符 说话" },
        { heading: "2. 画面联想记词义", body: "在脑海里想象出对应的实物画面或小动物表情，不用死记硬背汉字解释。", highlight: "联想：画面 + 英文", visualQuery: "苹果 猫 彩虹" },
        { heading: "3. 造个简单小句子", body: "把学到的词放进 I like ... 或 This is a ... 的句子里大声说出来！", highlight: "开口说：Daily English", visualQuery: "微笑 麦克风 星星" },
      ],
      memoryTip: "拆音读得准，画面记得牢，句子天天说，英语真简单！",
      miniQuiz: {
        question: "记英语单词时，哪种方法记得最牢固？",
        options: ["结合发音、实物图片和简单例句一起记", "闭着眼睛只背字母顺序", "从来不读出声"],
        answerIndex: 0,
        explain: "声音+画面+例句三管齐下，大脑一下就能记住啦！",
      },
      aiImagePrompt: `超可爱3D黏土卡哇伊少儿英语绘本插画，关于${cleanQ.slice(0, 40)}`,
    };
  }
  return {
    title: `📖 语文小故事：${cleanQ.slice(0, 26)}`,
    greeting: isKg ? "嗨，小朋友！快坐好，小书童墨墨给你讲故事啦！" : "嗨，小书虫！让我们走进画面里，一起读懂文字背后的道理吧！",
    directAnswer: `关于「${cleanQ.slice(0, 36)}」，先看清楚故事发生在什么画面里，再记住重点字词和它想告诉我们的道理。`,
    steps: [
      { heading: "1. 想象画面读内容", body: "闭上眼睛想一想：这段话或这首诗里有哪些人物、景物和动作？", highlight: "阅读法：边读边画画面", visualQuery: "古书 月亮 大树" },
      { heading: "2. 抓住重点字词", body: "把最关键的生字、动词或成语圈出来，读准字音，感受它传神的地方。", highlight: "识字：认字音记字义", visualQuery: "毛笔 书本 梨子" },
      { heading: "3. 说出中心小道理", body: "合上书本，试着用自己的话给爸爸妈妈复述一遍，并说出你学到了什么。", highlight: "表达：会讲就会背", visualQuery: "红花 灯笼 奖杯" },
    ],
    memoryTip: "先想画面再识字，读通句子记道理，讲给家人听更牢！",
    miniQuiz: {
      question: "读语文故事或古诗时，怎样能理解得又快又深？",
      options: ["边读边想象画面，用自己的话复述", "不理解意思只管飞快念完", "遇到生字直接跳过不查"],
      answerIndex: 0,
      explain: "脑海里有画面，心里懂道理，古诗和故事一下子就记住啦！",
    },
    aiImagePrompt: `东方温润少儿国风绘本插画，描绘：${cleanQ.slice(0, 40)}`,
  };
}

function sanitizeIllustratedQA(raw, fallback) {
  const src = raw && typeof raw === "object" ? raw : {};
  const stepsIn = Array.isArray(src.steps) && src.steps.length ? src.steps : fallback.steps;
  const steps = stepsIn.slice(0, 4).map((st, idx) => {
    const fb = fallback.steps[idx % fallback.steps.length];
    return {
      heading: String(st?.heading || fb.heading).trim().slice(0, 48),
      body: String(st?.body || fb.body).trim().slice(0, 260),
      highlight: String(st?.highlight || fb.highlight || "").trim().slice(0, 48),
      visualQuery: String(st?.visualQuery || st?.heading || fb.visualQuery || "").trim().slice(0, 48),
    };
  });
  const mq = src.miniQuiz && typeof src.miniQuiz === "object" ? src.miniQuiz : fallback.miniQuiz;
  const opts = Array.isArray(mq.options) && mq.options.length >= 2
    ? mq.options.slice(0, 3).map((x) => String(x).trim().slice(0, 80)).filter(Boolean)
    : fallback.miniQuiz.options;
  const ansIdx = Number.isInteger(mq.answerIndex) && mq.answerIndex >= 0 && mq.answerIndex < opts.length ? mq.answerIndex : 0;
  return {
    title: String(src.title || fallback.title).trim().slice(0, 64),
    greeting: String(src.greeting || fallback.greeting).trim().slice(0, 120),
    directAnswer: String(src.directAnswer || fallback.directAnswer).trim().slice(0, 320),
    steps,
    memoryTip: String(src.memoryTip || fallback.memoryTip).trim().slice(0, 140),
    miniQuiz: {
      question: String(mq.question || fallback.miniQuiz.question).trim().slice(0, 140),
      options: opts.length >= 2 ? opts : fallback.miniQuiz.options,
      answerIndex: ansIdx,
      explain: String(mq.explain || fallback.miniQuiz.explain).trim().slice(0, 180),
    },
    aiImagePrompt: String(src.aiImagePrompt || fallback.aiImagePrompt || "").trim().slice(0, 180),
  };
}

async function createPoster(text, topic, lessonPlan) {
  const escape = (value) =>
    value.replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&apos;",
        })[char],
    );
  const file = path.join("poster", safeFileName("lesson", ".svg"));
  const title = escape(topic.title);
  const summary = escape(text.slice(0, 48));
  const step = escape(lessonPlan.solutionSteps[0]);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><defs><linearGradient id="g"><stop stop-color="#152a52"/><stop offset="1" stop-color="#4a8eff"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="1050" cy="120" r="210" fill="#ffffff" opacity=".08"/><text x="90" y="120" fill="#9bc5ff" font-size="28" font-family="Arial">栈知映 · 题目精讲 · ${escape(topic.subject)}</text><text x="90" y="220" fill="white" font-size="56" font-weight="bold" font-family="Arial">${title}</text><text x="90" y="300" fill="#d7e7ff" font-size="28" font-family="Arial">题目：${summary}</text><rect x="90" y="365" width="1040" height="120" rx="18" fill="#ffffff" opacity=".12"/><text x="125" y="420" fill="white" font-size="25" font-family="Arial">解题步骤 1：${step}</text><text x="90" y="610" fill="white" font-size="27" font-family="Arial">题干呈现 · 关键步骤标注 · 图表分析 · 同步语音讲解</text></svg>`;
  await fs.writeFile(path.join(STORAGE_DIR, file), svg, "utf8");
  return {
    url: publicAsset(file),
    mimeType: "image/svg+xml",
    provider: "local-development",
  };
}
async function makeAudio(text, voice) {
  if (process.env.TTS_PROVIDER_URL)
    return {
      url: await callProvider(
        process.env.TTS_PROVIDER_URL,
        process.env.TTS_API_KEY,
        { text, voice },
      ),
      mimeType: "audio/mpeg",
      provider: "third-party",
    };
  return writeSilentWav(text, voice.speed);
}
async function makeVideo(text, topic, lessonPlan, audio) {
  if (process.env.VIDEO_PROVIDER_URL) {
    const videoBrief = {
      taskType: "educational-problem-explanation",
      aspectRatio: "16:9",
      language: "zh-CN",
      requirements: [
        "完整展示题目内容",
        "逐步讲解解题思路与依据",
        "为题干、关键步骤和图表使用同步视觉标注",
        "音频旁白与每个分镜严格同步",
        "结尾给出结论与方法总结",
      ],
      question: text,
      lessonPlan,
      voiceover: {
        audioUrl: audio.url,
        voiceType: audio.voiceType,
        syncInstruction:
          "将每个 scene.narration 与对应 scene.visual 同步；旁白开始时展示该分镜，旁白结束后再进入下一分镜。",
      },
    };
    return {
      url: await callProvider(
        process.env.VIDEO_PROVIDER_URL,
        process.env.VIDEO_API_KEY,
        videoBrief,
      ),
      mimeType: "video/mp4",
      provider: "third-party",
    };
  }
  return createPoster(text, topic, lessonPlan);
}

async function runTask(taskId) {
  const task = store.find("tasks", taskId);
  if (!task) return;
  try {
    await store.update("tasks", taskId, { status: "processing", progress: 15 });
    const { text, voice, quiz } = task.request;
    const generated = generateQuestions(text, quiz);
    const lessonPlan = buildLessonPlan(text, generated.topic);
    for (const question of generated.questions)
      await store.add("questions", { ...question, taskId, createdAt: now() });
    await store.update("tasks", taskId, { progress: 45 });
    // 先取得完整旁白，再把音频地址和逐镜旁白一起交给视频提供方，确保音画可同步。
    const audio = await makeAudio(lessonPlan.narration, voice);
    audio.voiceType = voice.type;
    const video = await makeVideo(text, generated.topic, lessonPlan, audio);
    const scenes = lessonPlan.scenes.map((scene) => ({
      ...scene,
      durationSeconds: 14,
    }));
    const result = {
      topic: generated.topic,
      lessonPlan,
      audio,
      video,
      poster: video.mimeType === "image/svg+xml" ? video : undefined,
      scenes,
      questions: generated.questions,
    };
    await store.update("tasks", taskId, {
      status: "completed",
      progress: 100,
      result,
    });
    stats.generated += 1;
    log("task.completed", { taskId });
  } catch (error) {
    stats.errors += 1;
    await store.update("tasks", taskId, {
      status: "failed",
      progress: 100,
      error: {
        code: error.code || "GENERATION_FAILED",
        message: error.message,
      },
    });
    log("task.failed", { taskId, code: error.code || "GENERATION_FAILED" });
  }
}
function publicTask(task) {
  return {
    id: task.id,
    status: task.status,
    progress: task.progress,
    statusUrl: `${API_PREFIX}/tasks/${task.id}`,
    resultUrl: `${API_PREFIX}/tasks/${task.id}/result`,
    ...(task.error ? { error: task.error } : {}),
  };
}
async function createGeneration(payload) {
  const text = cleanText(payload.text ?? payload.query);
  const voiceInput = payload.voice || {};
  const voice = {
    type: enumValue(
      voiceInput.type,
      ["female", "male", "child", "neutral"],
      "neutral",
      "voice.type",
    ),
    speed: Number(voiceInput.speed ?? 1),
  };
  if (!Number.isFinite(voice.speed) || voice.speed < 0.5 || voice.speed > 2)
    throw new ApiError(
      400,
      "INVALID_INPUT",
      "voice.speed 必须在 0.5 到 2 之间",
    );
  const quiz = payload.quiz || {};
  const generated = generateQuestions(text, quiz); // validate quiz before queuing
  const search = await store.add("searches", {
    id: requestId(),
    text,
    source: String(payload.source || "api").slice(0, 32),
    encryptedUserRef: encryptSensitive(payload.userRef),
    createdAt: now(),
  });
  const task = await store.add("tasks", {
    id: requestId(),
    searchId: search.id,
    status: "queued",
    progress: 0,
    request: {
      text,
      voice,
      quiz: { ...quiz, types: generated.questions.map((item) => item.type) },
    },
    createdAt: now(),
    updatedAt: now(),
  });
  setImmediate(() => runTask(task.id));
  return { search, task };
}

// ── AI 生成技能树(DeepSeek-V4.1-Flash-1017) ──
function getDeepSeekConfig() {
  return {
    apiKey: process.env.DEEPSEEK_API_KEY || "",
    model: process.env.DEEPSEEK_MODEL || "deepseek-flash",
    endpoint: (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "") + "/chat/completions",
  };
}

function buildTreeSystemPrompt() {
  return [
    '你是一个专业的「学习技能树生成器」。用户给出一个学习方向或目标，你需要生成一棵完整、高质量、由浅入深的学习技能树，输出严格符合规范的 JSON 对象。',
    '',
    '只输出 JSON 对象本身，不要包裹 markdown 代码块，不要输出任何解释文字。',
    '',
    '【顶层结构】必须包含:',
    '{ "tree": {...}, "nodes": [...], "edges": [...], "current_node_id": null, "progress": [...] }',
    '',
    '【tree 字段】id(UUID)、topic(主题简写)、title(展示标题)、description(一句话范围)、difficulty_level(beginner|intermediate|advanced)、total_nodes(节点数)',
    '',
    '【节点字段】每个节点必须包含全部 17 个字段:',
    'id(UUID)、tree_id(与 tree.id 相同)、title(以动词开头)、description、icon(约定值)、category(主干模块名)、difficulty(1-5)、estimated_minutes(分钟数)、depth_level(从1开始)、position_x(填0)、position_y(填0)、order_in_level(同层序号从0)、learning_objectives、key_concepts、recommended_depth、depth_rationale、observable_evidence',
    '',
    '【icon 约定值】只能从这 36 个中选: activity, book, brain, bug, cloud, compass, code, cube, database, edit, gauge, history, layers, lightbulb, link, map, message, network, output, pause, puzzle, radio, refresh, rocket, scissors, server, settings, shield, sort, sync, template, tool, trending, trophy, workflow, wrench',
    '',
    '【recommended_depth 五级】Recognize(认识) / Understand(理解) / Use(应用) / Transfer(迁移) / DeepMastery(精通)',
    '',
    '【三个数组字段】learning_objectives、key_concepts、observable_evidence 这三个字段的值都是「字符串」类型(不是原生数组)，内容是 JSON 数组的字符串表示(等价于对该数组调用 JSON.stringify 的结果)。observable_evidence 不可为 null。',
    '',
    '【质量标准】',
    '1. 节点总数 20~30 个，主干模块(category)5~10 个',
    '2. depth_level 严格由浅入深:depth_level=1 是根节点(零基础入门)，数字越大越深；依赖边只能从浅层指向深层，且不得成环',
    '3. title 以动词开头(如「掌握…」「实现…」「理解…」)，不要用裸名词',
    '4. learning_objectives 每条以「能…」开头，是可观察、可验证的行为描述，禁止「了解」「掌握」「熟悉」「知道」这类不可验证词',
    '5. depth_rationale 必须贴合该节点具体内容(标题/关键概念),写 20~40 字一句,直接说清「学到这个深度就够」的具体边界,禁止「很重要」「需要掌握」「属于XX模块」这类空话',
    '6. observable_evidence 每条描述具体产物(如运行结果、代码、测试、文档、演示)，禁止「看完教程」「理解了」',
    '7. key_concepts 填 2~5 个该节点独有的技术词',
    '',
    '【edges 字段】{ "id":"UUID", "source_node_id":"前置节点id", "target_node_id":"后继节点id", "edge_type":"prerequisite", "label":null }，语义是「先学 source 再学 target」',
    '',
    '【progress 字段】为每个节点生成一条 { "node_id":"节点id", "status":"not_started", "evidence":"" }',
  ].join('\n');
}

function buildTreeUserPrompt(topic, goal) {
  let p = '请为以下学习方向生成一棵完整的技能树:\n\n学习方向/主题:' + topic;
  if (goal) p += '\n学习目标(职业/项目/兴趣):' + goal;
  p += '\n\n要求:节点 20~30 个，严格由浅入深，每个节点 17 个字段完整、质量合格，直接输出 JSON。';
  return p;
}

async function callDeepSeek(messages) {
  const cfg = getDeepSeekConfig();
  if (!cfg.apiKey) throw new ApiError(503, "SERVICE_UNAVAILABLE", "未配置 DEEPSEEK_API_KEY");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 300000);
  try {
    const response = await fetch(cfg.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + cfg.apiKey,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: 0.7,
        stream: false,
        thinking: { type: "disabled" },
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error('DeepSeek API HTTP ' + response.status + ': ' + text.slice(0, 600));
    }
    const data = await response.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!content) throw new Error('DeepSeek API 未返回内容');
    return content;
  } finally {
    clearTimeout(timer);
  }
}

function parseTreeJson(text) {
  const s = String(text).trim();
  try { return JSON.parse(s); } catch (e) { /* 尝试提取 */ }
  const m = s.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('AI 返回内容中未找到 JSON 对象');
  return JSON.parse(m[0]);
}

/**
 * 代理转发到 Django 后端(ai_classroom, 端口 8000)。
 * 前端页面请求 /ai-api/* → 后端 /api/*。
 */
async function proxyAiClassroom(req, res, url, id) {
  if (req.method !== "GET" && req.method !== "POST")
    throw new ApiError(405, "METHOD_NOT_ALLOWED", "代理仅支持 GET 和 POST");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES)
      throw new ApiError(
        413,
        "PAYLOAD_TOO_LARGE",
        `请求体不能超过 ${Math.round(MAX_BODY_BYTES / 1024 / 1024)}MB`,
      );
    chunks.push(chunk);
  }
  const targetPath =
    "/api" + url.pathname.slice(AI_PROXY_PREFIX.length) + url.search;
  const target = AI_CLASSROOM_BASE + targetPath;
  const headers = { "content-type": "application/json" };
  if (req.headers["x-api-key"]) headers["x-api-key"] = req.headers["x-api-key"];
  let upstream;
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers,
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
  } catch (e) {
    throw new ApiError(
      502,
      "AI_BACKEND_UNREACHABLE",
      `无法连接 Django 后端(${AI_CLASSROOM_BASE}): ${e.message}`,
    );
  }
  const raw = Buffer.from(await upstream.arrayBuffer());
  res.writeHead(upstream.status, {
    "content-type": upstream.headers.get("content-type") || "application/json",
    "content-length": raw.length,
  });
  res.end(raw);
}

async function api(req, res, url, id) {
  const route = url.pathname.slice(API_PREFIX.length);
  if (!allowRequest(req))
    throw new ApiError(429, "RATE_LIMITED", "请求过于频繁，请稍后再试");
  if (route === "/health" && req.method === "GET")
    return send(
      res,
      200,
      {
        status: "ok",
        service: "ai-learning-studio",
        engineVersion: "vibe-6.0",
        capabilities: {
          format: 3,
          directorPro: true,
          visualAssetRag: true,
          vibeStyles: MOTION_SCHEMA.VIBE_STYLES,
          webSearch: WEB_SEARCH.hasDeepSeekSearchKey(),
          qwenImage: QWEN_IMAGE.hasQwenImageKey(),
        },
        time: now(),
      },
      id,
    );
  if (route === "/assets/stats" && req.method === "GET") {
    return send(res, 200, { data: VISUAL_ASSET_RAG.getAssetBankStats(STORAGE_DIR), requestId: id }, id);
  }
  if (route === "/assets/search" && req.method === "GET") {
    const q = url.searchParams.get("q") || "";
    const subject = url.searchParams.get("subject") || undefined;
    const style = url.searchParams.get("style") || undefined;
    const items = VISUAL_ASSET_RAG.searchLocalAssets(q, {
      storageDir: STORAGE_DIR,
      subject,
      style,
      limit: 12,
    });
    return send(res, 200, { data: { items }, requestId: id }, id);
  }
  if (route === "/k12/classify" && req.method === "POST") {
    const input = await body(req);
    const text = cleanText(input.query ?? input.text, "query");
    const profileGrade = typeof input.profileGrade === "string" ? input.profileGrade.slice(0, 80) : "";
    const classification = await K12_CLASSIFIER.classifyK12Smart(text, {
      profileGrade,
      useLlm: input.useLlm !== false,
      callDeepSeek: getDeepSeekConfig().apiKey ? callDeepSeek : null,
    });
    return send(res, 200, { data: classification, requestId: id }, id);
  }
  if (route === "/qa/illustrated" && req.method === "POST") {
    const input = await body(req);
    const text = cleanText(input.query ?? input.text, "query");
    const persona = typeof input.persona === "string" ? input.persona.slice(0, 300) : "";
    const rawSub = String(input.subject || "auto").trim().toLowerCase();
    const rawGrade = String(input.grade || "auto").trim().toLowerCase();
    const classification = await K12_CLASSIFIER.classifyK12Smart(text, {
      profileGrade: persona,
      useLlm: !(MOTION_SCHEMA.K12_SUBJECTS.includes(rawSub) && MOTION_SCHEMA.K12_GRADES.includes(rawGrade)),
      callDeepSeek: getDeepSeekConfig().apiKey ? callDeepSeek : null,
    });
    if (MOTION_SCHEMA.K12_SUBJECTS.includes(rawSub)) {
      classification.subject = rawSub;
      const cfg = K12_CLASSIFIER.SUBJECT_CONFIG[rawSub];
      classification.subjectLabel = cfg.label;
      classification.subjectIcon = cfg.icon;
      classification.recommendedVoice = cfg.defaultVoice;
      classification.mascotName = cfg.mascot;
      classification.recommendedStyle = K12_CLASSIFIER.pickRecommendedStyle(rawSub, text);
    }
    if (MOTION_SCHEMA.K12_GRADES.includes(rawGrade)) {
      classification.grade = rawGrade;
      classification.gradeLabel = K12_CLASSIFIER.GRADE_LABELS[rawGrade];
    }
    const fallback = buildFallbackIllustratedQA(text, classification);
    let answer = fallback;
    let source = "fallback_rules";
    if (getDeepSeekConfig().apiKey || process.env.ARK_API_KEY) {
      try {
        const kbSnippet = await retrieveKnowledge(text, 2).catch(() => "");
        const qaSys = [
          `你是「栈知映」的${classification.subjectLabel}少儿启蒙老师，当前学生学段：${classification.gradeLabel}。`,
          "请用图文卡片的形式把孩子的问题讲清楚，语言亲切、画面感强、禁止生涩成人术语。",
          "严格输出单个合法 JSON 对象：",
          '{"title":"标题","greeting":"1句温柔打招呼","directAnswer":"1-2句直击答案核心","steps":[{"heading":"步骤小标题","body":"清晰分步讲解(30-80字)","highlight":"关键公式/生字拼音/英文例句(可选)","visualQuery":"用于检索卡通配图的1-3个中英文名词"}],"memoryTip":"1句朗朗上口记忆口诀","miniQuiz":{"question":"随堂小问题","options":["选项A","选项B","选项C"],"answerIndex":0,"explain":"解析"},"aiImagePrompt":"无文字儿童绘本插画描述"}',
          "要求：steps 给 3 步；每个 visualQuery 必须是具体的事物名词（如 苹果 / 兔子 / 月亮 / 书本 / dinosaur / pear）以便匹配矢量配图。",
        ].join("\n");
        const qaUser = [
          persona ? `孩子背景：${persona}` : "",
          kbSnippet ? `参考启蒙知识库：\n${kbSnippet}` : "",
          `问题：${text}`,
        ].filter(Boolean).join("\n\n");
        const { json } = await llmJsonWithFallback({
          system: qaSys,
          user: qaUser,
          maxTokens: 1200,
          temperature: 0.45,
          timeoutMs: 45_000,
          label: "图文解答",
          jsonMode: true,
        });
        answer = sanitizeIllustratedQA(json, fallback);
        source = "llm";
      } catch (qaErr) {
        log("qa.illustrated.fallback", { requestId: id, message: qaErr.message });
      }
    }
    const usedUrls = new Set();
    const visuals = [];
    const pickVisual = (qStr) => {
      const hits = VISUAL_ASSET_RAG.searchLocalAssets(qStr || text, {
        storageDir: STORAGE_DIR,
        subject: classification.subject,
        limit: 8,
        onlyWithImage: true,
      });
      const chosen = hits.find((h) => h.url && !usedUrls.has(h.url)) || hits.find((h) => h.url) || null;
      if (chosen && chosen.url) {
        usedUrls.add(chosen.url);
        visuals.push({ id: chosen.id, title: chosen.title, url: chosen.url, source: chosen.source });
      }
      return chosen ? { title: chosen.title, url: chosen.url, source: chosen.source } : null;
    };
    answer.steps = answer.steps.map((st) => ({
      ...st,
      image: pickVisual(`${st.visualQuery || ""} ${st.heading || ""} ${text}`),
    }));
    if (visuals.length < 2) {
      const extra = VISUAL_ASSET_RAG.searchLocalAssets(text, {
        storageDir: STORAGE_DIR,
        subject: classification.subject,
        limit: 6,
        onlyWithImage: true,
      });
      for (const h of extra) {
        if (h.url && !usedUrls.has(h.url) && visuals.length < 4) {
          usedUrls.add(h.url);
          visuals.push({ id: h.id, title: h.title, url: h.url, source: h.source });
        }
      }
    }
    let heroImageUrl = null;
    if (input.withAiImage === true && QWEN_IMAGE.hasQwenImageKey()) {
      try {
        const qRes = await QWEN_IMAGE.generateQwenImage(answer.aiImagePrompt || text, {
          vibeStyle: classification.recommendedStyle,
        });
        const qaDir = path.join(STORAGE_DIR, "images");
        await fs.mkdir(qaDir, { recursive: true });
        const rel = path.join("images", `qa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.${qRes.ext}`);
        await fs.writeFile(path.join(STORAGE_DIR, rel), qRes.buf);
        heroImageUrl = publicAsset(rel);
        await VISUAL_ASSET_RAG.registerGeneratedAsset({
          storageDir: STORAGE_DIR,
          query: text,
          fileRelPath: rel,
          subject: classification.subject,
          style: classification.recommendedStyle,
          source: "qwen-image",
        }).catch(() => {});
      } catch (imgErr) {
        log("qa.image.failed", { requestId: id, message: imgErr.message });
      }
    }
    return send(
      res,
      200,
      {
        data: {
          query: text,
          classification,
          answer,
          visuals,
          heroImageUrl,
          canGenerateAiImage: QWEN_IMAGE.hasQwenImageKey(),
          source,
        },
        requestId: id,
      },
      id,
    );
  }
  auth(req);
  if (route === "/metrics" && req.method === "GET")
    return send(
      res,
      200,
      {
        ...stats,
        uptimeSeconds: Math.floor(process.uptime()),
        tasks: {
          queued: store.data.tasks.filter((t) => t.status === "queued").length,
          processing: store.data.tasks.filter((t) => t.status === "processing")
            .length,
          failed: store.data.tasks.filter((t) => t.status === "failed").length,
        },
      },
      id,
    );
  if (route === "/search" && req.method === "POST") {
    const input = await body(req);
    const text = cleanText(input.query ?? input.text, "query");
    const search = await store.add("searches", {
      id: requestId(),
      text,
      source: String(input.source || "search-page").slice(0, 32),
      encryptedUserRef: encryptSensitive(input.userRef),
      createdAt: now(),
    });
    return send(
      res,
      201,
      {
        data: {
          id: search.id,
          query: text,
          normalized: true,
          createdAt: search.createdAt,
        },
        requestId: id,
      },
      id,
    );
  }
  // ── 纯代码动画课程生成（统一 format: 3，兼容 /motion/generate、/courseware/generate、/video/generate）──
  if (
    (route === "/motion/generate" || route === "/courseware/generate" || route === "/video/generate") &&
    req.method === "POST"
  ) {
    const input = await body(req);
    const text = cleanText(input.query ?? input.text, "query");
    const persona =
      typeof input.persona === "string" && input.persona.trim()
        ? cleanText(input.persona, "persona").slice(0, 500)
        : "";
    const style =
      typeof input.style === "string" && input.style.trim()
        ? input.style.trim().slice(0, 32)
        : "深色科技";
    const rawStyleMode = String(input.styleMode || input.style_mode || "story").trim().toLowerCase();
    const styleMode = ["story", "director", "cinematic", "anime", "tech"].includes(rawStyleMode) ? rawStyleMode : "story";
    const rawSubject = String(input.subject || "").trim().toLowerCase();
    const rawGrade = String(input.grade || "").trim().toLowerCase();
    let subject = MOTION_SCHEMA.K12_SUBJECTS.includes(rawSubject) ? rawSubject : "";
    let grade = MOTION_SCHEMA.K12_GRADES.includes(rawGrade) ? rawGrade : "";
    let classification = null;
    if (!subject || !grade) {
      classification = await K12_CLASSIFIER.classifyK12Smart(text, {
        profileGrade: persona,
        callDeepSeek: getDeepSeekConfig().apiKey ? callDeepSeek : null,
      });
      if (!subject) subject = classification.subject;
      if (!grade) grade = classification.grade;
    } else {
      classification = K12_CLASSIFIER.classifyK12ByRules(text, persona);
      classification.subject = subject;
      classification.grade = grade;
    }
    const rawVibeStyle = String(input.vibeStyle || input.vibe_style || "auto").trim();
    const vibeStyle = MOTION_SCHEMA.VIBE_STYLES.includes(rawVibeStyle) ? rawVibeStyle : "auto";
    const storybookMode = Boolean(input.storybookMode || input.storybook_mode);
    const enableImages = storybookMode || (input.enableImages !== false && input.enable_images !== false);
    const enableWebSearch = input.enableWebSearch !== false && input.enable_web_search !== false;
    const explicitVoice = typeof input.voice === "string" && input.voice.trim() ? input.voice.trim() : "";
    const defaultSubjectVoice = subject === "math" ? "zh-CN-YunxiNeural" : "zh-CN-XiaoxiaoNeural";
    let voice = explicitVoice
      ? normalizeDeepSeekVoice(explicitVoice)
      : defaultSubjectVoice;
    // 语文科目铁律：必须带人声旁白解说（即使误传 none 也自动回退为微软免费人声）
    if (subject === "chinese" && voice === "none") {
      voice = "zh-CN-XiaoxiaoNeural";
    }

    if (input.source === "watch-page" && input.force !== true) {
      const reusable = store.data.coursewareTasks
        .filter((task) => task.query === text && task.status !== "failed")
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      const existing = reusable.find((task) => task.status === "slides_ready") || reusable[0];
      if (existing) {
        return send(
          res,
          200,
          {
            data: {
              task_id: existing.id,
              format: existing.format || 3,
              status: existing.status,
              reused: true,
            },
            requestId: id,
          },
          id,
        );
      }
    }

    const taskId = requestId();
    await store.add("coursewareTasks", {
      id: taskId,
      format: 3,
      query: text,
      style,
      styleMode,
      subject,
      grade,
      classification,
      vibeStyle,
      webSourcesCount: 0,
      voice,
      pages: [],
      lesson: null,
      model: "",
      status: "queued",
      progress: 0,
      pagesTotal: 0,
      pagesDone: 0,
      imagesTotal: 0,
      imagesDone: 0,
      ttsTotal: 0,
      ttsDone: 0,
      createdAt: now(),
      updatedAt: now(),
    });
    await store.add("searches", {
      id: requestId(),
      text,
      source: String(input.source || "search-page").slice(0, 32),
      createdAt: now(),
    });
    setImmediate(async () => {
      try {
        const { lesson, model, tokenUsage } = await generateMotionLessonStaged(text, persona, style, taskId, (p) => {
          store
            .update("coursewareTasks", taskId, {
              status: p.status,
              progress: p.progress,
              ...(p.model ? { model: p.model } : {}),
              ...(p.vibeStyle ? { vibeStyle: p.vibeStyle } : {}),
              ...(p.webSourcesCount != null ? { webSourcesCount: p.webSourcesCount } : {}),
              ...(p.total ? { pagesTotal: p.total, pagesDone: p.done ?? 0 } : {}),
            })
            .catch(() => {});
        }, styleMode, { vibeStyle, subject, grade, enableWebSearch });
        let assetStats = { spriteHits: 0, localHits: 0, webHits: 0 };
        try {
          assetStats = await VISUAL_ASSET_RAG.resolveLessonVisualAssets(lesson, {
            storageDir: STORAGE_DIR,
            enableWebFetch: enableWebSearch,
            log,
          });
        } catch (ragErr) {
          log("visual_rag.error", { taskId, message: ragErr.message });
        }
        const hasPromptJobs = (lesson.scenes || []).some((s) => s?.props?.imagePrompt && !s?.props?.imageUrl);
        const hasImageJobs = enableImages && QWEN_IMAGE.hasQwenImageKey() && (storybookMode || hasPromptJobs);
        if (hasImageJobs) {
          const imgTotal = hasPromptJobs
            ? (lesson.scenes || []).filter((s) => s?.props?.imagePrompt && !s?.props?.imageUrl).slice(0, storybookMode ? 2 : 3).length
            : Math.min(2, (lesson.scenes || []).length);
          await store.update("coursewareTasks", taskId, {
            lesson,
            pages: buildMotionPagesMirror(lesson),
            model,
            assetStats,
            imagesTotal: imgTotal,
            imagesDone: 0,
            progress: 56,
            status: "generating_images",
          });
          await generateMotionSceneImages(taskId, lesson, (im) => {
            store
              .update("coursewareTasks", taskId, {
                imagesTotal: im.total,
                imagesDone: im.done,
                progress: 56 + Math.round((im.done / Math.max(im.total, 1)) * (voice === "none" ? 40 : 22)),
              })
              .catch(() => {});
          }, { storybookMode });
        }
        const pages = buildMotionPagesMirror(lesson);
        const ttsBaseProgress = hasImageJobs ? 78 : 62;
        await store.update("coursewareTasks", taskId, {
          lesson,
          pages,
          model,
          assetStats,
          ...(tokenUsage ? { tokenUsage } : {}),
          progress: voice === "none" ? 96 : ttsBaseProgress,
          status: voice === "none" ? "generating_images" : "generating_tts",
        });
        await createMotionCoursewareTTS(taskId, lesson, voice, (t) => {
          store
            .update("coursewareTasks", taskId, {
              ttsTotal: t.total,
              ttsDone: t.done,
              progress: ttsBaseProgress + Math.round((t.done / Math.max(t.total, 1)) * (100 - ttsBaseProgress)),
            })
            .catch(() => {});
        });
        await store.update("coursewareTasks", taskId, { status: "slides_ready", progress: 100 });
      } catch (e) {
        log("courseware.generate.failed", { taskId, format: 3, message: e.message });
        await store.update("coursewareTasks", taskId, {
          status: "failed",
          error: { code: e.code || "GENERATION_FAILED", message: e.message },
        });
      }
    });
    return send(res, 201, { data: { task_id: taskId, format: 3, subject, grade, voice, classification }, requestId: id }, id);
  }
  const videoStatusMatch = route.match(/^\/video\/status$/);
  if (videoStatusMatch && req.method === "GET") {
    const taskId = url.searchParams.get("task_id");
    if (!taskId) throw new ApiError(400, "MISSING_PARAM", "缺少 task_id 参数");
    const cwTask = store.find("coursewareTasks", taskId);
    if (cwTask) {
      return send(
        res,
        200,
        {
          data: {
            format: cwTask.format || 3,
            status: cwTask.status,
            lesson: cwTask.lesson || null,
            model: cwTask.model || "",
            pages: cwTask.pages || [],
            voice: cwTask.voice || "",
            style: cwTask.style || "",
            style_mode: cwTask.styleMode || "",
            subject: cwTask.subject || "",
            grade: cwTask.grade || "",
            ...(cwTask.classification ? { classification: cwTask.classification } : {}),
            vibe_style: cwTask.vibeStyle || "",
            web_sources_count: cwTask.webSourcesCount || 0,
            query: cwTask.query,
            progress: cwTask.progress || 0,
            pages_total: cwTask.pagesTotal || 0,
            pages_done: cwTask.pagesDone || 0,
            images_total: cwTask.imagesTotal || 0,
            images_done: cwTask.imagesDone || 0,
            tts_total: cwTask.ttsTotal || 0,
            tts_done: cwTask.ttsDone || 0,
            ...(cwTask.tokenUsage ? { token_usage: cwTask.tokenUsage } : {}),
            ...(cwTask.error ? { error: cwTask.error } : {}),
          },
          requestId: id,
        },
        id,
      );
    }
    throw new ApiError(404, "TASK_NOT_FOUND", "未找到该任务");
  }
  // ── 换音色重新合成配音（DeepSeek 官方 TTS：stella / tide）──
  if (route === "/courseware/resynth" && req.method === "POST") {
    const input = await body(req);
    const taskId = String(input.task_id || "");
    const cwTask = store.find("coursewareTasks", taskId);
    if (!cwTask) throw new ApiError(404, "TASK_NOT_FOUND", "未找到该课件任务");
    if (cwTask.status === "generating_tts")
      throw new ApiError(409, "BUSY", "该任务正在合成配音，请稍候");
    if (!cwTask.lesson?.scenes?.length)
      throw new ApiError(404, "NO_CONTENT", "该任务暂无动画课件内容");
    const voice = normalizeDeepSeekVoice(input.voice);
    await store.update("coursewareTasks", taskId, {
      voice,
      status: "generating_tts",
      progress: 62,
      ttsDone: 0,
      error: null,
    });
    setImmediate(async () => {
      try {
        await createMotionCoursewareTTS(taskId, cwTask.lesson, voice, (t) => {
          store
            .update("coursewareTasks", taskId, {
              ttsTotal: t.total,
              ttsDone: t.done,
              progress: 62 + Math.round((t.done / Math.max(t.total, 1)) * 38),
            })
            .catch(() => {});
        });
        await store.update("coursewareTasks", taskId, { status: "slides_ready", progress: 100, error: null });
      } catch (e) {
        log("courseware.resynth.failed", { taskId, message: e.message });
        await store.update("coursewareTasks", taskId, {
          status: "slides_ready",
          error: { code: "RESYNTH_FAILED", message: e.message },
        });
      }
    });
    return send(res, 202, { data: { task_id: taskId, voice, status: "generating_tts" }, requestId: id }, id);
  }
  // ── 浏览器端导出真 MP4 落盘接口：保存到当前项目 exports/ 文件夹 ──
  if (route === "/motion/export" && req.method === "POST") {
    const MAX_MP4_BYTES = 160 * 1024 * 1024; // 160MB 上限
    const chunks = [];
    let totalBytes = 0;
    for await (const chunk of req) {
      totalBytes += chunk.length;
      if (totalBytes > MAX_MP4_BYTES) {
        throw new ApiError(413, "PAYLOAD_TOO_LARGE", "MP4 文件超过 160MB 限制");
      }
      chunks.push(chunk);
    }
    const buf = Buffer.concat(chunks, totalBytes);
    if (buf.length < 32 || buf.subarray(4, 8).toString("ascii") !== "ftyp") {
      throw new ApiError(400, "INVALID_INPUT", "上传内容不是有效的 MP4 视频文件");
    }
    const rawName = path.basename(String(url.searchParams.get("filename") || "video.mp4").replace(/\\/g, "/"));
    const stem = rawName
      .replace(/\.mp4$/i, "")
      .replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_")
      .replace(/\.+/g, "_")
      .replace(/^_+|_+$/g, "")
      .trim()
      .slice(0, 48) || "stackknow-video";
    const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
    const safeFilename = `${stem}-${stamp}.mp4`;
    await fs.mkdir(EXPORTS_DIR, { recursive: true });
    const fullPath = path.join(EXPORTS_DIR, safeFilename);
    await fs.writeFile(fullPath, buf);
    log("motion.export.saved", { filename: safeFilename, bytes: buf.length });
    return send(
      res,
      201,
      {
        data: {
          filename: safeFilename,
          relativePath: `exports/${safeFilename}`,
          absolutePath: fullPath,
          sizeBytes: buf.length,
        },
        requestId: id,
      },
      id,
    );
  }
  if (route === "/motion/exports" && req.method === "GET") {
    await fs.mkdir(EXPORTS_DIR, { recursive: true });
    const entries = await fs.readdir(EXPORTS_DIR, { withFileTypes: true });
    const items = [];
    for (const ent of entries) {
      if (!ent.isFile() || !/\.mp4$/i.test(ent.name)) continue;
      const st = await fs.stat(path.join(EXPORTS_DIR, ent.name)).catch(() => null);
      if (st) {
        items.push({
          filename: ent.name,
          relativePath: `exports/${ent.name}`,
          sizeBytes: st.size,
          updatedAt: st.mtime.toISOString(),
        });
      }
    }
    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return send(res, 200, { data: { dir: EXPORTS_DIR, items }, requestId: id }, id);
  }
  // ── 历史已生成动画课程列表（供首页、播放页与 /motion-stage 随时找回）──
  if (route === "/motion/history" && req.method === "GET") {
    const items = [...store.data.coursewareTasks]
      .filter((t) => (t.format || 3) === 3 && t.lesson && Array.isArray(t.lesson.scenes) && t.lesson.scenes.length > 0)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
      .slice(0, 30)
      .map((t) => ({
        task_id: t.id,
        query: t.query,
        category: t.lesson?.category || "AI 动画",
        sceneCount: t.lesson?.scenes?.length || 0,
        voiced: t.lesson.scenes.some((sc) => (sc.beats || []).some((b) => Boolean(b.audio))),
        voice: t.voice || "",
        status: t.status,
        createdAt: t.createdAt,
      }));
    return send(res, 200, { data: { items }, requestId: id }, id);
  }
  if (route === "/motion/history" && req.method === "DELETE") {
    const taskId = String(url.searchParams.get("task_id") || "").trim();
    const clearAll = url.searchParams.get("all") === "1" || !taskId;
    const before = store.data.coursewareTasks.length;
    if (clearAll) {
      store.data.coursewareTasks = store.data.coursewareTasks.filter((t) => (t.format || 3) !== 3);
    } else {
      store.data.coursewareTasks = store.data.coursewareTasks.filter((t) => t.id !== taskId);
    }
    const deleted = before - store.data.coursewareTasks.length;
    await store.persist();
    return send(res, 200, { data: { deleted, remaining: store.data.coursewareTasks.length }, requestId: id }, id);
  }
  // 按知识点查最近一次生成的动画课程任务
  const videoTasksMatch = route.match(/^\/video\/tasks$/);
  if (videoTasksMatch && req.method === "GET") {
    const query = url.searchParams.get("query");
    if (!query || !query.trim())
      throw new ApiError(400, "MISSING_PARAM", "缺少 query 参数");
    const normalized = cleanText(String(query).slice(0, 4000), "query");
    const matches = store.data.coursewareTasks
      .filter((t) => t.query === normalized)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    const task = matches.find((t) => t.status === "slides_ready") || matches[0];
    if (!task)
      throw new ApiError(404, "TASK_NOT_FOUND", "未找到该知识点的已生成动画课程");
    return send(
      res,
      200,
      {
        data: {
          task_id: task.id,
          format: task.format || 3,
          status: task.status,
          pages: task.pages || [],
          lesson: task.lesson || null,
          query: task.query,
          progress: task.progress || 0,
          ...(task.error ? { error: task.error } : {}),
        },
        requestId: id,
      },
      id,
    );
  }
  // ── 导出动画课堂 Markdown 学习笔记 ──
  if (route === "/video/export" && req.method === "GET") {
    const taskId = url.searchParams.get("task_id");
    if (!taskId) throw new ApiError(400, "MISSING_PARAM", "缺少 task_id 参数");
    const cwTask = store.find("coursewareTasks", taskId);
    if (!cwTask) throw new ApiError(404, "TASK_NOT_FOUND", "未找到该任务");
    if (!cwTask.lesson?.scenes?.length)
      throw new ApiError(404, "NO_CONTENT", "该任务暂无讲解内容");
    const query = cwTask.query || "学习笔记";
    const markdown = motionLessonToMarkdown(cwTask.lesson, query);
    return send(
      res,
      200,
      {
        data: {
          filename: `学习笔记-${String(query).slice(0, 30)}.md`,
          query,
          markdown,
        },
        requestId: id,
      },
      id,
    );
  }
  // ── AI 生成相关题目（根据知识点，DeepSeek-V4.1-Flash 生成，失败回退本地规则题库） ──
  if (route === "/video/quiz" && req.method === "POST") {
    const input = await body(req);
    const startedAt = Date.now();
    let text;
    try {
      text = cleanText(input.query ?? input.text, "query");
    } catch (e) {
      log("quiz.request_invalid", {
        requestId: id,
        code: e.code,
        message: e.message,
      });
      throw e;
    }
    log("quiz.request", {
      requestId: id,
      query: text,
      bodyKeys: Object.keys(input),
    });
    // 举一反三：可选参数 variants_of，存在时基于原题生成变式题
    const variantsOf =
      input.variants_of && typeof input.variants_of === "object"
        ? {
            topic: String(input.variants_of.topic || "").slice(0, 60),
            question: String(input.variants_of.question || "").slice(0, 500),
            options: Array.isArray(input.variants_of.options)
              ? input.variants_of.options.map((o) => String(o).slice(0, 200))
              : [],
            answer: input.variants_of.answer,
            explanation: String(input.variants_of.explanation || "").slice(
              0,
              1000,
            ),
          }
        : null;
    let questions,
      source = "llm";
    try {
      questions = await generateQuizViaLLM(text, variantsOf);
    } catch (e) {
      source = "fallback_rules";
      log("quiz.llm.failed", {
        requestId: id,
        query: text,
        variants: Boolean(variantsOf),
        code: e.code || "UNKNOWN",
        message: e.message,
        ms: Date.now() - startedAt,
      });
      try {
        if (variantsOf) {
          questions = generateVariantsFallback(variantsOf);
        } else {
          const generated = generateQuestions(text, {
            types: ["choice"],
            difficulty: "medium",
            count: 3,
          });
          questions = generated.questions.map((item) => {
            const ansIdx = Math.max(
              0,
              item.options.indexOf(item.correctAnswer),
            );
            return {
              q: item.content,
              opts: item.options,
              ans: ansIdx,
              exp: item.explanation,
            };
          });
        }
      } catch (e2) {
        log("quiz.fallback_failed", {
          requestId: id,
          query: text,
          message: e2.message,
          ms: Date.now() - startedAt,
        });
        throw e2;
      }
    }
    log("quiz.done", {
      requestId: id,
      query: text,
      source,
      questions: questions.length,
      answers: questions.map((q) => q.ans),
      ms: Date.now() - startedAt,
    });
    return send(res, 200, { data: { questions, source }, requestId: id }, id);
  }
  // ── AI 解题对话（DeepSeek-V4.1-Flash 流式 SSE；失败回退本地分步讲解） ──
  if (route === "/chat" && req.method === "POST") {
    const input = await body(req);
    const question = cleanText(input.query ?? input.text, "query");
    const history = Array.isArray(input.history) ? input.history : [];
    log("chat.request", {
      requestId: id,
      query: question,
      turns: history.length,
    });
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
      connection: "keep-alive",
      "x-request-id": id,
    });
    const emit = (payload) => {
      try {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      } catch (e) {
        /* 客户端已断开 */
      }
    };
    emit({ type: "start", requestId: id });
    const startedAt = Date.now();
    try {
      const upstream = await chatSolveLLM(question, history);
      let content = "";
      let usage = null;
      try {
        for await (const chunk of upstream.body) {
          const text = Buffer.from(chunk).toString("utf8");
          const lines = text.split("\n");
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const data = trimmed.slice(5).trim();
            if (data === "[DONE]") continue;
            try {
              const json = JSON.parse(data);
              const delta = json.choices?.[0]?.delta?.content;
              usage = json.usage || usage;
              if (typeof delta === "string" && delta) {
                content += delta;
                emit({ type: "delta", delta });
              }
            } catch (e) {
              /* 忽略无法解析的行 */
            }
          }
        }
      } catch (e) {
        log("chat.stream.read_error", { requestId: id, message: e.message });
      }
      if (!content) throw new Error("DeepSeek 未返回任何内容");
      log("chat.llm.success", {
        requestId: id,
        query: question,
        ms: Date.now() - startedAt,
        chars: content.length,
        usage,
      });
      emit({ type: "done", content, source: "llm" });
    } catch (e) {
      log("chat.llm.failed", {
        requestId: id,
        query: question,
        code: e.code || "UNKNOWN",
        message: e.message,
        ms: Date.now() - startedAt,
      });
      emit({
        type: "done",
        content: buildFallbackChatReply(question, history),
        source: "fallback_rules",
      });
    }
    try {
      res.end();
    } catch (e) {
      /* 忽略 */
    }
    return;
  }
  // ── 学情采集：统一答题记录（替代前端直接调用 grade） ──
  if (route === "/attempts" && req.method === "POST") {
    const input = await body(req);
    const clientId = getClientId(req);
    const answer = cleanText(input.answer, "answer");
    const topic = normalizeTopic(input.topic, input.query || input.text);
    const type = enumValue(
      input.type,
      ["choice", "true_false", "fill_blank"],
      "choice",
      "type",
    );
    const questionId =
      typeof input.questionId === "string"
        ? input.questionId.slice(0, 64)
        : null;
    const question = questionId ? store.find("questions", questionId) : null;
    let correct;
    if (question) correct = grade(question, answer);
    else if (typeof input.correct === "boolean") correct = input.correct;
    else
      throw new ApiError(
        422,
        "CANNOT_GRADE",
        "无法判分：缺少有效的 questionId 或 correct 字段",
      );
    const attempt = await store.add("attempts", {
      id: requestId(),
      clientId,
      questionId,
      taskId:
        typeof input.taskId === "string" ? input.taskId.slice(0, 64) : null,
      topic,
      type,
      answer,
      correct,
      createdAt: now(),
    });
    let mistake = null;
    if (!correct) {
      const correctAnswer = question
        ? String(question.correctAnswer || "")
        : String(input.correctAnswer ?? "");
      const questionText = question
        ? String(question.content || "")
        : String(input.question ?? "");
      mistake = await store.add("mistakes", {
        id: requestId(),
        attemptId: attempt.id,
        clientId,
        questionId,
        taskId: attempt.taskId,
        topic,
        type,
        question: questionText,
        userAnswer: answer,
        correctAnswer,
        options: Array.isArray(input.options)
          ? input.options.slice(0, 8).map((o) => String(o).slice(0, 200))
          : question && Array.isArray(question.options)
            ? question.options
            : [],
        cause: null,
        causeText: null,
        suggestion: null,
        reviewed: false,
        reviewedAt: null,
        reviewCorrect: null,
        createdAt: now(),
      });
    }
    log("attempt.recorded", {
      requestId: id,
      clientId,
      topic: topic.title,
      type,
      correct,
      mistake: mistake ? mistake.id : null,
    });
    return send(
      res,
      200,
      {
        data: {
          attemptId: attempt.id,
          correct,
          mistakeId: mistake ? mistake.id : null,
        },
        requestId: id,
      },
      id,
    );
  }
  // ── 学习笔记（参考 OpenMAIC 内置笔记系统：随学随记 + 锚点跳转 + AI 生成 + Markdown 导出）──
  if (route === "/notes" && req.method === "GET") {
    const clientId = getClientId(req);
    const taskId = cleanText(url.searchParams.get("task_id") || "", "task_id").slice(0, 64);
    if (!taskId) throw new ApiError(400, "INVALID_INPUT", "缺少 task_id");
    const notes = store.data.notes
      .filter((n) => n.clientId === clientId && n.taskId === taskId)
      .sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
    return send(res, 200, { data: notes }, id);
  }
  if (route === "/notes" && req.method === "POST") {
    const input = await body(req);
    const clientId = getClientId(req);
    const taskId = cleanText(input.task_id || input.taskId || "", "task_id").slice(0, 64);
    const page = Number.isInteger(input.page) ? Math.max(0, input.page) : null;
    const title = cleanText(input.title || "", "title").slice(0, 200);
    const text = cleanText(input.text || "", "text").slice(0, 4000);
    if (!taskId || !text) throw new ApiError(422, "INVALID_INPUT", "缺少 task_id 或 text");
    const note = await store.add("notes", {
      id: requestId(),
      clientId,
      taskId,
      page,
      title,
      text,
      auto: !!input.auto,
      createdAt: now(),
    });
    return send(res, 201, { data: note }, id);
  }
  if (route === "/notes" && req.method === "PUT") {
    const input = await body(req);
    const clientId = getClientId(req);
    const note = store.data.notes.find((n) => n.id === cleanText(input.id || "", "id"));
    if (!note || note.clientId !== clientId)
      throw new ApiError(404, "NOT_FOUND", "笔记不存在");
    if (typeof input.text === "string") note.text = cleanText(input.text, "text").slice(0, 4000);
    if (typeof input.title === "string") note.title = cleanText(input.title, "title").slice(0, 200);
    if (Number.isInteger(input.page)) note.page = Math.max(0, input.page);
    note.updatedAt = now();
    await store.persist();
    return send(res, 200, { data: note }, id);
  }
  if (route === "/notes" && req.method === "DELETE") {
    const input = await body(req);
    const clientId = getClientId(req);
    const idx = store.data.notes.findIndex((n) => n.id === cleanText(input.id || "", "id"));
    if (idx < 0 || store.data.notes[idx].clientId !== clientId)
      throw new ApiError(404, "NOT_FOUND", "笔记不存在");
    const [removed] = store.data.notes.splice(idx, 1);
    await store.persist();
    return send(res, 200, { data: { deleted: removed.id } }, id);
  }
  // AI 生成结构化笔记：基于课件内容由 LLM 归纳，结果同时入库
  if (route === "/notes/ai" && req.method === "POST") {
    const input = await body(req);
    const clientId = getClientId(req);
    const taskId = cleanText(input.task_id || input.taskId || "", "task_id").slice(0, 64);
    const task = store.find("coursewareTasks", taskId) || store.find("videoTasks", taskId) || store.find("tasks", taskId);
    const pages = task && Array.isArray(task.pages) ? task.pages : [];
    if (!taskId || !pages.length)
      throw new ApiError(422, "INVALID_INPUT", "未找到该课件的页面内容");
    const digest = pages
      .slice(0, 14)
      .map((p, i) => `【第${i + 1}页】${String(p.title || "").slice(0, 60)}：${String(p.text || p.left || "").replace(/\s+/g, " ").slice(0, 220)}`)
      .join("\n");
    const resJson = await llmJson({
      system: "你是资深学习笔记整理助手，输出必须仅为一个 JSON 对象，不要 Markdown 代码块。",
      user: `根据以下课件每页内容，生成一份结构化学习笔记（Markdown 格式），要求：1) 以 # 标题开头；2) 按「核心概念 → 关键步骤/机制 → 易错点 → 速记口诀」组织，只写干货；3) 结尾给出 3 个自测问题。\n\n课件内容：\n${digest}`,
      maxTokens: 1600,
      temperature: 0.4,
    });
    const md = String(
      resJson.markdown || resJson.content || resJson.notes || resJson.note ||
      resJson.result || resJson.text || resJson.outline || resJson.answer || ""
    ).trim();
    // 兜底：LLM 返回了其它结构时直接序列化，避免内容丢失
    const fallbackMd = !md && resJson && typeof resJson === "object"
      ? jsonToMarkdown(resJson).trim()
      : "";
    const noteMd = md || fallbackMd;
    if (!noteMd) throw new ApiError(502, "EMPTY_AI_OUTPUT", "AI 未生成笔记");
    const note = await store.add("notes", {
      id: requestId(),
      clientId,
      taskId,
      page: null,
      title: "AI 结构化笔记",
      text: noteMd.slice(0, 8000),
      auto: true,
      createdAt: now(),
    });
    return send(res, 201, { data: { note, markdown: noteMd } }, id);
  }
  // ── 学情：错题本列表 ──
  if (route === "/mistakes" && req.method === "GET") {
    const clientId = getClientId(req);
    const subject = url.searchParams.get("subject");
    const topicFilter = url.searchParams.get("topic");
    const reviewed = url.searchParams.get("reviewed");
    if (reviewed !== null && !["true", "false", "all"].includes(reviewed))
      throw new ApiError(
        400,
        "INVALID_INPUT",
        "reviewed 必须为 true、false 或 all",
      );
    let list = store.data.mistakes.filter((m) => m.clientId === clientId);
    if (subject) list = list.filter((m) => m.topic?.subject === subject);
    if (topicFilter) list = list.filter((m) => m.topic?.title === topicFilter);
    if (reviewed === "true") list = list.filter((m) => m.reviewed);
    else if (reviewed === "false") list = list.filter((m) => !m.reviewed);
    // 'all' 或未传 → 返回全部
    list = [...list].sort((a, b) =>
      String(b.createdAt || "").localeCompare(String(a.createdAt || "")),
    );
    const items = list.map((m) => {
      // 兼容历史数据：questionId 能查到题库时自动补全选项
      let options = m.options;
      if ((!Array.isArray(options) || !options.length) && m.questionId) {
        const q = store.find("questions", m.questionId);
        if (q && Array.isArray(q.options) && q.options.length)
          options = q.options;
      }
      return {
        ...m,
        options: Array.isArray(options) ? options : [],
        causeLabel: mistakeCauseLabel(m.cause),
        pending: !m.cause,
      };
    });
    return send(
      res,
      200,
      { data: { total: items.length, items }, requestId: id },
      id,
    );
  }
  // ── 学情：错题 AI 归因 ──
  const mistakeAnalyzeMatch = route.match(/^\/mistakes\/([\w-]+)\/analyze$/);
  if (mistakeAnalyzeMatch && req.method === "POST") {
    const mistake = store.find("mistakes", mistakeAnalyzeMatch[1]);
    if (!mistake || mistake.clientId !== getClientId(req))
      throw new ApiError(404, "MISTAKE_NOT_FOUND", "未找到该错题记录");
    const input = await body(req).catch(() => ({}));
    let result;
    if (mistake.cause && !input.force)
      result = {
        cause: mistake.cause,
        causeText: mistake.causeText,
        suggestion: mistake.suggestion,
      };
    else result = await analyzeMistakeWithLLM(mistake);
    await store.update("mistakes", mistake.id, result);
    return send(
      res,
      200,
      {
        data: {
          id: mistake.id,
          ...result,
          causeLabel: mistakeCauseLabel(result.cause),
        },
        requestId: id,
      },
      id,
    );
  }
  // ── 学情：错题复习标记 ──
  const mistakeReviewMatch = route.match(/^\/mistakes\/([\w-]+)\/review$/);
  if (mistakeReviewMatch && req.method === "POST") {
    const mistake = store.find("mistakes", mistakeReviewMatch[1]);
    if (!mistake || mistake.clientId !== getClientId(req))
      throw new ApiError(404, "MISTAKE_NOT_FOUND", "未找到该错题记录");
    const input = await body(req);
    const reviewCorrect =
      typeof input.reviewCorrect === "boolean" ? input.reviewCorrect : null;
    const updated = await store.update("mistakes", mistake.id, {
      reviewed: true,
      reviewedAt: now(),
      reviewCorrect,
    });
    return send(
      res,
      200,
      {
        data: {
          id: updated.id,
          reviewed: true,
          reviewCorrect: updated.reviewCorrect,
        },
        requestId: id,
      },
      id,
    );
  }
  // ── 学情：学情诊断报告 ──
  if (route === "/diagnostics" && req.method === "GET") {
    const clientId = getClientId(req);
    const fromRaw = url.searchParams.get("from");
    const toRaw = url.searchParams.get("to");
    const from = fromRaw ? new Date(fromRaw).getTime() : null;
    const to = toRaw ? new Date(toRaw).getTime() : null;
    const startedAt = Date.now();
    const report = buildDiagnostics(clientId, from, to);
    // AI 归纳薄弱点（有薄弱点且已配置 Key 时调用，失败不阻断）
    try {
      const weak = report.summary.weakTopics;
      if (weak.length && process.env.DEEPSEEK_API_KEY) {
        const system =
          "你是学情分析专家，请基于学生的薄弱知识点列表给出分析与建议。只输出合法 JSON。";
        const prompt = `学生目前掌握薄弱的知识点：${weak.map((t) => `${t.topic}(${t.subject})，正确率${Math.round(t.correctRate * 100)}%，答题${t.attempts}次`).join("；")}。请为每个薄弱点给出原因与针对性学习建议。严格按 JSON 输出：{"weakTopics":[{"topic":"知识点名","reason":"薄弱原因","suggestion":"学习建议"}]}`;
        const json = await llmJson({
          provider: "deepseek",
          system,
          user: prompt,
          maxTokens: 1024,
          temperature: 0.3,
          timeoutMs: 60_000,
          label: "学情诊断",
          jsonMode: true,
          disableThinking: true,
        });
        if (Array.isArray(json?.weakTopics)) {
          report.summary.weakTopics = weak.map((w) => {
            const found = json.weakTopics.find(
              (x) =>
                String(x.topic).includes(w.topic) ||
                w.topic.includes(String(x.topic)),
            );
            return found
              ? {
                  ...w,
                  reason: String(found.reason || "").slice(0, 200),
                  suggestion: String(found.suggestion || "").slice(0, 300),
                }
              : w;
          });
        }
      }
    } catch (e) {
      log("diagnostics.ai.failed", { requestId: id, message: e.message });
    }
    await store.add("diagnostics", {
      id: requestId(),
      clientId,
      ...report,
      createdAt: now(),
    });
    log("diagnostics.generated", {
      requestId: id,
      clientId,
      totalAttempts: report.summary.totalAttempts,
      weak: report.summary.weakTopics.length,
      ms: Date.now() - startedAt,
    });
    return send(res, 200, { data: report, requestId: id }, id);
  }
  if (route === "/generations" && req.method === "POST") {
    const created = await createGeneration(await body(req));
    return send(
      res,
      202,
      { data: publicTask(created.task), requestId: id },
      id,
    );
  }
  const taskMatch = route.match(/^\/tasks\/([\w-]+)(\/result)?$/);
  if (taskMatch && req.method === "GET") {
    const task = store.find("tasks", taskMatch[1]);
    if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "未找到该任务");
    if (taskMatch[2]) {
      if (task.status !== "completed")
        throw new ApiError(409, "TASK_NOT_READY", "任务尚未完成");
      return send(res, 200, { data: task.result, requestId: id }, id);
    }
    return send(res, 200, { data: publicTask(task), requestId: id }, id);
  }
  // ── Bilibili 封面代理（避免前端跨域） ──
  if (route === "/bilibili/cover" && req.method === "GET") {
    const bvid = url.searchParams.get("bvid");
    if (!bvid) throw new ApiError(400, "MISSING_PARAM", "缺少 bvid 参数");
    const apiUrl = `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`;
    try {
      const remote = await fetch(apiUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Referer: "https://www.bilibili.com/",
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (!remote.ok)
        throw new ApiError(
          502,
          "PROVIDER_ERROR",
          `Bilibili 返回 ${remote.status}`,
        );
      const data = await remote.json();
      const cover = data.data?.pic;
      const title = data.data?.title;
      if (!title) throw new ApiError(502, "PROVIDER_ERROR", "未获取到视频标题");
      return send(
        res,
        200,
        { data: { bvid, title, cover: cover || "" }, requestId: id },
        id,
      );
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(
        502,
        "PROVIDER_ERROR",
        `获取视频信息失败: ${e.message}`,
      );
    }
  }
  if (route === "/questions/generate" && req.method === "POST") {
    const input = await body(req);
    const generated = generateQuestions(cleanText(input.text), input);
    for (const question of generated.questions)
      await store.add("questions", { ...question, createdAt: now() });
    return send(res, 201, { data: generated, requestId: id }, id);
  }
  const gradeMatch = route.match(/^\/questions\/([\w-]+)\/grade$/);
  if (gradeMatch && req.method === "POST") {
    const question = store.find("questions", gradeMatch[1]);
    if (!question)
      throw new ApiError(404, "QUESTION_NOT_FOUND", "未找到该题目");
    const input = await body(req);
    const correct = grade(question, input.answer);
    await store.add("attempts", {
      id: requestId(),
      questionId: question.id,
      answer: String(input.answer),
      correct,
      createdAt: now(),
    });
    return send(
      res,
      200,
      {
        data: {
          questionId: question.id,
          correct,
          explanation: question.explanation,
          correctAnswer: question.correctAnswer,
        },
        requestId: id,
      },
      id,
    );
  }
  if (route === "/skill/explain" && req.method === "POST") {
    const input = await body(req);
    const topic = cleanText(input.topic ?? input.query, "query");
    if (!topic) throw new ApiError(400, "INVALID_INPUT", "请提供知识点");
    const context = String(input.context || "").slice(0, 1200);
    const text = await callDeepSeek([
      { role: "system", content: "你是计算机科学教学专家，用简洁清晰的中文讲解知识点。" },
      { role: "user", content: `请为知识点「${topic}」生成一段中文讲解，要求：\n1) 先用一句话给出精确定义；\n2) 再列 3-5 条核心要点或原理；\n3) 给一个简单易懂的例子；\n4) 最后一句学习建议。\n用 Markdown（小标题/列表/加粗），总长 200-350 字。${context ? "\n\n补充背景：" + context : ""}` },
    ]);
    return send(res, 200, { data: { topic, text }, requestId: id }, id);
  }
  if (route === "/generate-tree" && req.method === "POST") {
    const input = await body(req);
    const topic = cleanText(input.topic ?? "", "query");
    if (!topic) throw new ApiError(400, "INVALID_INPUT", "请提供学习方向(topic)");
    const goal = String(input.goal || "").trim().slice(0, 500);
    const content = await callDeepSeek([
      { role: "system", content: buildTreeSystemPrompt() },
      { role: "user", content: buildTreeUserPrompt(topic, goal) },
    ]);
    const tree = parseTreeJson(content);
    return send(res, 200, tree, id);
  }
  // ── RAG 知识库: 列表 / 导入 / 删除 / 问答 ──
  if (route === "/knowledge" && req.method === "GET") {
    return send(
      res,
      200,
      {
        data: {
          documents: RAG_INDEX.data.documents.map((d) => ({
            id: d.id,
            title: d.title,
            category: d.category || "",
            sourceType: d.sourceType || "",
            sourceLoc: d.sourceLoc || "",
            chunkCount: d.chunkCount,
            charCount: d.charCount,
            createdAt: d.createdAt,
          })),
          chunkCount: RAG_INDEX.data.chunks.length,
          embedding: "local-ngram-vector",
        },
        requestId: id,
      },
      id,
    );
  }
  if (route === "/knowledge/ingest" && req.method === "POST") {
    const input = await body(req);
    const title = cleanText(String(input.title ?? ""), "title");
    const text = String(input.text ?? "");
    if (!text.trim()) throw new ApiError(422, "INVALID_INPUT", "文档内容为空");
    const category = String(input.category ?? "").trim().slice(0, 32);
    const sourceType = String(input.sourceType ?? "").trim().slice(0, 32);
    const sourceLoc = String(input.sourceLoc ?? "").trim().slice(0, 64);
    const doc = await rag.ingest(RAG_INDEX, title, text, { category, sourceType, sourceLoc });
    return send(res, 201, { data: doc, requestId: id }, id);
  }
  if (route === "/knowledge/delete" && req.method === "POST") {
    const input = await body(req);
    const docId = String(input.id ?? "");
    const removed = await rag.removeDoc(RAG_INDEX, docId);
    if (!removed) throw new ApiError(404, "NOT_FOUND", "文档不存在");
    return send(res, 200, { data: { removed: true }, requestId: id }, id);
  }
  if (route.startsWith("/knowledge/doc/") && req.method === "GET") {
    const docId = decodeURIComponent(route.slice("/knowledge/doc/".length));
    const doc = RAG_INDEX.data.documents.find((d) => d.id === docId);
    if (!doc) throw new ApiError(404, "NOT_FOUND", "文档不存在");
    const chunks = RAG_INDEX.data.chunks
      .filter((c) => c.docId === docId)
      .sort((a, b) => a.index - b.index)
      .map((c) => c.text);
    return send(
      res,
      200,
      {
        data: {
          id: doc.id,
          title: doc.title,
          category: doc.category || "",
          sourceType: doc.sourceType || "",
          sourceLoc: doc.sourceLoc || "",
          charCount: doc.charCount,
          createdAt: doc.createdAt,
          chunkCount: chunks.length,
          text: chunks.join("\n\n"),
        },
        requestId: id,
      },
      id,
    );
  }
  if (route === "/knowledge/ask" && req.method === "POST") {
    const input = await body(req);
    const query = cleanText(String(input.query ?? ""), "query");
    if (!query) throw new ApiError(400, "INVALID_INPUT", "请提供问题");
    if (RAG_INDEX.data.chunks.length === 0)
      throw new ApiError(422, "EMPTY_KB", "知识库为空，请先导入文档");
    const topK = Math.min(Math.max(Number(input.topK) || 4, 1), 8);
    const history = Array.isArray(input.history) ? input.history : [];
    const hits = await rag.retrieveAsync(RAG_INDEX, query, topK);
    const sources = hits.map((h, i) => ({
      rank: i + 1,
      docTitle: h.chunk.docTitle,
      category: h.chunk.category || "",
      sourceType: h.chunk.sourceType || "",
      sourceLoc: h.chunk.sourceLoc || "",
      score: +h.score.toFixed(4),
      text: h.chunk.text.slice(0, 260),
    }));
    const context = hits
      .map(
        (h, i) =>
          `[片段${i + 1}] (来源: ${h.chunk.docTitle} · ${h.chunk.sourceType || "未标注"}${h.chunk.sourceLoc ? " · " + h.chunk.sourceLoc : ""})\n${h.chunk.text}`,
      )
      .join("\n\n");
    let answer;
    try {
      answer = await ragAskLLM(context, query, history);
    } catch (err) {
      if (!process.env.DEEPSEEK_API_KEY) {
        // 未配置 Key 时无在线作答, 返回本地检索结果与说明
        answer =
          "> 当前未配置 DEEPSEEK_API_KEY，已切换到本地检索模式（仅返回知识片段，不做大模型生成）。\n\n" +
          sources.map((s) => `**${s.docTitle}**（相关度 ${s.score}·${s.sourceType || "未标注"}${s.sourceLoc ? "·" + s.sourceLoc : ""}）\n${s.text}`).join("\n\n");
      } else {
        log("rag.ask.llm_error", { query, message: err.message });
        answer =
          "> 检索已命中知识片段，但大模型生成失败，以下为命中的参考片段：\n\n" +
          sources.map((s) => `**${s.docTitle}**（相关度 ${s.score}·${s.sourceType || "未标注"}${s.sourceLoc ? "·" + s.sourceLoc : ""}）\n${s.text}`).join("\n\n");
      }
    }
    return send(res, 200, { data: { answer, sources }, requestId: id }, id);
  }

  // ── 智能工作流编排 ──
  // 模板列表(含 DAG 定义, 前端画布直接渲染)
  if (route === "/workflows" && req.method === "GET") {
    return send(res, 200, { data: { templates: WORKFLOW_TEMPLATES }, requestId: id }, id);
  }

  // 启动工作流: template=内置模板 或 def=自定义 DAG(JSON 模式)
  if (route === "/workflow/run" && req.method === "POST") {
    const input = await body(req);
    let def;
    let templateId = "";
    let name = "自定义工作流";
    if (input.def && typeof input.def === "object") {
      def = input.def;
      try {
        validateWorkflowDef(def);
      } catch (err) {
        throw new ApiError(422, "INVALID_DEF", `工作流定义非法: ${err.message}`);
      }
      name = String(input.name || name).slice(0, 64);
    } else {
      const tpl = WORKFLOW_TEMPLATES.find((t) => t.id === String(input.template || ""));
      if (!tpl) throw new ApiError(404, "NOT_FOUND", "工作流模板不存在");
      def = tpl.def;
      templateId = tpl.id;
      name = tpl.name;
    }
    const raw = input.input && typeof input.input === "object" ? input.input : {};
    const runInput = {
      query: cleanText(String(raw.query ?? ""), "query"),
      persona:
        typeof raw.persona === "string" && raw.persona.trim()
          ? cleanText(raw.persona, "persona").slice(0, 500)
          : "",
      style: typeof raw.style === "string" ? raw.style.trim().slice(0, 32) : "",
    };
    if (!runInput.query) throw new ApiError(422, "INVALID_INPUT", "请提供教学主题(query)");
    const taskId = requestId();
    const snapshot = {
      id: taskId,
      templateId,
      name,
      status: "running",
      input: runInput,
      def,
      nodes: {},
      resultUrl: null,
      stats: null,
      durationMs: null,
      createdAt: now(),
      updatedAt: now(),
    };
    WORKFLOW_TASKS.set(taskId, snapshot);
    await store.add("workflowTasks", { ...snapshotForStore(snapshot), id: taskId, name, templateId, input: runInput, def, createdAt: now() });
    // 异步执行, 事件回写快照(轮询可见节点级状态)
    setImmediate(async () => {
      try {
        await WORKFLOW_ENGINE.run(def, runInput, { onEvent: workflowEventSink(taskId) });
      } catch (e) {
        const snap = WORKFLOW_TASKS.get(taskId);
        if (snap) {
          snap.status = "error";
          snap.error = e.message;
          store.update("workflowTasks", taskId, snapshotForStore(snap)).catch(() => {});
        }
        log("workflow.failed", { taskId, message: e.message });
      }
    });
    log("workflow.started", { taskId, templateId: templateId || "custom", query: runInput.query });
    return send(res, 202, { data: { taskId, name } }, id);
  }

  // 工作流任务状态(内存优先; 未命中再查库, 服务重启后仍可看历史)
  if (route === "/workflow/tasks" && req.method === "GET") {
    const taskId = (url.searchParams.get("id") || "").trim().slice(0, 64);
    if (taskId) {
      const snap = WORKFLOW_TASKS.get(taskId);
      if (snap) return send(res, 200, { data: snap, requestId: id }, id);
      const rec = store.find("workflowTasks", taskId);
      if (rec) return send(res, 200, { data: rec, requestId: id }, id);
      throw new ApiError(404, "NOT_FOUND", "工作流任务不存在");
    }
    const recent = [...store.data.workflowTasks]
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
      .slice(0, 20)
      .map((t) => ({
        id: t.id,
        name: t.name,
        status: t.status,
        query: t.input && t.input.query,
        stats: t.stats,
        durationMs: t.durationMs,
        createdAt: t.createdAt,
      }));
    return send(res, 200, { data: { tasks: recent }, requestId: id }, id);
  }

  throw new ApiError(404, "NOT_FOUND", "接口不存在");
}
async function staticFile(req, res, url, id) {
  let requestPath;
  try {
    requestPath = decodeURIComponent(url.pathname);
  } catch {
    throw new ApiError(400, "INVALID_INPUT", "无效的路径编码");
  }
  if (requestPath === "/") requestPath = "/index.html";
  if (requestPath === "/motion-stage" || requestPath === "/motion-stage/")
    requestPath = "/motion-stage.html";
  if (requestPath.includes(".."))
    throw new ApiError(403, "FORBIDDEN", "禁止访问该资源");
  const isStorage = requestPath.startsWith("/storage/");
  if (!isStorage && !isPublicStaticPath(requestPath))
    throw new ApiError(404, "NOT_FOUND", "文件不存在");
  const relative = isStorage
    ? requestPath.slice("/storage/".length)
    : requestPath.slice(1);
  // 静态资源解析顺序：storage 只查存储目录；其余先查项目根目录，再回退到 Next.js 导出产物 out/
  const bases = isStorage ? [STORAGE_DIR] : [ROOT, OUT_DIR];
  let target = null;
  let stat = null;
  for (const base of bases) {
    const candidate = path.resolve(base, relative);
    if (!candidate.startsWith(path.resolve(base))) continue;
    try {
      const s = await fs.stat(candidate);
      if (s.isFile()) {
        target = candidate;
        stat = s;
        break;
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  if (!target || !stat)
    throw new ApiError(404, "NOT_FOUND", "文件不存在");
  const contentType = mime(target);
  const headers = {
    "content-type": contentType,
    "x-request-id": id,
    "x-content-type-options": "nosniff",
    "accept-ranges": "bytes",
  };
  // 开发期：HTML/JS/CSS/JSON 走 no-cache，浏览器每次回源，避免编辑页面后还在用旧版本；
  // 媒体文件用时间戳+UUID 命名（URL 不可变），保持默认启发式缓存以利 seek 复用。
  if (requestPath.startsWith("/_next/static/"))
    headers["cache-control"] = "public, max-age=31536000, immutable";
  else if (/text\/|application\/javascript|application\/json/.test(contentType))
    headers["cache-control"] = "no-cache";
  const rangeHeader = req.headers.range;
  // 支持 Range 请求（媒体 seek 必需），返回 206 Partial Content
  if (rangeHeader && stat.isFile()) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader));
    let start = null;
    let end = null;
    if (match) {
      start = match[1] === "" ? null : Number(match[1]);
      end = match[2] === "" ? null : Number(match[2]);
    }
    if (match && !(start === null && end === null)) {
      if (start === null) {
        start = Math.max(0, stat.size - end);
        end = stat.size - 1;
      } else {
        if (start >= stat.size) {
          res.writeHead(416, {
            "content-range": `bytes */${stat.size}`,
            ...headers,
          });
          return res.end();
        }
        if (end === null || end >= stat.size) end = stat.size - 1;
      }
      if (start > end) {
        res.writeHead(416, {
          "content-range": `bytes */${stat.size}`,
          ...headers,
        });
        return res.end();
      }
      const fd = await fs.open(target, "r");
      const buffer = Buffer.alloc(end - start + 1);
      await fd.read(buffer, 0, buffer.length, start);
      await fd.close();
      res.writeHead(206, {
        "content-range": `bytes ${start}-${end}/${stat.size}`,
        "content-length": buffer.length,
        ...headers,
      });
      return res.end(buffer);
    }
  }
  headers["content-length"] = stat.size;
  res.writeHead(200, headers);
  res.end(await fs.readFile(target));
}
const server = http.createServer(async (req, res) => {
  const id = requestId();
  stats.requests += 1;
  const started = Date.now();
  res.setHeader("access-control-allow-origin", process.env.CORS_ORIGIN || "*");
  res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  res.setHeader(
    "access-control-allow-headers",
    "Content-Type, Authorization, X-API-Key",
  );
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("x-frame-options", "SAMEORIGIN");
  res.setHeader("referrer-policy", "strict-origin-when-cross-origin");
  res.setHeader("permissions-policy", "camera=(), microphone=(), geolocation=()");
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith(AI_PROXY_PREFIX))
      await proxyAiClassroom(req, res, url, id);
    else if (url.pathname.startsWith(API_PREFIX)) await api(req, res, url, id);
    else if (req.method === "GET") await staticFile(req, res, url, id);
    else
      throw new ApiError(
        405,
        "METHOD_NOT_ALLOWED",
        "仅支持 GET、POST 和 OPTIONS",
      );
    log("request", {
      id,
      method: req.method,
      path: url.pathname,
      ms: Date.now() - started,
    });
  } catch (error) {
    stats.errors += !error.status ? 1 : 0;
    if (!error.status) console.error(JSON.stringify({ time: now(), event: "unhandled", message: error.message, stack: error.stack }));
    send(res, error.status || 500, errorPayload(error, id), id);
    log("request.error", {
      id,
      method: req.method,
      status: error.status || 500,
      code: error.code || "INTERNAL_ERROR",
    });
  }
});
server.requestTimeout = boundedInteger(process.env.REQUEST_TIMEOUT_MS, 120_000, 10_000, 900_000);
server.headersTimeout = boundedInteger(process.env.HEADERS_TIMEOUT_MS, 30_000, 5_000, 120_000);
server.keepAliveTimeout = boundedInteger(process.env.KEEP_ALIVE_TIMEOUT_MS, 5_000, 1_000, 60_000);

function gracefulShutdown(signal) {
  log("server.stopping", { signal });
  if (!server.listening) return process.exit(0);
  const forceTimer = setTimeout(() => {
    server.closeAllConnections?.();
    process.exit(1);
  }, 10_000);
  forceTimer.unref();
  server.close((error) => {
    clearTimeout(forceTimer);
    if (error) console.error(error);
    process.exit(error ? 1 : 0);
  });
}

if (require.main === module) {
  process.once("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.once("SIGINT", () => gracefulShutdown("SIGINT"));
  store
    .init()
    .then(() => initRag())
    .then(() =>
      server.listen(PORT, () =>
        log("server.started", { port: PORT, url: `http://localhost:${PORT}` }),
      ),
    )
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
// ── 内置种子知识库(首次启动无任何文档时自动导入, 便于开箱演示) ──
const RAG_SEED_DOCS = [
  {
    title: "Python 列表与切片的常见误区",
    category: "Python 基础",
    sourceType: "教材讲义",
    sourceLoc: "《Python 编程：从入门到实践》第 3 章",
    text: [
      "切片 Python list 的误区: 1. list[a:b] 是左闭右开, 不包含下标 b, 新手常以为包含 b。2. 负数下标从末尾数起, list[-1] 是最后一个元素。3. 切片返回的是新列表, 不是视图, 对结果排序不会影响原列表。",
      "往列表追加 vs 拼接: append 原地修改并返回 None, + 生成新列表, 若把 append 的返回值当列表用会得到 None。extend 接受可迭代对象并逐个追加。",
      "遍历时删除元素是常见陷阱: 用 for x in lst: lst.remove(x) 会跳过元素, 因为删除改变了索引。推荐用列表推导式或构造新列表, 如 [x for x in lst if x % 2 == 0]。",
    ].join("\n"),
  },
  {
    title: "二叉树遍历与递归深度",
    category: "数据结构",
    sourceType: "教材讲义",
    sourceLoc: "《算法导论》第 10 章·二叉树",
    text: [
      "二叉树三种深度优先遍历: 前序(根-左-右), 中序(左-根-右), 后序(左-右-根)。递归实现只需调整访问节点的时机即可互相转换。",
      "递归的出口与栈深度: 每次递归调用都会占用调用栈; 对极度不平衡的树(如退化成链表), 递归深度可等于节点数, 易导致栈溢出; 可用显式栈实现非递归遍历规避。",
      "求高度(深度): max(左子树高度, 右子树高度) + 1; 空节点高度为 0。判断是否平衡只需比较左右子树高度差不超过 1, 并递归检查每棵子树。",
    ].join("\n"),
  },
  {
    title: "大模型幻觉与检索增强(RAG)入门",
    category: "大模型应用",
    sourceType: "学术论文",
    sourceLoc: "Lewis et al. 2020, arXiv:2005.11401",
    text: [
      "大模型幻觉指模型生成看似合理但事实错误或凭空捏造的内容, 根源在于仅根据训练时学到的统计规律作答, 无法保证实时与领域准确性。",
      "检索增强生成(RAG): 先对用户提问做向量化, 从知识库中检索最相关的文档片段, 再把片段作为上下文拼接进提示词, 让模型基于证据作答, 从而显著降低幻觉。",
      "实现 RAG 的三要素: 文档切片, 向量化(Embedding), 相似度检索。切片避免整篇文档超出上下文; Embedding 把文本映射为向量; 检索按余弦相似度取 Top-K 片段。",
    ].join("\n"),
  },
];

async function initRag() {
  await RAG_INDEX.init();
  if (RAG_INDEX.data.documents.length === 0) {
    for (const doc of RAG_SEED_DOCS) {
      await rag.ingest(RAG_INDEX, doc.title, doc.text, doc);
      log("rag.seed_imported", { title: doc.title, category: doc.category, source: doc.sourceType });
    }
  }
  log("rag.ready", {
    documents: RAG_INDEX.data.documents.length,
    chunks: RAG_INDEX.data.chunks.length,
    embedding: "local-ngram-vector",
  });
}

// RAG 检索注入：命中知识库片段时返回拼接好的引用上下文(含来源)；否则返回 null
async function retrieveKnowledge(query, topK = 3) {
  try {
    if (RAG_INDEX.data.chunks.length === 0) return null;
    const hits = await rag.retrieveAsync(RAG_INDEX, query, topK);
    const relevant = hits.filter((h) => h.score > 0.001);
    if (!relevant.length) return null;
    return relevant
      .map(
        (h, i) =>
          `[片段${i + 1}] (来源: ${h.chunk.docTitle} · ${h.chunk.sourceType || "未标注"}${h.chunk.sourceLoc ? " · " + h.chunk.sourceLoc : ""})\n${h.chunk.text}`,
      )
      .join("\n\n");
  } catch (e) {
    log("rag.inject_error", { query, message: e.message });
    return null; // 检索失败不影响正常生成
  }
}

// ══════════════ 智能工作流编排(DAG 引擎) ══════════════
// 流程以 JSON 数据描述(节点+条件边), 引擎按依赖就绪度并发调度;
// 执行器包装既有业务函数(generateScript/createSlideTTS/retrieveKnowledge…), 零重复实现。
const { WorkflowEngine, validateDef: validateWorkflowDef } = require("./workflow");
const WORKFLOW_ENGINE = new WorkflowEngine();
const WORKFLOW_TASKS = new Map(); // taskId → 运行快照(内存优先, 终态同步落库)

// 执行器: 知识库检索(RAG)
WORKFLOW_ENGINE.register("rag_search", async (node, ctx) => {
  const topK = Math.min(Math.max(Number(node.params && node.params.topK) || 3, 1), 8);
  const context = await retrieveKnowledge(ctx.input.query, topK);
  return {
    summary: context ? "命中知识片段, 已注入讲稿生成" : "未命中, 空手生成",
    output: { context: context || "" },
  };
});

// 执行器: 生成纯代码动画分镜（DeepSeek-V4.1-Flash）
WORKFLOW_ENGINE.register("llm_script", async (node, ctx) => {
  const ragFrom = node.params && node.params.ragFrom;
  const ragOut = ragFrom ? ctx.getOutput(ragFrom) : null;
  const ragCtx = ragOut && typeof ragOut.context === "string" ? ragOut.context : "";
  let persona = String(ctx.input.persona || "");
  if (ragCtx)
    persona = (persona ? persona + "\n\n" : "") + "教学参考知识片段(优先依据其事实讲解):\n" + ragCtx;
  const taskId = requestId();
  const { lesson, model } = await generateMotionLessonStaged(ctx.input.query, persona, ctx.input.style || "深色科技", taskId);
  return {
    summary: `${lesson.scenes.length} 幕动画分镜 · ${model}`,
    output: { taskId, lesson, model },
  };
});

// 执行器: 逐拍语音合成（DeepSeek 官方 TTS）
WORKFLOW_ENGINE.register("slide_tts", async (node, ctx) => {
  const slidesFrom = node.params && node.params.slidesFrom;
  const src = (slidesFrom ? ctx.getOutput(slidesFrom) : null) || {};
  if (!src.lesson?.scenes?.length) throw Object.assign(new Error("上游未产出动画分镜"), { status: 422 });
  await store.add("coursewareTasks", {
    id: src.taskId,
    format: 3,
    query: ctx.input.query,
    style: ctx.input.style || "深色科技",
    voice: normalizeDeepSeekVoice(ctx.input.voice),
    lesson: src.lesson,
    pages: buildMotionPagesMirror(src.lesson),
    model: src.model || "",
    status: "generating_tts",
    progress: 62,
    createdAt: now(),
    updatedAt: now(),
  });
  const ttsRes = await createMotionCoursewareTTS(src.taskId, src.lesson, ctx.input.voice);
  return { summary: `${ttsRes.total - ttsRes.failed}/${ttsRes.total} 拍完成配音`, output: { taskId: src.taskId, lesson: src.lesson } };
});

// 执行器: 发布纯代码动画课程任务
WORKFLOW_ENGINE.register("publish_video", async (node, ctx) => {
  const p = node.params || {};
  const ttsOut = (p.ttsFrom ? ctx.getOutput(p.ttsFrom) : null) || {};
  const src = (p.from ? ctx.getOutput(p.from) : null) || {};
  const taskId = ttsOut.taskId || src.taskId || requestId();
  await store.update("coursewareTasks", taskId, { status: "slides_ready", progress: 100 });
  return {
    summary: `动画课程任务 ${taskId} 已发布`,
    output: { taskId, url: `/watch.html?task_id=${taskId}&q=${encodeURIComponent(ctx.input.query)}` },
  };
});

// 执行器: 失败降级分支(占位通知, 便于演示条件边)
WORKFLOW_ENGINE.register("error_notice", async (node) => ({
  summary: (node.params && node.params.message) || "已进入降级分支",
  output: { degraded: true },
}));

// 内置工作流模板: 课件视频生成(检索→讲稿→配音→发布, 含失败降级条件边)
const WORKFLOW_TEMPLATES = [
  {
    id: "course-video",
    name: "AI 课件视频生成",
    description: "知识库检索(RAG) → 生成讲稿幻灯片 → 逐页语音合成 → 发布课件",
    icon: "🎬",
    fields: [
      { key: "query", label: "教学主题", placeholder: "如: 二叉树的遍历", required: true },
      { key: "persona", label: "个性化人设", placeholder: "学生昵称/年级/目标(可选)" },
      { key: "style", label: "视觉风格", placeholder: "如: 简约蓝(可选)" },
    ],
    def: {
      nodes: [
        { id: "rag_search", type: "rag_search", name: "知识库检索" },
        {
          id: "script",
          type: "llm_script",
          name: "生成讲稿幻灯片",
          params: { ragFrom: "rag_search", retry: 1 },
        },
        { id: "tts", type: "slide_tts", name: "逐页语音合成", params: { slidesFrom: "script" } },
        {
          id: "publish",
          type: "publish_video",
          name: "发布课件任务",
          params: { from: "script", ttsFrom: "tts" },
        },
        { id: "fallback", type: "error_notice", name: "失败降级", params: { message: "生成失败, 已记录错误日志" } },
      ],
      edges: [
        { from: "rag_search", to: "script", when: "always" },
        { from: "script", to: "tts", when: "success" },
        { from: "tts", to: "publish", when: "success" },
        { from: "script", to: "fallback", when: "error" },
        { from: "tts", to: "fallback", when: "error" },
      ],
    },
  },
];

// 事件回写: 更新内存快照, 终态节点同步持久化(轮询接口读内存, 重启后可读库)
function workflowEventSink(taskId) {
  return (e) => {
    const snap = WORKFLOW_TASKS.get(taskId);
    if (!snap) return;
    if (e.nodeId) {
      const prev = snap.nodes[e.nodeId] || {};
      snap.nodes[e.nodeId] = { ...prev, name: e.name || prev.name, state: prevState(e), durationMs: e.durationMs ?? prev.durationMs, summary: e.summary ?? prev.summary, error: e.error ?? prev.error, output: e.output ?? prev.output };
      if (e.type === "node_done" && e.output && e.output.url) snap.resultUrl = e.output.url;
    }
    if (e.type === "workflow_done") {
      snap.status = e.status;
      snap.stats = e.stats;
      snap.durationMs = e.durationMs;
      WORKFLOW_TASKS.set(taskId, snap);
      store.update("workflowTasks", taskId, snapshotForStore(snap)).catch(() => {});
      log("workflow.done", { taskId, status: e.status, stats: e.stats });
      return;
    }
    WORKFLOW_TASKS.set(taskId, snap);
    store.update("workflowTasks", taskId, snapshotForStore(snap)).catch(() => {});
  };
}

function prevState(e) {
  return {
    node_start: "running",
    node_done: "success",
    node_error: "error",
    node_skipped: "skipped",
    node_retry: "running",
  }[e.type] || "pending";
}

// 落库裁剪: 保留状态/摘要, 去掉大体量输出(slides 全文不入 workflowTasks, 产物已存 videoTasks)
function snapshotForStore(snap) {
  const nodes = {};
  for (const [nid, n] of Object.entries(snap.nodes)) {
    const output =
      n.output && typeof n.output === "object" && Array.isArray(n.output.slides)
        ? { slidesCount: n.output.slides.length }
        : n.output;
    nodes[nid] = { ...n, output };
  }
  return { status: snap.status, stats: snap.stats, durationMs: snap.durationMs, resultUrl: snap.resultUrl, nodes, updatedAt: now() };
}

// 非流式调用 DeepSeek-V4.1-Flash 生成「基于检索上下文的回答」
async function ragAskLLM(context, query, history = []) {
  const cfg = getDeepSeekConfig();
  if (!cfg.apiKey) throw new ApiError(503, "SERVICE_UNAVAILABLE", "未配置 DEEPSEEK_API_KEY");
  const system =
    "你是「栈知映」面向幼儿园和小学生（3-12岁）的温柔语数英启蒙老师。请优先基于给定的「参考知识片段」用通俗生动、孩子和家长都能轻松看懂的中文作答：\n" +
    "1. 优先引用参考片段里的古诗原句、典故、解题口诀或拼读规则，不要编造事实；\n" +
    "2. 若参考片段未覆盖，请先温和提示「知识库里暂时没有收录这一条，老师用通俗方式给你讲一讲」，再给出适合少儿的清晰解答；\n" +
    "3. 排版清晰友好：多用分点、小例子、比喻和朗朗上口的口诀，避免晦涩术语；\n" +
    "4. 多轮追问时紧扣孩子最新问题深入解答，鼓励孩子继续提问；\n" +
    "5. 结尾简短鼓励一句，不要堆砌多余免责声明。";
  const safeHistory = (Array.isArray(history) ? history : [])
    .slice(-6)
    .map((h) => ({
      role: String(h.role) === "assistant" ? "assistant" : "user",
      content: String(h.content ?? "").slice(0, 2000),
    }))
    .filter((h) => h.content);
  const user = '参考知识片段:\n"""\n' + context + '\n"""\n\n用户提问:\n' + query;
  const messages = [{ role: "system", content: system }, ...safeHistory, { role: "user", content: user }];
  const res = await fetch(cfg.endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      messages,
      max_tokens: 2048,
      temperature: 0.3,
      stream: false,
      thinking: { type: "disabled" },
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new ApiError(502, "PROVIDER_ERROR", `DeepSeek ${res.status}: ${txt.slice(0, 300)}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error("DeepSeek 未返回内容");
  return content;
}

module.exports = {
  server,
  store,
  cleanText,
  generateQuestions,
  buildLessonPlan,
  grade,
  encryptSensitive,
  parseLLMJson,
};
