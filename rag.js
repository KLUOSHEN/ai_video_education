'use strict';
/**
 * rag.js — 检索增强生成(RAG)模块(零第三方 npm 依赖)
 *
 * 职责:
 *   1. 文档切片: 将讲义/教材等长文本按段落切分为定长、带重叠的 chunk
 *   2. 向量化:   本地字符一/二元组归一化向量(零外部依赖、离线/高并发即时检索)
 *   3. 检索:     对用户提问做相同向量化, 余弦相似度取 Top-K 片段
 *   4. 持久化:   文档与向量索引落盘到 data/rag-index.json + data/rag-index.vectors.bin
 *
 * 端点配套见 server.js 中 /knowledge/* 路由（问答生成由 DeepSeek-V4.1-Flash 驱动）。
 */
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const LOCAL_DIM = 256;
const CHUNK_SIZE = 400; // 目标每个 chunk 字符数
const CHUNK_OVERLAP = 40; // chunk 之间重叠字符数

/* ───────────────────────── 持久化 ───────────────────────── */

function serializeVectors(vectors) {
  let size = 4;
  for (const v of vectors) size += 4 + v.length * 4;
  const buf = Buffer.alloc(size);
  buf.writeUInt32LE(vectors.length, 0);
  let off = 4;
  for (const v of vectors) {
    buf.writeUInt32LE(v.length, off);
    off += 4;
    for (let i = 0; i < v.length; i++) {
      buf.writeFloatLE(v[i], off);
      off += 4;
    }
  }
  return buf;
}

function parseVectors(buf) {
  if (!buf || buf.length < 4) return [];
  if (buf.subarray(0, 28).toString('utf8').startsWith('version https://git-lfs')) return [];
  const n = buf.readUInt32LE(0);
  if (n > 200000) return [];
  const vectors = new Array(n);
  let off = 4;
  for (let i = 0; i < n; i++) {
    if (off + 4 > buf.length) return [];
    const dim = buf.readUInt32LE(off);
    off += 4;
    if (dim > 8192 || off + dim * 4 > buf.length) return [];
    const v = new Float32Array(dim);
    for (let j = 0; j < dim; j++) {
      v[j] = buf.readFloatLE(off);
      off += 4;
    }
    vectors[i] = v;
  }
  return vectors;
}

class RagIndex {
  constructor(file) {
    this.file = file;
    this.vecFile = file.replace(/\.json$/, '.vectors.bin');
    this.data = { documents: [], chunks: [] };
    this.vectors = []; // Float32Array[]，与 chunks 顺序一一对应(vIndex)
    this.writeQueue = Promise.resolve();
  }
  async init() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    try {
      const raw = await fs.readFile(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      this.data = {
        documents: Array.isArray(parsed.documents) ? parsed.documents : [],
        chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
      };
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      await this.persist();
      return;
    }
    try {
      const vbuf = await fs.readFile(this.vecFile);
      this.vectors = parseVectors(vbuf);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      this.vectors = this.data.chunks.map((c) =>
        c.embedding
          ? Float32Array.from(toDense(c.embedding, c.embedding.dim))
          : null,
      );
      if (this.vectors.every((v) => v)) {
        this.data.chunks.forEach((c, i) => {
          c.vIndex = i;
          delete c.embedding;
        });
        await this.persist();
      } else {
        this.vectors = [];
      }
    }
    // 若磁盘旧索引缺失、损坏或维度与当前本地向量不一致，自动平滑重建，确保余弦检索准确
    if (this.data.chunks.length && (this.vectors.length !== this.data.chunks.length || this.vectors[0]?.length !== LOCAL_DIM)) {
      this.vectors = this.data.chunks.map((c, i) => {
        c.vIndex = i;
        return Float32Array.from(localEmbed(c.text));
      });
      await this.persist();
    }
  }
  persist() {
    this.writeQueue = this.writeQueue.then(() =>
      Promise.all([
        fs.writeFile(this.file, JSON.stringify(this.data), 'utf8'),
        fs.writeFile(this.vecFile, serializeVectors(this.vectors)),
      ]),
    );
    return this.writeQueue;
  }
}

/* ───────────────────────── 切片 ───────────────────────── */

