"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const fssync = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const MOTION_SCHEMA = require("../motion-schema");
const EDGE_TTS = require("../edge-tts");

test("edge-tts Sec-MS-GEC v2 令牌签名格式与确定性校验", () => {
  const token = EDGE_TTS.generateSecMsGecV2(1700000000);
  assert.match(token, /^[0-9A-F]{16}-[0-9A-F]{64}$/);
  // 同一 5 分钟窗口内结果恒定
  assert.equal(token, EDGE_TTS.generateSecMsGecV2(1700000099));
});

test("线上静态 HTML 页面内联脚本无语法错误", () => {
  for (const file of ["watch.html", "search.html", "knowledge.html"]) {
    const html = fssync.readFileSync(path.resolve(__dirname, "..", file), "utf8");
    const blocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
    assert.ok(blocks.length > 0, `${file} 应包含内联脚本`);
    blocks.forEach((m, idx) => {
      assert.doesNotThrow(() => new vm.Script(m[1], { filename: `${file}#${idx}` }));
    });
  }
});

test("motion-schema 自动为缺省或碰撞的 flow-graph 节点防重叠排版并错开平行边", () => {
  const { scene } = MOTION_SCHEMA.validateMotionScene(
    {
      id: "s2",
      template: "flow-graph",
      kicker: "02 · 机制",
      title: "双向握手流程",
      props: {
        nodes: [
          { id: "c", label: "客户端", x: 500, y: 500 },
          { id: "s", label: "服务端", x: 520, y: 500 }, // 故意重叠
        ],
        edges: [
          { id: "e1", from: "c", to: "s", label: "SYN" },
          { id: "e2", from: "s", to: "c", label: "SYN+ACK" },
          { id: "e3", from: "c", to: "s", label: "ACK" },
        ],
      },
      beats: [
        { id: "b1", narration: "大家好，今天我们来学习三次握手。", action: {} },
        { id: "b2", narration: "客户端发送 SYN 报文并携带初始序列号 x。", action: { drawEdge: "e1", pulseNodes: ["c", "unknown"] } },
      ],
    },
    1,
  );

  assert.equal(scene.template, "flow-graph");
  // 自动排版后两节点水平拉开，不再重叠
  assert.ok(Math.abs(scene.props.nodes[0].x - scene.props.nodes[1].x) > 800);
  // 平行 3 条边自动分配互不相同的 curveOffset
  const offsets = new Set(scene.props.edges.map((e) => e.curveOffset));
  assert.equal(offsets.size, 3);
  // 过滤开场套话，保留真实讲解句，且非白名单节点从 pulseNodes 剔除
  assert.equal(scene.beats.length, 1);
  assert.deepEqual(scene.beats[0].action.pulseNodes, ["c"]);
});

test("motion-schema 钳制 code-trace 越界行号与非法模板回退", () => {
  const { scene } = MOTION_SCHEMA.validateMotionScene(
    {
      template: "code-trace",
      title: "双指针分区",
      props: {
        language: "python",
        code: "a = 1\nb = 2\nreturn a + b",
      },
      beats: [
        { narration: "将前两行初始化后求和返回。", action: { focusLines: [0, 99] } },
      ],
    },
    2,
  );
  assert.deepEqual(scene.beats[0].action.focusLines, [1, 3]);

  const fallback = MOTION_SCHEMA.validateMotionScene({ template: "evil-script", title: "测试" }, 0);
  assert.equal(fallback.scene.template, "title-hero");
});

test("motion-schema 校验并归一化 formula-derive 公式步骤、符号与矩阵维度", () => {
  const { scene } = MOTION_SCHEMA.validateMotionScene(
    {
      template: "formula-derive",
      title: "缩放点积注意力推导",
      props: {
        steps: [
          { label: "打分", latex: "$$S = Q K^{\\top}$$" },
          { label: "缩放", latex: "$\\tilde{S} = \\frac{Q K^{\\top}}{\\sqrt{d_k}}$" },
        ],
        symbols: [
          { sym: "$\\sqrt{d_k}$", name: "缩放因子", meaning: "稳定点积方差" },
        ],
        matrix: {
          title: "注意力矩阵",
          rowLabels: ["词A", "词B"],
          colLabels: ["词A", "词B"],
          values: [
            [0.81234, 0.18766],
            [0.25, 0.75],
          ],
        },
      },
      beats: [
        { narration: "先计算查询与键的点积相似度矩阵。", action: { revealSteps: 1, focusStep: 0, focusSymbol: 0 } },
        { narration: "再除以根号 d_k 并观察注意力权重矩阵分布。", action: { revealSteps: 9, focusStep: 9, showMatrix: true, focusMatrixRow: 9 } },
      ],
    },
    2,
  );
  assert.equal(scene.template, "formula-derive");
  // 自动剥离包裹的 $ / $$ 符号
  assert.equal(scene.props.steps[0].latex, "S = Q K^{\\top}");
  assert.equal(scene.props.symbols[0].sym, "\\sqrt{d_k}");
  assert.equal(scene.props.matrix.values[0][0], 0.812);
  // 越界索引被安全钳制到有效区间
  assert.equal(scene.beats[1].action.revealSteps, 2);
  assert.equal(scene.beats[1].action.focusStep, 1);
  assert.equal(scene.beats[1].action.focusMatrixRow, 1);
});

