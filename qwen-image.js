"use strict";

/**
 * 零依赖阿里云百炼 Qwen-Image 3.0 图像生成封装（DashScope multimodal-generation 同步协议）。
 * 支持按 8 套 Vibe 知识大赏风格自动注入对应美术指导提示词，统一画风且严禁出现文字水印。
 */

const DEFAULT_ENDPOINT =
  "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation";
const DEFAULT_MODEL = "qwen-image-3.0";
const DEFAULT_SIZE = "1664*928"; // ~16:9，qima_output_1k 档位
const DEFAULT_NEG_PROMPT =
  "文字, 汉字, 字母, 数字, 水印, 签名, 标志, 边框, UI界面, 按钮, 人物自拍, 低分辨率, 模糊, 畸变";

const STYLE_ART_DIRECTIVES = {
  // 语文 · 东方美学
  gufeng:
    "东方暖暗古风国画绘卷插画，赭黑剪影城楼与柔和鎏金霞光，大气典雅，适合少儿历史文化启蒙。",
  "ink-paper":
    "宋代东方水墨画风格，绘制在温润泛黄的宣纸上，大片雅致留白，淡墨晕染层次丰富，仅点缀极少量朱砂红，无印章无题字。",
  qinghua:
    "中国传统青花瓷手绘插画，洁白釉面底上钴蓝水墨晕染云纹与典雅景致，清透柔和。",
  dunhuang:
    "敦煌莫高窟壁画艺术风格，温润土红、石绿、青金与暖金箔色彩，祥云飞天装饰感，童话史诗氛围。",
  scroll:
    "中国传统工笔淡彩绢本长卷插画，暖米色丝绢底纹，细腻雅致古典画卷氛围。",
  // 数学 · 游戏闯关
  pixel:
    "精致 16-bit 复古横版像素艺术游戏场景，限定高辨识度夜空与暖金色板，锐利清晰像素块构图，生动有趣，无任何游戏 UI 与文字。",
  farm:
    "治愈系《星露谷》风春日像素农场插画，蓝天白云绿草红苹果与可爱木屋，色彩明亮温暖，无 UI 无文字。",
  rpg:
    "经典奇幻 JRPG 像素冒险场景，勇者视角神秘城堡与发光宝箱，色彩生动可爱，适合小朋友看。",
  cards:
    "奇幻桌游插画风格，精致魔法卡牌道具与暖光绿绒桌面微缩场景，童趣十足，无文字。",
  isotype:
    "极简扁平童趣积木与几何图标插画，暖米色背景，色彩明快清晰，便于儿童直观计数。",
  // 英语 · 明亮流行
  clay:
    "超可爱 3D 软萌黏土卡哇伊风格，奶油粉与薄荷绿柔和光影，圆润小动物或水果玩具质感，迪士尼绘本感，无文字。",
  variety:
    "明亮活力少儿卡通插画风格，高饱和暖黄与糖果色，动感有趣，无文字。",
  journal:
    "温馨手账水彩贴纸插画，米白点阵笔记本质感，柔和彩色马克笔与可爱涂鸦，无文字。",
  memphis:
    "明快孟菲斯波普儿童插画，奶油底配撞色几何图形与活泼造型，轻松俏皮，无文字。",
  sketch:
    "温馨儿童绘本彩铅与马克笔手绘插画，米白水彩纸肌理，柔和童真笔触，无文字。",
  // 经典保留
  "obsidian-gold":
    "电影级知识纪录片氛围插画，深邃黑曜石与暖古铜金暗调配色，博物馆展陈光影与柔和体积光，浅景深电影构图。",
  blueprint:
    "普鲁士蓝工程蓝图专利剖面图风格，精细洁白技术线条描绘内部结构，无任何文字与尺寸数字。",
  chalkboard:
    "墨绿色哑光黑板上的彩色粉笔手绘科普插画，白粉笔、暖黄与浅粉粉笔勾勒生动图景，无文字。",
  "neon-cyber":
    "赛博朋克雨夜微缩电影场景，深紫黑基调配青色与品红霓虹体积光，科幻艺术感。",
  editorial:
    "高端人文杂志复古版画与孔版插画风格，暖白新闻纸质感，炭黑与朱红双色构成，无文字。",
  investigation:
    "历史档案纪实摄影静物风格，暗房冷光灯台聚光照射桌面器物，胶片颗粒与浅景深，无可读文字。",
};

function getQwenImageApiKey() {
  return String(process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY || "").trim();
}

function hasQwenImageKey() {
  return Boolean(getQwenImageApiKey());
}

function resolveQwenImageEndpoint() {
  const custom = String(process.env.QWEN_IMAGE_BASE_URL || "").trim();
  if (!custom) return DEFAULT_ENDPOINT;
  const clean = custom.replace(/\/+$/, "");
  if (clean.endsWith("/generation")) return clean;
  if (clean.endsWith("/api/v1")) {
    return `${clean}/services/aigc/multimodal-generation/generation`;
  }
  return `${clean}/api/v1/services/aigc/multimodal-generation/generation`;
}

