"use strict";

/**
 * 栈知映 · 3 层视觉素材检索与自成长 RAG 引擎（零外部依赖）
 * - Layer 0：32+ 学科级动画矢量精灵（StorySprites.tsx）即时秒配
 * - Layer 1：本地多模态素材库（assets/visual-bank/manifest.json + storage/visual-bank/index.json + 本地直放图）
 * - Layer 2：开源图库按需检索（Wikimedia Commons CC-BY/PD，魔数校验 + 自动落盘本地缓存自成长，同源免 CORS）
 * - Layer 3：Qwen-Image 3.0 生成图回流注册入库，下次同主题 0 成本秒复用
 */

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const MANIFEST_PATH = path.join(__dirname, "assets", "visual-bank", "manifest.json");
const ASSETS_BANK_DIR = path.join(__dirname, "assets", "visual-bank");
const ALLOWED_IMG_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);
const MAX_DOWNLOAD_BYTES = 3 * 1024 * 1024;
const ALLOWED_WIKI_HOSTS = new Set(["upload.wikimedia.org"]);

let cachedManifest = null;

function loadSeedManifest() {
  if (cachedManifest) return cachedManifest;
  try {
    const raw = fs.readFileSync(MANIFEST_PATH, "utf8");
    const arr = JSON.parse(raw);
    cachedManifest = Array.isArray(arr) ? arr : [];
  } catch {
    cachedManifest = [];
  }
  return cachedManifest;
}

function tokenizeQuery(text) {
  const clean = String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, " ")
    .trim();
  if (!clean) return [];
  const tokens = new Set();
  for (const part of clean.split(/\s+/)) {
    if (!part) continue;
    tokens.add(part);
    // 中文长词拆 1~2 字片段以提升召回
    if (/[\u4e00-\u9fff]/.test(part) && part.length > 2) {
      for (let i = 0; i < part.length; i++) {
        tokens.add(part[i]);
        if (i + 1 < part.length) tokens.add(part.slice(i, i + 2));
      }
    }
  }
  return Array.from(tokens);
}

