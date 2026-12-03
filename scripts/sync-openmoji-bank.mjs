#!/usr/bin/env node
/**
 * 栈知映 · 一键同步 OpenMoji CC-BY-SA-4.0 统一画风少儿矢量卡通图库（1,300+ 张纯 SVG）
 * 特点：
 * - 零外部 npm 依赖，直接从 npm registry 下载官方 openmoji tarball 并用系统 tar 解压
 * - 自动叠加 Unicode CLDR 官方中文词库（中英文双语名称 + 语义标签，支持「恐龙/长颈鹿/西瓜/草船/帆船/望远镜」毫秒检索）
 * - 严格少儿内容安全过滤（剔除肤色重复变体、国旗、成人/酒精/烟草/武器/恐怖等图标）
 * - 落盘到 storage/visual-bank/openmoji/ 与 storage/visual-bank/openmoji-index.json（不污染 Git 仓库，同源免 CORS）
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STORAGE_DIR = path.resolve(process.env.APP_STORAGE_DIR || path.join(ROOT, "storage"));
const BANK_DIR = path.join(STORAGE_DIR, "visual-bank");
const OPENMOJI_DIR = path.join(BANK_DIR, "openmoji");
const INDEX_FILE = path.join(BANK_DIR, "openmoji-index.json");

const ALLOWED_GROUPS = new Set([
  "animals-nature",
  "food-drink",
  "travel-places",
  "activities",
  "objects",
  "smileys-emotion",
  "people-body",
  "symbols",
]);

// 少儿安全过滤：排除不适合 3-12 岁启蒙动画的成人/暴力/恐怖/烟酒/赌博/纯符号类
const BLOCKED_RE =
  /\b(beer|wine|cocktail|whiskey|tumbler|sake|champagne|clinking|cigarette|smoking|coffin|funeral|urn|skull|bone|knife|dagger|sword|pistol|gun|bomb|dynamite|syringe|pill|blood|zombie|vampire|devil|demon|poop|pile of poo|middle finger|bikini|lingerie|brassiere|kiss mark|pregnant|breast|toilet|plunger|razor|slot machine|joker|mahjong|underage|no one under|18|adult|sex|kissing|couple with heart|broken heart|anger|cursing|vomiting|nauseated|dizzy face|exploding head|headstone|cemetery|moai|biohazard|radioactive|warning|prohibited|no entry|litter|smoking|men’s room|women’s room|restroom|baby symbol|wc|passport|customs|baggage|atm|copyright|registered|trade mark|keycap|input |button|arrow|arrows|zodiac|religion|orthodox|menorah|kaaba|mosque|synagogue|om|yin yang|peace|infinity|female sign|male sign|transgender|medical symbol|fleur-de-lis|trident|japanese |circled |squared |hollow red|red circle|orange circle|yellow circle|green circle|blue circle|purple circle|brown circle|black circle|white circle|square|diamond|triangle)\b/i;

const BLOCKED_SUBGROUPS = new Set([
  "body-parts",
  "hand-fingers-open",
  "hand-fingers-partial",
  "hand-single-finger",
  "hand-fingers-closed",
  "hands",
  "hand-prop",
  "person-resting",
  "person-symbol",
  "family",
  "emotion",
  "face-negative",
  "face-costume",
  "face-unwell",
  "face-concerned",
  "drink",
  "keycap",
  "alphanum",
  "geometric",
  "arrow",
  "religion",
  "zodiac",
  "av-symbol",
  "gender",
  "math",
  "punctuation",
  "currency",
  "other-symbol",
  "warning",
  "transport-sign",
]);

function inferSubject(group, subgroup) {
  if (group === "animals-nature" || group === "food-drink") return "english";
  if (group === "travel-places" && /building|place|sky-weather/.test(subgroup)) return "chinese";
  if (group === "activities" || group === "objects") return "math";
  return "english";
}

function cleanKeywordList(list) {
  const out = new Set();
  for (const raw of list) {
    const s = String(raw || "").trim().toLowerCase();
    if (!s || s.length > 28) continue;
    out.add(s);
  }
  return Array.from(out).slice(0, 24);
}

async function fetchJson(url, label) {
  const res = await fetch(url, {
    headers: { "User-Agent": "ZhanZhiYing-OpenMoji-Sync/1.0" },
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`${label} HTTP ${res.status}`);
  return res.json();
}

async function main() {
  console.log("1/4 查询 OpenMoji 最新发行包与 Unicode CLDR 中文词库...");
  const [pkgMeta, cldrBase, cldrDerived] = await Promise.all([
    fetchJson("https://registry.npmmirror.com/openmoji/latest", "npmmirror openmoji").catch(() =>
      fetchJson("https://registry.npmjs.org/openmoji/latest", "npm openmoji"),
    ),
    fetchJson(
      "https://cdn.jsdelivr.net/npm/cldr-annotations-full@45.0.0/annotations/zh/annotations.json",
      "CLDR zh",
    ).catch(() => null),
    fetchJson(
      "https://cdn.jsdelivr.net/npm/cldr-annotations-derived-full@45.0.0/annotationsDerived/zh/annotations.json",
      "CLDR zh derived",
    ).catch(() => null),
  ]);

  const cldrMap = {
    ...(cldrDerived?.annotations?.annotations || {}),
    ...(cldrBase?.annotations?.annotations || {}),
  };
  const cldrCount = Object.keys(cldrMap).length;
  console.log(`   OpenMoji v${pkgMeta.version} (${pkgMeta.license}) · CLDR 中文条目 ${cldrCount} 条`);

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "openmoji-sync-"));
  const tgzPath = path.join(tmpDir, "openmoji.tgz");

  try {
    console.log("2/4 下载官方 OpenMoji 矢量压缩包...");
    const tgzRes = await fetch(pkgMeta.dist.tarball, {
      headers: { "User-Agent": "ZhanZhiYing-OpenMoji-Sync/1.0" },
      signal: AbortSignal.timeout(120_000),
    });
    if (!tgzRes.ok) throw new Error(`下载 tarball 失败 HTTP ${tgzRes.status}`);
    const tgzBuf = Buffer.from(await tgzRes.arrayBuffer());
    await fsp.writeFile(tgzPath, tgzBuf);
    console.log(`   下载完成 (${(tgzBuf.length / 1048576).toFixed(1)} MB)，正在解压 color/svg...`);

    execFileSync("tar", ["-xzf", tgzPath, "-C", tmpDir, "package/data/openmoji.json", "package/color/svg"], {
      stdio: "pipe",
    });

    const dataPath = path.join(tmpDir, "package", "data", "openmoji.json");
    const svgSrcDir = path.join(tmpDir, "package", "color", "svg");
    const openmojiList = JSON.parse(await fsp.readFile(dataPath, "utf8"));

    console.log("3/4 筛选 K12 少儿安全统一画风矢量图并注入中英双语标签...");
    await fsp.mkdir(OPENMOJI_DIR, { recursive: true });

    const index = [];
    const seenHex = new Set();
    let totalBytes = 0;
    let zhHitCount = 0;

    for (const item of openmojiList) {
      const hex = String(item.hexcode || "").trim().toUpperCase();
      if (!hex || seenHex.has(hex)) continue;
      if (item.skintone) continue; // 跳过多肤色重复图
      const group = String(item.group || "").trim();
      const subgroup = String(item.subgroups || "").trim();
      if (!ALLOWED_GROUPS.has(group)) continue;
      if (BLOCKED_SUBGROUPS.has(subgroup)) continue;

      const enTitle = String(item.annotation || "").trim();
      const enTags = String(item.tags || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      const openmojiTags = String(item.openmoji_tags || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);

      const checkStr = `${enTitle} ${enTags.join(" ")} ${subgroup}`;
      if (BLOCKED_RE.test(checkStr)) continue;

      const srcSvg = path.join(svgSrcDir, `${hex}.svg`);
      if (!fs.existsSync(srcSvg)) continue;

      // 查找 CLDR 中文名称与标签
      const emojiChar = String(item.emoji || "");
      const cldr = cldrMap[emojiChar] || cldrMap[emojiChar.replace(/\uFE0F/g, "")] || null;
      const zhTitle = Array.isArray(cldr?.tts) && cldr.tts[0] ? String(cldr.tts[0]).trim() : "";
      const zhTags = Array.isArray(cldr?.default) ? cldr.default.map((x) => String(x).trim()).filter(Boolean) : [];
      if (zhTitle) zhHitCount++;

      // 优先保留有中文名或属于高价值教育分类的条目
      if (!zhTitle && !["animals-nature", "food-drink", "travel-places", "objects", "activities"].includes(group)) {
        continue;
      }

      const dstSvg = path.join(OPENMOJI_DIR, `${hex}.svg`);
      const svgBuf = await fsp.readFile(srcSvg);
      await fsp.writeFile(dstSvg, svgBuf);
      totalBytes += svgBuf.length;
      seenHex.add(hex);

      const keywords = cleanKeywordList([
        zhTitle,
        ...zhTags,
        enTitle,
        ...enTitle.split(/[\s:-]+/),
        ...enTags,
        ...openmojiTags,
        subgroup.replace(/-/g, " "),
      ]);

      index.push({
        id: `om-${hex.toLowerCase()}`,
        hex,
        title: enTitle || hex,
        ...(zhTitle ? { zhTitle } : {}),
        url: `/storage/visual-bank/openmoji/${hex}.svg`,
        source: "openmoji-vector",
        category: group,
        subject: inferSubject(group, subgroup),
        styleTags: ["clay", "variety", "journal", "memphis", "sketch", "farm", "isotype", "cards"],
        keywords,
      });
    }

    await fsp.writeFile(INDEX_FILE, JSON.stringify(index), "utf8");
    await fsp.writeFile(
      path.join(OPENMOJI_DIR, "LICENSE.txt"),
      [
        `OpenMoji v${pkgMeta.version} Vector Illustrations`,
        "License: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)",
        "Source: https://openmoji.org/",
        "Chinese annotations: Unicode CLDR (Unicode-3.0)",
      ].join("\n") + "\n",
      "utf8",
    );

    console.log(
      `4/4 完成！已本地导入 ${index.length} 张统一画风矢量卡通 SVG（含中文标签 ${zhHitCount} 张，占磁盘 ${(totalBytes / 1048576).toFixed(2)} MB）`,
    );
    console.log(`    索引文件：${INDEX_FILE}`);
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("OpenMoji 矢量库同步失败:", err.message || err);
  process.exit(1);
});