function chunkText(text) {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return [];
  const sentences = clean
    .split(/(?<=[。！？；!?;])|(?<=\n)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const chunks = [];
  let buf = '';
  for (const s of sentences) {
    if (s.length > CHUNK_SIZE) {
      if (buf) { chunks.push(buf); buf = ''; }
      for (let i = 0; i < s.length; i += CHUNK_SIZE - CHUNK_OVERLAP) {
        chunks.push(s.slice(i, i + CHUNK_SIZE));
      }
      continue;
    }
    if ((buf + s).length > CHUNK_SIZE) {
      chunks.push(buf);
      buf = s;
    } else {
      buf += s;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

/* ───────────────────────── 本地向量化 ───────────────────────── */

function localEmbed(text) {
  const vec = new Array(LOCAL_DIM).fill(0);
  const s = String(text || '').toLowerCase();
  const grams = [];
  for (let i = 0; i < s.length; i++) grams.push(s[i]);
  for (let i = 0; i + 1 < s.length; i++) grams.push(s.slice(i, i + 2));
  for (const g of grams) {
    const h = crypto.createHash('sha1').update(g).digest()[0] % LOCAL_DIM;
    vec[h] += 1;
  }
  let norm = 0;
  for (let i = 0; i < LOCAL_DIM; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < LOCAL_DIM; i++) vec[i] /= norm;
  return vec;
}

async function embedTexts(texts) {
  return texts.map(localEmbed);
}

/* ───────────────────────── 检索 ───────────────────────── */

function cosine(a, b) {
  const len = Math.max(a.length, b.length);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < len; i++) {
    const av = i < a.length ? a[i] : 0;
    const bv = i < b.length ? b[i] : 0;
    dot += av * bv;
    na += av * av;
    nb += bv * bv;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

function toDense(sparse, dim) {
  const d = dim || 0;
  const arr = new Array(d).fill(0);
  const vals = (sparse && sparse.values) || {};
  Object.keys(vals).forEach((k) => {
    const idx = Math.min(Number(k), d - 1);
    if (idx >= 0) arr[idx] = vals[k];
  });
  return arr;
}

/* ───────────────────────── 文档管理 ───────────────────────── */

async function ingest(index, title, text, meta = {}) {
  const chunks = chunkText(text);
  if (!chunks.length)
    throw Object.assign(new Error('文档内容为空，无法入库'), { status: 422 });
  const vectors = await embedTexts(chunks);
  const doc = {
    id: crypto.randomUUID(),
    title: String(title || '未命名知识').slice(0, 128),
    category: String(meta.category || '').slice(0, 32),
    sourceType: String(meta.sourceType || '').slice(0, 32),
    sourceLoc: String(meta.sourceLoc || '').slice(0, 64),
    chunkCount: chunks.length,
    charCount: String(text).length,
    createdAt: new Date().toISOString(),
  };
  const newChunks = [];
  for (let i = 0; i < chunks.length; i++) {
    const vec = Float32Array.from(vectors[i]);
    const vIndex = index.vectors.length;
    index.vectors.push(vec);
    newChunks.push({
      id: crypto.randomUUID(),
      docId: doc.id,
      docTitle: doc.title,
      category: doc.category,
      sourceType: doc.sourceType,
      sourceLoc: doc.sourceLoc,
      index: i,
      text: chunks[i],
      vIndex,
    });
  }
  index.data.documents.push(doc);
  index.data.chunks.push(...newChunks);
  await index.persist();
  return doc;
}

async function removeDoc(index, id) {
  const before = index.data.documents.length;
  index.data.documents = index.data.documents.filter((d) => d.id !== id);
  const kept = index.data.chunks.filter((c) => c.docId !== id);
  const keptVectors = kept.map((c) => index.vectors[c.vIndex]);
  kept.forEach((c, i) => { c.vIndex = i; });
  index.data.chunks = kept;
  index.vectors = keptVectors;
  if (index.data.documents.length === before) return false;
  await index.persist();
  return true;
}

async function retrieveAsync(index, query, topK = 4) {
  const vec = (await embedTexts([String(query || '')]))[0];
  const qvec = Float32Array.from(vec);
  const scored = index.data.chunks.map((c) => {
    const cvec = index.vectors[c.vIndex];
    return {
      chunk: c,
      score: cvec ? cosine(qvec, cvec) : 0,
    };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

module.exports = {
  RagIndex,
  chunkText,
  embedTexts,
  localEmbed,
  retrieveAsync,
  ingest,
  removeDoc,
};