test("parseMp3DurationMs 精确解析 MPEG-1 Layer III 音频帧时长", () => {
  // 构造 10 个合法的 MPEG-1 Layer III 128kbps 44.1kHz 无填充帧（每帧 417 字节，每帧 1152/44100 ≈ 26.122ms）
  const frameLen = 417;
  const frameCount = 10;
  const buf = Buffer.alloc(frameLen * frameCount, 0);
  for (let i = 0; i < frameCount; i++) {
    const off = i * frameLen;
    buf[off] = 0xff;
    buf[off + 1] = 0xfb; // MPEG-1, Layer III, no CRC
    buf[off + 2] = 0x90; // 128 kbps (idx=9), 44100 Hz (idx=0), padding=0
    buf[off + 3] = 0x00;
  }
  const ms = MOTION_SCHEMA.parseMp3DurationMs(buf);
  assert.equal(ms, Math.round((10 * 1152 / 44100) * 1000));
});

test("parseVttWordTimings 正确将 Edge-TTS WebVTT 转为词级归一化时间戳", () => {
  const vtt = [
    "WEBVTT",
    "",
    "00:00:00.100 --> 00:00:01.100",
    "TCP 握手",
    "",
    "00:00:01.100 --> 00:00:02.000",
    "建立连接",
  ].join("\n");
  const timings = MOTION_SCHEMA.parseVttWordTimings(vtt, 2000);
  assert.ok(timings.length >= 4);
  assert.equal(timings[0].text, "TCP");
  assert.ok(timings[0].startRatio >= 0 && timings[0].startRatio < 0.1);
  assert.ok(timings[timings.length - 1].endRatio <= 1);
});

test("fixAndMeasureWav 修正 DeepSeek 流式 WAV 占位头并精确计算时长", () => {
  // 24kHz, 16-bit mono PCM => byteRate = 48000 bytes/sec, 2 秒数据 = 96000 字节
  const pcmLen = 96000;
  const raw = Buffer.alloc(44 + pcmLen, 0);
  raw.write("RIFF", 0, "ascii");
  raw.writeUInt32LE(0xffffffff, 4); // 流式占位长度
  raw.write("WAVE", 8, "ascii");
  raw.write("fmt ", 12, "ascii");
  raw.writeUInt32LE(16, 16);
  raw.writeUInt16LE(1, 20); // PCM
  raw.writeUInt16LE(1, 22); // mono
  raw.writeUInt32LE(24000, 24);
  raw.writeUInt32LE(48000, 28); // byteRate
  raw.writeUInt16LE(2, 32);
  raw.writeUInt16LE(16, 34);
  raw.write("data", 36, "ascii");
  raw.writeUInt32LE(0xffffffff, 40); // 流式占位 data 长度

  const { buf, durationMs } = MOTION_SCHEMA.fixAndMeasureWav(raw);
  assert.equal(durationMs, 2000);
  assert.equal(buf.readUInt32LE(4), 44 + pcmLen - 8);
  assert.equal(buf.readUInt32LE(40), pcmLen);
});

test("POST /api/v1/motion/generate 创建 format:3 任务并可由 status 查询", async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "ai-edu-motion-test-"));
  const prevData = process.env.APP_DATA_DIR;
  const prevStorage = process.env.APP_STORAGE_DIR;
  const prevDs = process.env.DEEPSEEK_API_KEY;
  const prevArk = process.env.ARK_API_KEY;

  process.env.APP_DATA_DIR = path.join(tempRoot, "data");
  process.env.APP_STORAGE_DIR = path.join(tempRoot, "storage");

  delete require.cache[require.resolve("../server")];
  const app = require("../server");
  // 在 server.js 加载完 .env 之后清空密钥，确保单元测试离线可控、不消耗真实额度
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.ARK_API_KEY;
  await app.store.init();
  await new Promise((resolve) => app.server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${app.server.address().port}`;

  try {
    const genRes = await fetch(`${baseUrl}/api/v1/motion/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "哈希表冲突解决", style: "深色科技" }),
    });
    assert.equal(genRes.status, 201);
    const genJson = await genRes.json();
    assert.equal(genJson.data.format, 3);
    assert.ok(genJson.data.task_id);

    // 等后台异步任务落盘终态（因已清空密钥会立即进入 failed），避免测试退出后残留异步写盘
    let statusJson = null;
    for (let i = 0; i < 20; i++) {
      const statusRes = await fetch(
        `${baseUrl}/api/v1/video/status?task_id=${encodeURIComponent(genJson.data.task_id)}`,
      );
      assert.equal(statusRes.status, 200);
      statusJson = await statusRes.json();
      if (statusJson.data.status === "failed" || statusJson.data.status === "slides_ready") break;
      await new Promise((r) => setTimeout(r, 40));
    }
    assert.equal(statusJson.data.format, 3);
    assert.equal(statusJson.data.query, "哈希表冲突解决");
    assert.equal(statusJson.data.status, "failed");
  } finally {
    await new Promise((resolve) => app.server.close(resolve));
    if (prevData === undefined) delete process.env.APP_DATA_DIR; else process.env.APP_DATA_DIR = prevData;
    if (prevStorage === undefined) delete process.env.APP_STORAGE_DIR; else process.env.APP_STORAGE_DIR = prevStorage;
    if (prevDs !== undefined) process.env.DEEPSEEK_API_KEY = prevDs;
    if (prevArk !== undefined) process.env.ARK_API_KEY = prevArk;
    delete require.cache[require.resolve("../server")];
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});