function buildCinematicImagePrompt(rawPrompt, vibeStyle = "obsidian-gold") {
  const core = String(rawPrompt || "").trim().slice(0, 400);
  if (!core) return "";
  const directive = STYLE_ART_DIRECTIVES[vibeStyle] || STYLE_ART_DIRECTIVES["obsidian-gold"];
  return [
    directive,
    `核心画面：${core}。`,
    "构图主体清晰突出、细节精致，严格禁止画面中出现任何文字、字母、数字、公式、水印或标志。",
  ].join("");
}

function parseQwenImageResponse(json) {
  if (!json || typeof json !== "object") {
    throw new Error("Qwen-Image 返回非 JSON 内容");
  }
  if (json.code && !json.output) {
    throw new Error(`Qwen-Image 错误 (${json.code}): ${json.message || "未知错误"}`);
  }
  const content = json.output?.choices?.[0]?.message?.content;
  const item = Array.isArray(content) ? content.find((c) => c && typeof c.image === "string") : null;
  const imageVal = item?.image || "";
  if (!imageVal) {
    throw new Error("Qwen-Image 响应中未包含 image 字段");
  }
  const usage = json.usage || {};
  return {
    imageVal,
    width: Number(usage.output_width || usage.width) || 1664,
    height: Number(usage.output_height || usage.height) || 928,
    requestId: String(json.request_id || ""),
  };
}

function decodeDataUrl(dataUrl) {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) throw new Error("非法 Base64 Data URL");
  const header = dataUrl.slice(0, comma);
  const mimeMatch = header.match(/^data:([^;]+);base64$/i);
  const mime = mimeMatch ? mimeMatch[1].toLowerCase() : "image/png";
  const ext = mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : mime.includes("webp") ? "webp" : "png";
  const buf = Buffer.from(dataUrl.slice(comma + 1), "base64");
  if (!buf.length) throw new Error("解码后的图像数据为空");
  return { buf, mime, ext };
}

async function generateQwenImage(prompt, opts = {}) {
  const apiKey = opts.apiKey || getQwenImageApiKey();
  if (!apiKey) {
    throw new Error("未配置 QWEN_API_KEY / DASHSCOPE_API_KEY");
  }
  const model = String(opts.model || process.env.QWEN_IMAGE_MODEL || DEFAULT_MODEL).trim();
  const size = String(opts.size || DEFAULT_SIZE).trim();
  const endpoint = opts.endpoint || resolveQwenImageEndpoint();
  const textPrompt = opts.rawPrompt
    ? String(prompt || "").trim()
    : buildCinematicImagePrompt(prompt, opts.vibeStyle || "obsidian-gold");
  if (!textPrompt) {
    throw new Error("图像提示词不能为空");
  }

  const body = {
    model,
    input: {
      messages: [
        {
          role: "user",
          content: [{ text: textPrompt }],
        },
      ],
    },
    parameters: {
      size,
      response_format: "b64_json",
      prompt_extend: opts.promptExtend !== false,
      enable_thinking: Boolean(opts.enableThinking),
      watermark: false,
      negative_prompt: opts.negativePrompt || DEFAULT_NEG_PROMPT,
    },
  };

  const maxAttempts = Math.max(1, Number(opts.retries ?? 2));
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(opts.timeoutMs || 55_000),
      });

      const rawText = await res.text();
      let json;
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error(`Qwen-Image HTTP ${res.status}: ${rawText.slice(0, 200)}`);
      }
      if (!res.ok) {
        const err = new Error(
          `Qwen-Image HTTP ${res.status} (${json.code || "ERR"}): ${json.message || rawText.slice(0, 200)}`,
        );
        err.retryable = res.status >= 500 || res.status === 429;
        throw err;
      }

      const parsed = parseQwenImageResponse(json);
      let decoded;
      if (parsed.imageVal.startsWith("data:")) {
        decoded = decodeDataUrl(parsed.imageVal);
      } else if (/^https?:\/\//i.test(parsed.imageVal)) {
        const imgRes = await fetch(parsed.imageVal, { signal: AbortSignal.timeout(45_000) });
        if (!imgRes.ok) throw new Error(`下载生成图片失败 HTTP ${imgRes.status}`);
        const ct = String(imgRes.headers.get("content-type") || "image/png").toLowerCase();
        const ext = ct.includes("jpeg") || ct.includes("jpg") ? "jpg" : ct.includes("webp") ? "webp" : "png";
        decoded = { buf: Buffer.from(await imgRes.arrayBuffer()), mime: ct, ext };
      } else {
        throw new Error("Qwen-Image 返回了无法识别的图像格式");
      }

      return {
        buf: decoded.buf,
        mime: decoded.mime,
        ext: decoded.ext,
        width: parsed.width,
        height: parsed.height,
        model,
        requestId: parsed.requestId,
      };
    } catch (e) {
      lastErr = e;
      const canRetry = attempt < maxAttempts && (e.retryable || /timeout|abort|fetch failed|500|502|503|429/i.test(String(e.message)));
      if (!canRetry) throw e;
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
  throw lastErr || new Error("Qwen-Image 生成失败");
}

module.exports = {
  DEFAULT_MODEL,
  DEFAULT_SIZE,
  STYLE_ART_DIRECTIVES,
  hasQwenImageKey,
  resolveQwenImageEndpoint,
  buildCinematicImagePrompt,
  parseQwenImageResponse,
  generateQwenImage,
};
