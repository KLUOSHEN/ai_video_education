"use strict";

/**
 * 零依赖 DeepSeek 官方联网搜索模块（POST /v1/tools/search）。
 * 用于在生成 Vibe 知识大赏分镜前自动查证真实历史年份、数据、人物原话与权威出处，
 * 避免模型凭空编造年份或文献。
 */

function getDeepSeekKey() {
  return String(process.env.DEEPSEEK_API_KEY || "").trim();
}

function getDeepSeekBase() {
  return String(process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/+$/, "");
}

function hasDeepSeekSearchKey() {
  return Boolean(getDeepSeekKey());
}

function formatSearchContext(items, maxChars = 2200) {
  if (!Array.isArray(items) || !items.length) return "";
  const lines = [];
  let used = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const meta = [it.site, it.date].filter(Boolean).join(" · ");
    const body = String(it.summary || it.snippet || "").replace(/\s+/g, " ").trim().slice(0, 360);
    if (!body) continue;
    const entry = `[${i + 1}] ${it.title}${meta ? `（${meta}）` : ""}：${body}`;
    if (used + entry.length > maxChars && lines.length > 0) break;
    lines.push(entry);
    used += entry.length + 1;
  }
  return lines.join("\n");
}

function parseDeepSeekSearchResponse(json) {
  const raw = Array.isArray(json?.results) ? json.results : [];
  const sorted = raw
    .filter((r) => r && typeof r === "object" && (r.summary || r.snippet || r.title))
    .sort((a, b) => (Number(b.rerank_score) || 0) - (Number(a.rerank_score) || 0));

  const items = sorted.slice(0, 6).map((r) => ({
    title: String(r.title || "").replace(/\s+/g, " ").trim().slice(0, 80),
    url: /^https?:\/\//i.test(String(r.url || "")) ? String(r.url).trim().slice(0, 260) : "",
    site: String(r.site_name || "").replace(/\s+/g, " ").trim().slice(0, 32),
    date: String(r.date || "").trim().slice(0, 20),
    snippet: String(r.snippet || "").replace(/\s+/g, " ").trim().slice(0, 220),
    summary: String(r.summary || r.snippet || "").replace(/\s+/g, " ").trim().slice(0, 480),
    score: Number(r.rerank_score) || 0,
  }));

  return {
    items,
    contextText: formatSearchContext(items),
    sources: items
      .filter((x) => x.title)
      .slice(0, 5)
      .map((x) => ({ title: x.title, ...(x.url ? { url: x.url } : {}), ...(x.site ? { site: x.site } : {}) })),
  };
}

async function searchWebFacts(query, opts = {}) {
  const apiKey = opts.apiKey || getDeepSeekKey();
  const q = String(query || "").replace(/\s+/g, " ").trim().slice(0, 128);
  if (!apiKey || !q) {
    return { items: [], contextText: "", sources: [] };
  }
  const base = opts.baseUrl || getDeepSeekBase();
  const count = Math.max(2, Math.min(10, Number(opts.count) || 6));

  const res = await fetch(`${base}/v1/tools/search`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query: q,
      count,
      ori_question: q,
      need_content: false,
    }),
    signal: AbortSignal.timeout(opts.timeoutMs || 12_000),
  });

  if (!res.ok) {
    const errTxt = await res.text().catch(() => "");
    throw new Error(`DeepSeek Search HTTP ${res.status}: ${errTxt.slice(0, 160)}`);
  }
  const json = await res.json();
  return parseDeepSeekSearchResponse(json);
}

module.exports = {
  hasDeepSeekSearchKey,
  parseDeepSeekSearchResponse,
  formatSearchContext,
  searchWebFacts,
};