function loadDynamicIndexSync(storageDir) {
  if (!storageDir) return [];
  const idxPath = path.join(storageDir, "visual-bank", "index.json");
  try {
    const raw = fs.readFileSync(idxPath, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function scanDropInImagesSync(dirPath, urlPrefix) {
  const out = [];
  try {
    if (!fs.existsSync(dirPath)) return out;
    const files = fs.readdirSync(dirPath);
    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      if (!ALLOWED_IMG_EXT.has(ext)) continue;
      if (file.startsWith("os-")) continue; // already tracked in index.json
      const base = path.basename(file, ext);
      const kw = base
        .split(/[-_\s]+/)
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean);
      out.push({
        id: `drop-${base}`,
        title: base,
        url: `${urlPrefix}/${file}`,
        source: "local-dropin",
        category: "custom",
        keywords: kw,
        styleTags: [],
      });
    }
  } catch {}
  return out;
}

function loadAllEntries(storageDir) {
  const seed = loadSeedManifest().map((e) => ({ ...e, source: e.source || "builtin-sprite" }));
  const dyn = loadDynamicIndexSync(storageDir);
  const dropAssets = scanDropInImagesSync(ASSETS_BANK_DIR, "/assets/visual-bank");
  const dropStorage = storageDir
    ? scanDropInImagesSync(path.join(storageDir, "visual-bank"), "/storage/visual-bank")
    : [];
  const merged = [...dyn, ...dropStorage, ...dropAssets, ...seed];
  const seenUrl = new Set();
  const deduped = [];
  for (const item of merged) {
    if (item.url) {
      if (seenUrl.has(item.url)) continue;
      seenUrl.add(item.url);
    }
    deduped.push(item);
  }
  return deduped;
}

function scoreEntry(entry, rawQuery, queryTokens, opts = {}) {
  const qLower = String(rawQuery || "").toLowerCase().trim();
  if (!qLower && !queryTokens.length) return 0;

  let score = 0;
  const keywords = Array.isArray(entry.keywords) ? entry.keywords.map((k) => String(k).toLowerCase()) : [];
  const titleLower = String(entry.title || "").toLowerCase();

  for (const kw of keywords) {
    if (!kw) continue;
    if (qLower === kw) score += 20;
    else if (qLower.includes(kw)) score += 10 + Math.min(8, kw.length * 2);
    else if (kw.includes(qLower) && qLower.length >= 2) score += 8;
  }

  for (const tok of queryTokens) {
    if (tok.length < 1) continue;
    if (titleLower.includes(tok)) score += 3;
    for (const kw of keywords) {
      if (kw === tok) score += 9;
      else if (kw.includes(tok) && tok.length >= 2) score += 4;
    }
  }

  if (score <= 0) return 0;
  if (opts.subject && entry.subject === opts.subject) score += 3;
  if (opts.style && Array.isArray(entry.styleTags) && entry.styleTags.includes(opts.style)) score += 2;
  if (entry.url) score += 1.5; // 真实图片微加权
  return score;
}

function searchLocalAssets(query, opts = {}) {
  const storageDir = opts.storageDir || "";
  const limit = Math.max(1, Math.min(20, Number(opts.limit) || 5));
  const onlyWithImage = Boolean(opts.onlyWithImage);
  const entries = loadAllEntries(storageDir);
  const queryTokens = tokenizeQuery(query);

  const scored = [];
  for (const entry of entries) {
    if (onlyWithImage && !entry.url) continue;
    const score = scoreEntry(entry, query, queryTokens, opts);
    if (score > 0) {
      scored.push({
        id: entry.id,
        title: entry.title,
        sprite: entry.sprite || undefined,
        url: entry.url || undefined,
        source: entry.source || "builtin-sprite",
        category: entry.category || "general",
        score: Number(score.toFixed(2)),
      });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

function matchBestSprite(text, fallback = "star") {
  const hits = searchLocalAssets(text, { limit: 3, onlyWithImage: false });
  const hit = hits.find((h) => h.sprite);
  return hit ? hit.sprite : fallback;
}

function verifyImageMagicBytes(buf, mime) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ".jpg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return ".png";
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return ".webp";
  }
  if (mime === "image/jpeg" && buf[0] === 0xff && buf[1] === 0xd8) return ".jpg";
  return null;
}

async function appendToDynamicIndex(storageDir, record) {
  if (!storageDir || !record || !record.url) return;
  const bankDir = path.join(storageDir, "visual-bank");
  const idxPath = path.join(bankDir, "index.json");
  await fsp.mkdir(bankDir, { recursive: true });
  let list = [];
  try {
    const raw = await fsp.readFile(idxPath, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) list = parsed;
  } catch {}
  const exists = list.some((x) => x.url === record.url);
  if (!exists) {
    list.unshift(record);
    if (list.length > 500) list = list.slice(0, 500);
    await fsp.writeFile(idxPath, JSON.stringify(list, null, 2), "utf8");
  }
}

async function registerGeneratedAsset({ storageDir, query, fileRelPath, subject, style, source = "qwen-image" }) {
  if (!storageDir || !fileRelPath) return null;
  const url = `/storage/${String(fileRelPath).replaceAll(path.sep, "/").replace(/^\/+/, "")}`;
  const keywords = tokenizeQuery(query).slice(0, 12);
  const record = {
    id: `gen-${crypto.createHash("sha1").update(url).digest("hex").slice(0, 10)}`,
    title: String(query || "AI配图").slice(0, 48),
    url,
    source,
    subject: subject || undefined,
    styleTags: style ? [style] : [],
    keywords,
    createdAt: new Date().toISOString(),
  };
  await appendToDynamicIndex(storageDir, record);
  return record;
}

const WIKI_STOP_WORDS = new Set([
  "ancient", "chinese", "china", "illustration", "cartoon", "drawing", "painting",
  "image", "photo", "picture", "style", "scene", "art", "artwork", "children",
  "child", "kid", "kids", "cute", "traditional", "vector", "background",
  "the", "and", "for", "with", "of", "in", "on", "at", "a", "an", "to", "by",
]);

function isWikimediaCandidateRelevant(query, title, description = "") {
  const qTokens = tokenizeQuery(query).filter((t) => t.length >= 2 && !WIKI_STOP_WORDS.has(t));
  if (!qTokens.length) return false;
  const hay = `${String(title || "")} ${String(description || "").replace(/<[^>]+>/g, " ")}`.toLowerCase();
  if (!hay.trim()) return false;
  let hits = 0;
  for (const tok of qTokens) {
    if (hay.includes(tok)) hits++;
  }
  const minRequired = qTokens.length >= 3 ? 2 : 1;
  return hits >= minRequired;
}

async function fetchOpenSourceImage(query, opts = {}) {
  const q = String(query || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const storageDir = opts.storageDir;
  if (!q || !storageDir) return null;
  const timeoutMs = Math.max(1500, Math.min(10_000, Number(opts.timeoutMs) || 5000));

  // 先检查本地缓存是否已有高质量图片命中
  const localFirst = searchLocalAssets(q, {
    storageDir,
    subject: opts.subject,
    style: opts.style,
    limit: 1,
    onlyWithImage: true,
  });
  if (localFirst.length && localFirst[0].score >= 10) {
    return { url: localFirst[0].url, source: localFirst[0].source, cached: true };
  }

  try {
    const apiUrl =
      "https://commons.wikimedia.org/w/api.php?" +
      new URLSearchParams({
        action: "query",
        generator: "search",
        gsrnamespace: "6",
        gsrlimit: "8",
        prop: "imageinfo",
        iiprop: "url|mime|size|extmetadata",
        iiurlwidth: "1280",
        format: "json",
        gsrsearch: q,
      }).toString();

    const apiRes = await fetch(apiUrl, {
      headers: {
        "User-Agent": "ZhanZhiYing-EduVideo/6.0 (https://github.com/zhanzhiying; educational-rag)",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!apiRes.ok) return null;
    const json = await apiRes.json();
    const pages = Object.values(json?.query?.pages || {});
    if (!pages.length) return null;

    let picked = null;
    for (const p of pages) {
      const info = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
      if (!info) continue;
      const mime = String(info.mime || "").toLowerCase();
      if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) continue;
      if (Number(info.size) > MAX_DOWNLOAD_BYTES * 2) continue;
      const candidateUrl = String(info.thumburl || info.url || "");
      let parsedUrl;
      try {
        parsedUrl = new URL(candidateUrl);
      } catch {
        continue;
      }
      if (parsedUrl.protocol !== "https:" || !ALLOWED_WIKI_HOSTS.has(parsedUrl.hostname)) continue;
      const title = String(p.title || q).replace(/^File:/i, "");
      const desc = String(info.extmetadata?.ImageDescription?.value || "");
      if (!isWikimediaCandidateRelevant(q, title, desc)) continue;
      const license = String(info.extmetadata?.LicenseShortName?.value || "CC/PD").replace(/<[^>]+>/g, "").slice(0, 40);
      picked = { url: candidateUrl, mime, title, license };
      break;
    }
    if (!picked) return null;

    const imgRes = await fetch(picked.url, {
      headers: {
        "User-Agent": "ZhanZhiYing-EduVideo/6.0 (educational-rag)",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!imgRes.ok) return null;
    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length > MAX_DOWNLOAD_BYTES) return null;
    const ext = verifyImageMagicBytes(buf, picked.mime);
    if (!ext) return null;

    const hash = crypto.createHash("sha1").update(picked.url).digest("hex").slice(0, 10);
    const filename = `os-${hash}${ext}`;
    const bankDir = path.join(storageDir, "visual-bank");
    await fsp.mkdir(bankDir, { recursive: true });
    await fsp.writeFile(path.join(bankDir, filename), buf);

    const localUrl = `/storage/visual-bank/${filename}`;
    await appendToDynamicIndex(storageDir, {
      id: `os-${hash}`,
      title: picked.title.slice(0, 48),
      url: localUrl,
      source: "wikimedia-commons",
      license: picked.license,
      subject: opts.subject || undefined,
      styleTags: opts.style ? [opts.style] : [],
      keywords: Array.from(new Set([...tokenizeQuery(q), ...tokenizeQuery(picked.title)])).slice(0, 16),
      createdAt: new Date().toISOString(),
    });
    return { url: localUrl, source: "wikimedia-commons", license: picked.license, cached: false };
  } catch {
    return null;
  }
}

async function resolveLessonVisualAssets(lesson, opts = {}) {
  const storageDir = opts.storageDir || "";
  const enableWebFetch = Boolean(opts.enableWebFetch);
  const log = typeof opts.log === "function" ? opts.log : () => {};
  const stats = { spriteHits: 0, localHits: 0, webHits: 0 };
  if (!lesson || !Array.isArray(lesson.scenes)) return stats;

  const spriteIds = new Set(loadSeedManifest().map((x) => x.sprite).filter(Boolean));
  const resolveSpriteInfo = (rawSprite, fallbackText) => {
    const clean = String(rawSprite || "").trim().toLowerCase();
    if (clean && spriteIds.has(clean)) {
      stats.spriteHits++;
      return { sprite: clean, specific: clean !== "star" };
    }
    const hits = searchLocalAssets(fallbackText || lesson.topic || "", { limit: 3, onlyWithImage: false });
    const hit = hits.find((h) => h.sprite);
    stats.spriteHits++;
    if (hit && hit.sprite) {
      return { sprite: hit.sprite, specific: hit.score >= 10 && hit.sprite !== "star" };
    }
    return { sprite: "star", specific: false };
  };

  const webTargets = [];

  for (let si = 0; si < lesson.scenes.length; si++) {
    const sc = lesson.scenes[si];
    if (!sc || !sc.props) continue;
    let sceneHasSpecificSprite = false;

    // 1. 先补齐所有卡片内的矢量精灵（Layer 0，零成本毫秒级）
    for (const beat of sc.beats || []) {
      const card = beat?.action?.storyCard;
      if (!card || typeof card !== "object") continue;
      let cardHasSpecificSprite = false;

      if (card.kind === "visual-counter" && Array.isArray(card.groups)) {
        for (const grp of card.groups) {
          const info = resolveSpriteInfo(grp.sprite, `${grp.label || ""} ${lesson.topic || ""}`);
          grp.sprite = info.sprite;
          if (info.specific) cardHasSpecificSprite = true;
        }
      } else if (card.kind === "math-lab") {
        if (card.sprite || card.headline) {
          const info = resolveSpriteInfo(card.sprite, `${card.headline || ""} ${lesson.topic || ""}`);
          card.sprite = info.sprite;
          if (info.specific) cardHasSpecificSprite = true;
        }
      } else if (card.kind === "poem-recite") {
        const info = resolveSpriteInfo(card.sprite, `${card.title || ""} ${(card.lines || []).join(" ")} ${lesson.topic || ""}`);
        card.sprite = info.sprite;
        if (info.specific) cardHasSpecificSprite = true;
      } else if (card.kind === "phonics-blend") {
        const info = resolveSpriteInfo(card.sprite, `${card.word || ""} ${card.meaning || ""} ${lesson.topic || ""}`);
        card.sprite = info.sprite;
        if (info.specific) cardHasSpecificSprite = true;
      } else if (card.kind === "story-picture") {
        const info = resolveSpriteInfo(card.sprite, `${card.assetQuery || ""} ${card.headline || ""} ${lesson.topic || ""}`);
        card.sprite = info.sprite;
        if (info.specific) cardHasSpecificSprite = true;
        if (card.secondarySprite) {
          card.secondarySprite = resolveSpriteInfo(card.secondarySprite, `${card.caption || ""} ${lesson.topic || ""}`).sprite;
        }
      }
      if (cardHasSpecificSprite) sceneHasSpecificSprite = true;

      // Layer 1：本地图像 RAG 命中（story-picture / poem-recite / phonics-blend 带 assetQuery 时）
      if (["story-picture", "poem-recite", "phonics-blend"].includes(card.kind) && !card.imageUrl && card.assetQuery) {
        const localImg = searchLocalAssets(card.assetQuery, {
          storageDir,
          subject: lesson.subject,
          style: lesson.vibeStyle,
          limit: 1,
          onlyWithImage: true,
        });
        if (localImg.length && localImg[0].score >= 8) {
          card.imageUrl = localImg[0].url;
          stats.localHits++;
        } else if (enableWebFetch && !cardHasSpecificSprite && webTargets.length < 2) {
          webTargets.push({ target: card, query: card.assetQuery });
        }
      }
    }

    // 2. 场景级主视觉图（若带 assetQuery 且尚未设置 imageUrl，优先查本地 RAG；若无具体动画精灵兜底再排开源图库）
    const sceneQuery = sc.props.assetQuery || "";
    if (!sc.props.imageUrl && sceneQuery) {
      const localScene = searchLocalAssets(sceneQuery, {
        storageDir,
        subject: lesson.subject,
        style: lesson.vibeStyle,
        limit: 1,
        onlyWithImage: true,
      });
      if (localScene.length && localScene[0].score >= 8) {
        sc.props.imageUrl = localScene[0].url;
        stats.localHits++;
      } else if (enableWebFetch && !sceneHasSpecificSprite && webTargets.length < 2) {
        webTargets.push({ target: sc.props, query: sceneQuery });
      }
    }
  }

  // Layer 2：并发检索开源图库（最多 2 张，5 秒硬超时，失败静默退回矢量精灵）
  if (enableWebFetch && webTargets.length > 0 && storageDir) {
    await Promise.all(
      webTargets.map(async (item) => {
        const res = await fetchOpenSourceImage(item.query, {
          storageDir,
          subject: lesson.subject,
          style: lesson.vibeStyle,
          timeoutMs: 5000,
        });
        if (res && res.url) {
          item.target.imageUrl = res.url;
          if (res.cached) stats.localHits++;
          else stats.webHits++;
          log("visual_rag.web_hit", { query: item.query, source: res.source, url: res.url });
        }
      }),
    );
  }

  return stats;
}

function getAssetBankStats(storageDir) {
  const seed = loadSeedManifest();
  const dyn = loadDynamicIndexSync(storageDir);
  const dropAssets = scanDropInImagesSync(ASSETS_BANK_DIR, "/assets/visual-bank");
  const dropStorage = storageDir
    ? scanDropInImagesSync(path.join(storageDir, "visual-bank"), "/storage/visual-bank")
    : [];
  const cachedImages = dyn.length + dropAssets.length + dropStorage.length;
  return {
    seedSprites: seed.length,
    cachedImages,
    totalSearchable: seed.length + cachedImages,
  };
}

module.exports = {
  loadSeedManifest,
  searchLocalAssets,
  matchBestSprite,
  isWikimediaCandidateRelevant,
  fetchOpenSourceImage,
  registerGeneratedAsset,
  resolveLessonVisualAssets,
  getAssetBankStats,
};
