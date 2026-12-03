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

test("motion-schema 严格校验 visual-callout SVG 路径白名单、防 XSS 图片链接与 focusBox 钳制", () => {
  const { scene } = MOTION_SCHEMA.validateMotionScene(
    {
      template: "visual-callout",
      title: "梯度下降损失曲面",
      props: {
        imageUrl: "javascript:alert(1)",
        elements: [
          { id: "ok-path", type: "path", stage: 1, d: "M 120 150 Q 640 600 1160 150", tone: "primary" },
          { id: "bad-path", type: "path", stage: 1, d: "M 0 0\"><script>alert(1)</script>", tone: "danger" },
          { id: "box1", type: "rect", stage: 2, x: 9999, y: -50, w: 300, h: 120, label: "越界框" },
        ],
        movers: [
          { id: "ball", shape: "dot", waypoints: [[150, 180], [640, 520]], label: "参数点" },
        ],
      },
      beats: [
        {
          narration: "观察参数点沿损失曲线逐步滑向谷底极小值。",
          action: {
            revealStage: 2,
            highlightIds: ["ok-path", "nonexistent"],
            activeMovers: ["ball", "evil"],
            focusBox: { x: 1100, y: 500, w: 999, h: 999, label: "谷底" },
          },
        },
      ],
    },
    1,
  );
  assert.equal(scene.template, "visual-callout");
  // 非法 javascript: 协议图片链接必须被丢弃
  assert.equal(scene.props.imageUrl, undefined);
  // 恶意 SVG path d 被过滤，仅保留合法路径与矩形
  assert.equal(scene.props.elements.some((e) => e.id === "bad-path"), false);
  assert.equal(scene.props.elements.some((e) => e.id === "ok-path"), true);
  // 越界 rect 坐标与 focusBox 自动钳制在 1280x680 安全画布内
  const rect = scene.props.elements.find((e) => e.id === "box1");
  assert.ok(rect.x + rect.w <= 1280 && rect.y >= 10);
  const fb = scene.beats[0].action.focusBox;
  assert.ok(fb.x + fb.w <= 1280 && fb.y + fb.h <= 680);
  assert.deepEqual(scene.beats[0].action.highlightIds, ["ok-path"]);
  assert.deepEqual(scene.beats[0].action.activeMovers, ["ball"]);
});

test("motion-schema 校验 anime-theater 双角色台词、情绪、特效与黑板数据结构", () => {
  const { scene } = MOTION_SCHEMA.validateMotionScene(
    {
      template: "anime-theater",
      title: "小栈与动态规划",
      props: {
        backdrop: "invalid-scene",
        imageUrl: "javascript:evil()",
        senpaiName: "小映学姐",
        kohaiName: "小栈学弟",
      },
      beats: [
        {
          narration: "学姐，为什么直接递归会超时爆炸啊？",
          action: {
            speaker: "kohai",
            kohaiEmotion: "shocked",
            senpaiEmotion: "happy",
            mangaFx: "speedlines",
            sfx: "whoosh",
            board: { kind: "formula", title: "状态转移", latex: "$$dp[i] = dp[i-1] + dp[i-2]$$" },
          },
        },
        {
          narration: "因为同一个子问题被反复算了几百万次呀，拿张表记下来就行！",
          action: { speaker: "senpai", senpaiEmotion: "proud", kohaiEmotion: "eureka", mangaFx: "sparkle", sfx: "ding" },
        },
      ],
    },
    0,
  );
  assert.equal(scene.template, "anime-theater");
  assert.equal(scene.props.backdrop, "classroom");
  assert.equal(scene.props.imageUrl, undefined);
  assert.equal(scene.beats[0].speaker, "kohai");
  assert.equal(scene.beats[1].speaker, "senpai");
  assert.equal(scene.beats[0].action.board.latex, "dp[i] = dp[i-1] + dp[i-2]");
  assert.equal(scene.beats[0].action.sfx, "whoosh");
  assert.equal(scene.beats[1].action.mangaFx, "sparkle");
});

test("motion-schema 校验 cinematic 电影感知识大赏（树/对比/标题/BGM/音效/XSS过滤）", () => {
  const { lesson } = MOTION_SCHEMA.validateMotionLesson(
    {
      category: "概率论",
      bgm: { mood: "mystery", volume: 0.35 },
      scenes: [
        {
          template: "cinematic",
          title: "帕斯卡与费马",
          props: {
            era: "1654",
            place: "巴黎 ⇄ 图卢兹",
            imageUrl: "javascript:alert(1)",
            imagePrompt: "暗金古书与羽毛笔光影",
            visual: {
              kind: "tree",
              nodes: [
                { id: "r", label: "50:20" },
                { id: "a", label: "甲赢", parent: "r", accent: "gold" },
                { id: "b", label: "乙赢", parent: "r", accent: "red" },
              ],
            },
          },
          beats: [
            {
              narration: "概率论，就诞生在这些信里。",
              action: { reveal: 3, path: ["r", "b", "missing-id"], emphasis: ["概率论"], sfx: "shimmer" },
            },
          ],
        },
        {
          template: "cinematic",
          title: "运气的形状",
          props: {
            imageUrl: "/storage/images/mi-test.png",
            visual: {
              kind: "title",
              title: "运气的形状",
              latin: "DE FORMA FORTUNAE",
              tagline: "人类如何把偶然写进数学",
              references: ["帕斯卡与费马通信 1654"],
            },
          },
          beats: [{ narration: "" }],
        },
      ],
    },
    { query: "运气的形状", styleMode: "cinematic" },
  );
  assert.equal(lesson.styleMode, "cinematic");
  assert.deepEqual(lesson.bgm, { mood: "mystery", volume: 0.35 });
  assert.equal(lesson.scenes.length, 2);
  assert.equal(lesson.scenes[0].props.imageUrl, undefined);
  assert.equal(lesson.scenes[0].props.imagePrompt, "暗金古书与羽毛笔光影");
  assert.deepEqual(lesson.scenes[0].beats[0].action.path, ["r", "b"]);
  assert.deepEqual(lesson.scenes[0].beats[0].action.emphasis, ["概率论"]);
  assert.equal(lesson.scenes[0].beats[0].action.sfx, "shimmer");
  assert.equal(lesson.scenes[1].props.imageUrl, "/storage/images/mi-test.png");
  assert.equal(lesson.scenes[1].props.visual.kind, "title");
  assert.equal(lesson.scenes[1].beats[0].action.sfx, "chime");
  assert.ok(lesson.scenes[1].beats[0].durationFrames >= 120);

  const outline = MOTION_SCHEMA.buildMotionOutlinePrompt("黑洞熵", "", "", "cinematic");
  assert.ok(outline.system.includes("visualKind") && outline.system.includes("bgm"));
  const scPrompt = MOTION_SCHEMA.buildMotionScenePrompt(
    { kicker: "01 · 序幕", title: "事件视界", template: "cinematic", visualKind: "hook", needImage: true, goal: "抛出黑洞信息悖论" },
    0,
    6,
    { query: "黑洞熵", persona: "", kbContext: "" },
  );
  assert.ok(scPrompt.system.includes("imagePrompt") && scPrompt.user.includes("hook"));
});

test("qwen-image 响应解析、Endpoint 组装与暗金电影提示词封装正确", () => {
  const QWEN_IMAGE = require("../qwen-image");
  const parsed = QWEN_IMAGE.parseQwenImageResponse({
    output: {
      choices: [{ message: { content: [{ image: "data:image/png;base64,iVBORw0KGgo=" }] } }],
    },
    usage: { output_width: 1664, output_height: 928 },
    request_id: "req-qwen-1",
  });
  assert.equal(parsed.width, 1664);
  assert.equal(parsed.height, 928);
  assert.ok(parsed.imageVal.startsWith("data:image/png;base64,"));
  const prompt = QWEN_IMAGE.buildCinematicImagePrompt("漆黑桌面上的象牙色骰子");
  assert.ok(prompt.includes("象牙色骰子") && prompt.includes("严格禁止画面中出现任何文字"));
  const inkPrompt = QWEN_IMAGE.buildCinematicImagePrompt("孤舟独钓寒江雪", "ink-paper");
  assert.ok(inkPrompt.includes("宣纸") && inkPrompt.includes("孤舟独钓寒江雪"));
  const pixelPrompt = QWEN_IMAGE.buildCinematicImagePrompt("骑士面对迷宫岔路", "pixel");
  assert.ok(pixelPrompt.includes("16-bit") && pixelPrompt.includes("骑士面对迷宫岔路"));
});

test("motion-schema 支持 Vibe 8 套风格、hero-art/balance/kinetic 母版、sources 与多曲风 BGM", () => {
  const { lesson } = MOTION_SCHEMA.validateMotionLesson(
    {
      category: "西方哲学",
      vibeStyle: "ink-paper",
      bgm: { mood: "guzheng", volume: 0.34 },
      scenes: [
        {
          template: "cinematic",
          title: "孤岛隐喻",
          props: {
            imagePrompt: "烟雨孤舟",
            visual: {
              kind: "hero-art",
              headline: "孤岛与荒原",
              tag: "EXHIBIT 01",
              callouts: [{ x: 99, y: 2, label: "焦点A", detail: "自动钳制安全坐标" }],
            },
          },
          beats: [{ narration: "当灯塔熄灭。", action: { sfx: "coin" } }],
        },
        {
          template: "cinematic",
          title: "失衡天平",
          props: {
            visual: {
              kind: "balance",
              left: { label: "消极虚无", value: "耗竭" },
              right: { label: "积极重估", value: "创造" },
              fulcrum: "自由的支点",
            },
          },
          beats: [
            { narration: "起初倾斜。", action: { tilt: -2.5 } },
            { narration: "随后翻转。", action: { tilt: 0.9, sfx: "glitch" } },
          ],
        },
        {
          template: "cinematic",
          title: "三句破局",
          props: {
            visual: {
              kind: "kinetic",
              lines: [
                { text: "没有预设剧本", highlight: "预设剧本", accent: "red" },
                { text: "恰恰是绝对自由", highlight: "绝对自由", accent: "gold" },
              ],
            },
          },
          beats: [{ narration: "没有预设，就是自由。", action: { reveal: 2 } }],
        },
      ],
    },
    { query: "虚无主义", styleMode: "cinematic", sources: [{ title: "尼采《快乐的科学》", url: "https://example.com/n" }] },
  );
  assert.equal(lesson.vibeStyle, "ink-paper");
  assert.equal(lesson.bgm.mood, "guzheng");
  assert.equal(lesson.sources.length, 1);
  assert.equal(lesson.scenes[0].props.visual.kind, "hero-art");
  assert.ok(lesson.scenes[0].props.visual.callouts[0].x <= 86 && lesson.scenes[0].props.visual.callouts[0].y >= 18);
  assert.equal(lesson.scenes[0].beats[0].action.sfx, "coin");
  assert.equal(lesson.scenes[1].beats[0].action.tilt, -1);
  assert.equal(lesson.scenes[1].beats[1].action.sfx, "glitch");
  assert.equal(lesson.scenes[2].props.visual.kind, "kinetic");
});

test("web-search 解析 DeepSeek /v1/tools/search 响应并按相关性排序拼装事实上下文", () => {
  const WEB_SEARCH = require("../web-search");
  const parsed = WEB_SEARCH.parseDeepSeekSearchResponse({
    results: [
      { title: "次要条目", url: "https://a.example/2", site_name: "Wiki", date: "2020", summary: "次要内容", rerank_score: 0.9 },
      { title: "核心史料", url: "https://a.example/1", site_name: "Stanford", date: "2024", summary: "尼采在1882年提出核心论述", rerank_score: 2.3 },
    ],
  });
  assert.equal(parsed.items[0].title, "核心史料");
  assert.equal(parsed.sources.length, 2);
  assert.ok(parsed.contextText.includes("尼采在1882年提出核心论述"));
});

test("canvas-sandbox 校验定制 Canvas 代码安全闸门、VM 预演与绘制密度统计", () => {
  const SANDBOX = require("../canvas-sandbox");
  const good = `\`\`\`javascript
  const { W, H, t, palette } = state;
  fx.particles(ctx, 20, 7, t, { color: palette.accent });
  for (let i = 0; i < 12; i++) {
    fx.glowCircle(ctx, 300 + i * 110, H * 0.45 + Math.sin(t * 6 + i) * 60, 26, palette.accent, 0.25);
  }
  fx.glowText(ctx, "自由的重塑", W / 2, 320, { size: 54, color: palette.ink, glow: true });
  \`\`\``;
  const rOk = SANDBOX.validateCanvasCode(good, { beatCount: 3, minDrawCalls: 10 });
  assert.equal(rOk.ok, true);
  assert.ok(rOk.drawCalls >= 10);

  // 危险全局对象必须被拦截
  const rBad = SANDBOX.validateCanvasCode("fetch('https://evil.com'); ctx.fillRect(0,0,10,10);");
  assert.equal(rBad.ok, false);
  assert.ok(rBad.error.includes("安全校验未通过"));

  // 运行时抛错必须被 VM 试演捕获
  const rErr = SANDBOX.validateCanvasCode("const a = undefinedVar + 1; ctx.fillRect(0,0,a,a);");
  assert.equal(rErr.ok, false);

  // 空画布（绘制过少）必须被拦下触发重试
  const rEmpty = SANDBOX.validateCanvasCode("const x = state.t * 100; ctx.fillRect(x, 10, 20, 20);", { minDrawCalls: 10 });
  assert.equal(rEmpty.ok, false);

  // motion-schema 支持 custom-canvas 与 director 模式提示词
  const { lesson } = MOTION_SCHEMA.validateMotionLesson(
    {
      styleMode: "director",
      vibeStyle: "obsidian-gold",
      scenes: [
        {
          template: "custom-canvas",
          title: "高塔崩塌",
          props: { era: "序幕", code: rOk.code, imageUrl: "javascript:bad()" },
          beats: [{ narration: "所有标准都是别人写好的剧本。", action: { emphasis: ["剧本"], sfx: "boom" } }],
        },
      ],
    },
    { query: "虚无主义", styleMode: "director" },
  );
  assert.equal(lesson.styleMode, "director");
  assert.equal(lesson.scenes[0].template, "custom-canvas");
  assert.equal(lesson.scenes[0].props.imageUrl, undefined);
  assert.equal(lesson.scenes[0].beats[0].action.sfx, "boom");
  const bp = MOTION_SCHEMA.buildDirectorBlueprintPrompt("虚无主义", "", "", { vibeStyle: "auto" });
  assert.ok(bp.system.includes("visualBlueprint") && bp.system.includes("绝对禁止教科书开场"));

  // 回归测试：浏览器同款 strict 模式 new Function 绝不可因 eval/arguments 参数名报错
  const browserFn = new Function(
    "ctx", "state", "fx", "window", "document", "globalThis", "self", "fetch",
    "XMLHttpRequest", "WebSocket", "localStorage", "sessionStorage", "location", "navigator", "Function",
    `"use strict";\n${rOk.code}`,
  );
  assert.equal(typeof browserFn, "function");
});

test("motion-schema 校验 story-stage（《商鞅立木》同款剪影世界 + 9种叙事卡片 + 文献脚标）", () => {
  const { lesson } = MOTION_SCHEMA.validateMotionLesson(
    {
      category: "历史博弈",
      bgm: { mood: "mystery" },
      scenes: [
        {
          template: "story-stage",
          title: "五十金，你搬不搬？",
          props: { world: "gate-crowd", chapterTag: "01 钩子", propLabel: "三丈≈7米" },
          beats: [
            {
              narration: "一根木头从南门搬到北门，赏十金，没人动。",
              action: {
                citation: "《史记·商君列传》",
                storyCard: { kind: "counter-stamp", kicker: "赏金", number: "10 金", stamp: "没人动" },
              },
            },
            {
              narration: "换成你站在人群里，搬不搬？",
              action: {
                blurBg: true,
                storyCard: {
                  kind: "dilemma",
                  question: "五十金摆在眼前，你搬不搬？",
                  leftBtn: { label: "搬", sub: "拿走五十金" },
                  rightBtn: { label: "不搬", sub: "怕是骗局" },
                },
              },
            },
          ],
        },
      ],
    },
    { query: "商鞅立木", styleMode: "story" },
  );
  assert.equal(lesson.styleMode, "story");
  assert.equal(lesson.scenes[0].template, "story-stage");
  assert.equal(lesson.scenes[0].props.world, "gate-crowd");
  assert.equal(lesson.scenes[0].beats[0].action.storyCard.kind, "counter-stamp");
  assert.equal(lesson.scenes[0].beats[0].action.citation, "《史记·商君列传》");
  assert.equal(lesson.scenes[0].beats[1].action.storyCard.kind, "dilemma");
  const stOutline = MOTION_SCHEMA.buildMotionOutlinePrompt("商鞅立木", "", "", "story");
  assert.ok(stOutline.system.includes("story-stage") && stOutline.system.includes("gate-crowd"));

  // 验证 DeepSeek 上下文缓存前缀优化：同片不同幕必须共享完全一致的 system 与长公共 user 前缀
  const ctx = {
    query: "商鞅立木",
    vibeStyle: "obsidian-gold",
    webContext: "《史记·商君列传》记载秦孝公三年商鞅变法立木为信，以明不欺，赏五十金。",
    kbContext: "战国变法史料",
    outlineSummary: "第1幕：钩子\n第2幕：新法\n第3幕：冷启动",
  };
  const p0 = MOTION_SCHEMA.buildMotionScenePrompt(
    { template: "story-stage", world: "gate-crowd", kicker: "01", title: "五十金", goal: "抛出悬念" },
    0,
    5,
    ctx,
  );
  const p1 = MOTION_SCHEMA.buildMotionScenePrompt(
    { template: "story-stage", world: "hall-pillars", kicker: "02", title: "新法", goal: "拆解条文" },
    1,
    5,
    ctx,
  );
  assert.equal(p0.system, p1.system);
  assert.ok(p0.system.length > 600);
  let commonPrefixLen = 0;
  while (commonPrefixLen < p0.user.length && p0.user[commonPrefixLen] === p1.user[commonPrefixLen]) commonPrefixLen++;
  assert.ok(commonPrefixLen / p0.user.length > 0.55, `shared prefix ratio too low: ${commonPrefixLen}/${p0.user.length}`);

  // 少儿 K12 语数英 3 科 × 15 风格分组校验
  assert.equal(MOTION_SCHEMA.SUBJECT_STYLES.chinese.length, 5);
  assert.equal(MOTION_SCHEMA.SUBJECT_STYLES.math.length, 5);
  assert.equal(MOTION_SCHEMA.SUBJECT_STYLES.english.length, 5);
  const { lesson: mathLesson } = MOTION_SCHEMA.validateMotionLesson(
    { category: "小学数学", vibeStyle: "rpg", scenes: [{ template: "story-stage", title: "鸡兔同笼", props: { world: "cosmos-grid" }, beats: [{ narration: "全体兔兔抬起两条腿！" }] }] },
    { query: "鸡兔同笼", styleMode: "story", subject: "math", grade: "primary" },
  );
  assert.equal(mathLesson.subject, "math");
  assert.equal(mathLesson.grade, "primary");
  assert.equal(mathLesson.vibeStyle, "rpg");
  assert.equal(mathLesson.bgm.mood, "chiptune");
  const enOutline = MOTION_SCHEMA.buildMotionOutlinePrompt("Apple 水果单词", "", "", "story", { subject: "english", grade: "kindergarten" });
  assert.ok(enOutline.user.includes("幼儿园") && enOutline.user.includes("英语"));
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
  const prevExports = process.env.APP_EXPORTS_DIR;
  const prevDs = process.env.DEEPSEEK_API_KEY;
  const prevArk = process.env.ARK_API_KEY;

  process.env.APP_DATA_DIR = path.join(tempRoot, "data");
  process.env.APP_STORAGE_DIR = path.join(tempRoot, "storage");
  process.env.APP_EXPORTS_DIR = path.join(tempRoot, "exports");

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

    // 测试 MP4 导出落盘到专用 exports 目录（含路径穿越清洗与非 MP4 拒绝）
    const fakeMp4 = Buffer.alloc(64, 0);
    fakeMp4.writeUInt32BE(24, 0);
    fakeMp4.write("ftypisom", 4, "ascii");
    const expRes = await fetch(`${baseUrl}/api/v1/motion/export?filename=${encodeURIComponent("../../商鞅立木-720p.mp4")}`, {
      method: "POST",
      headers: { "Content-Type": "video/mp4" },
      body: fakeMp4,
    });
    assert.equal(expRes.status, 201);
    const expJson = await expRes.json();
    assert.ok(expJson.data.filename.includes("商鞅立木-720p") && expJson.data.filename.endsWith(".mp4"));
    assert.ok(!expJson.data.filename.includes(".."));
    const savedBuf = await fs.readFile(expJson.data.absolutePath);
    assert.equal(savedBuf.length, 64);

    const badExp = await fetch(`${baseUrl}/api/v1/motion/export?filename=bad.mp4`, {
      method: "POST",
      headers: { "Content-Type": "video/mp4" },
      body: Buffer.from("not-an-mp4-file-at-all-123456789012345"),
    });
    assert.equal(badExp.status, 400);

    // 验证 /health 版本号与视觉素材库 API
    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.engineVersion, "vibe-6.0");
    assert.equal(healthJson.capabilities.visualAssetRag, true);

    const statsRes = await fetch(`${baseUrl}/api/v1/assets/stats`);
    assert.equal(statsRes.status, 200);
    const statsJson = await statsRes.json();
    assert.ok(statsJson.data.seedSprites >= 30);

    const searchAssetRes = await fetch(`${baseUrl}/api/v1/assets/search?q=${encodeURIComponent("小鸡")}`);
    assert.equal(searchAssetRes.status, 200);
    const searchAssetJson = await searchAssetRes.json();
    assert.ok(searchAssetJson.data.items.some((it) => it.sprite === "chicken"));

    // 验证 K12 学科分类、图文解答与自动分科动画生成
    const clsMathRes = await fetch(`${baseUrl}/api/v1/k12/classify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "12加8等于多少" }),
    });
    assert.equal(clsMathRes.status, 200);
    const clsMathJson = await clsMathRes.json();
    assert.equal(clsMathJson.data.subject, "math");

    const qaRes = await fetch(`${baseUrl}/api/v1/qa/illustrated`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "孔融让梨讲了什么道理" }),
    });
    assert.equal(qaRes.status, 200);
    const qaJson = await qaRes.json();
    assert.equal(qaJson.data.classification.subject, "chinese");
    assert.ok(qaJson.data.answer.directAnswer.length > 0);
    assert.equal(qaJson.data.answer.steps.length, 3);
    assert.ok(Array.isArray(qaJson.data.answer.miniQuiz.options));

    const autoMotionRes = await fetch(`${baseUrl}/api/v1/motion/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "鸡兔同笼10个头28条腿", subject: "auto" }),
    });
    assert.equal(autoMotionRes.status, 201);
    const autoMotionJson = await autoMotionRes.json();
    assert.equal(autoMotionJson.data.subject, "math");
    assert.equal(autoMotionJson.data.voice, "zh-CN-YunxiNeural");
    for (let i = 0; i < 20; i++) {
      const stRes = await fetch(`${baseUrl}/api/v1/video/status?task_id=${encodeURIComponent(autoMotionJson.data.task_id)}`);
      const stJson = await stRes.json();
      if (stJson.data.status === "failed" || stJson.data.status === "slides_ready") break;
      await new Promise((r) => setTimeout(r, 40));
    }

    // 验证 DELETE /api/v1/motion/history 真正删除服务端记录
    const delOneRes = await fetch(`${baseUrl}/api/v1/motion/history?task_id=${encodeURIComponent(genJson.data.task_id)}`, {
      method: "DELETE",
    });
    assert.equal(delOneRes.status, 200);
    const delOneJson = await delOneRes.json();
    assert.equal(delOneJson.data.deleted, 1);

    const delAllRes = await fetch(`${baseUrl}/api/v1/motion/history?all=1`, { method: "DELETE" });
    assert.equal(delAllRes.status, 200);
  } finally {
    await new Promise((resolve) => app.server.close(resolve));
    if (prevData === undefined) delete process.env.APP_DATA_DIR; else process.env.APP_DATA_DIR = prevData;
    if (prevStorage === undefined) delete process.env.APP_STORAGE_DIR; else process.env.APP_STORAGE_DIR = prevStorage;
    if (prevExports === undefined) delete process.env.APP_EXPORTS_DIR; else process.env.APP_EXPORTS_DIR = prevExports;
    if (prevDs !== undefined) process.env.DEEPSEEK_API_KEY = prevDs;
    if (prevArk !== undefined) process.env.ARK_API_KEY = prevArk;
    delete require.cache[require.resolve("../server")];
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("分科专属导演 Prompt 差异化 + 5种新视觉组件归一化 + 3层视觉素材 RAG 与英语童声", async () => {
  const VISUAL_RAG = require("../visual-asset-rag");

  // 1. 语/数/英 3 科 system prompt 明显分化，同科内 system 字节一致且 user 共享高比例前缀
  const zhOut = MOTION_SCHEMA.buildMotionOutlinePrompt("草船借箭", "", "", "story", { subject: "chinese", grade: "primary" });
  const mathOut = MOTION_SCHEMA.buildMotionOutlinePrompt("鸡兔同笼", "", "", "story", { subject: "math", grade: "primary" });
  const enOut = MOTION_SCHEMA.buildMotionOutlinePrompt("Apple 苹果", "", "", "story", { subject: "english", grade: "kindergarten" });
  assert.notEqual(zhOut.system, mathOut.system);
  assert.notEqual(mathOut.system, enOut.system);
  assert.ok(zhOut.system.includes("poem-recite") || zhOut.system.includes("田字格"));
  assert.ok(mathOut.system.includes("visual-counter") && mathOut.system.includes("math-lab"));
  assert.ok(enOut.system.includes("phonics-blend") && enOut.system.includes("speakLang"));

  const mathCtx = {
    query: "鸡兔同笼",
    subject: "math",
    grade: "primary",
    vibeStyle: "rpg",
    webContext: "鸡有2条腿，兔有4条腿，假设抬腿法可快速求解。",
    outlineSummary: "第1幕：点数\n第2幕：抬腿",
  };
  const m0 = MOTION_SCHEMA.buildMotionScenePrompt({ template: "story-stage", world: "cosmos-grid", kicker: "01", title: "数脑袋", goal: "点名" }, 0, 5, mathCtx);
  const m1 = MOTION_SCHEMA.buildMotionScenePrompt({ template: "story-stage", world: "cosmos-grid", kicker: "02", title: "抬前脚", goal: "假设法" }, 1, 5, mathCtx);
  assert.equal(m0.system, m1.system);
  assert.ok(m0.system.includes("visual-counter") && m0.system.includes("math-lab"));
  let shared = 0;
  while (shared < m0.user.length && m0.user[shared] === m1.user[shared]) shared++;
  assert.ok(shared / m0.user.length > 0.5);

  // 2. 5 种新 storyCard 与 speakLang 校验归一化（含数量钳制与 XSS URL 过滤）
  const { lesson } = MOTION_SCHEMA.validateMotionLesson(
    {
      subject: "english",
      grade: "kindergarten",
      vibeStyle: "clay",
      scenes: [
        {
          template: "story-stage",
          title: "多模态卡片测试",
          props: { world: "city-skyline", assetQuery: "cute apple cartoon" },
          beats: [
            {
              narration: "数一数小鸡和小兔！",
              action: {
                storyCard: {
                  kind: "visual-counter",
                  headline: "计数测试",
                  groups: [{ sprite: "chicken", label: "小鸡", count: 99 }],
                  actionEffect: "lift-legs",
                },
              },
            },
            {
              narration: "三步算出答案！",
              action: {
                storyCard: {
                  kind: "math-lab",
                  mode: "balance",
                  headline: "天平",
                  tilt: 5,
                  steps: [{ expr: "1+1=2", highlight: true }],
                },
              },
            },
            {
              narration: "认一认箭字！",
              action: {
                storyCard: {
                  kind: "poem-recite",
                  title: "草船借箭",
                  lines: ["第一句", "第二句"],
                  focusChar: { char: "箭", pinyin: "jiàn", meaning: "竹制羽箭" },
                  imageUrl: "javascript:alert(1)",
                },
              },
            },
            {
              narration: "Apple, I like red apples!",
              action: {
                speakLang: "en",
                storyCard: {
                  kind: "phonics-blend",
                  word: "Apple",
                  meaning: "苹果",
                  parts: ["A", "pp", "le"],
                  sprite: "apple",
                },
              },
            },
            {
              narration: "故事场景展示",
              action: {
                storyCard: {
                  kind: "story-picture",
                  headline: "草船出发",
                  sprite: "straw-boat",
                  sceneAction: "sail-arrows",
                  imageUrl: "/storage/visual-bank/test.png",
                },
              },
            },
          ],
        },
      ],
    },
    { query: "多模态测试", styleMode: "story", subject: "english", grade: "kindergarten" },
  );
  const beats = lesson.scenes[0].beats;
  assert.equal(beats[0].action.storyCard.groups[0].count, 10);
  assert.equal(beats[0].action.storyCard.actionEffect, "lift-legs");
  assert.equal(beats[1].action.storyCard.tilt, 1);
  assert.equal(beats[2].action.storyCard.imageUrl, undefined);
  assert.equal(beats[2].action.storyCard.focusChar.char, "箭");
  assert.equal(beats[3].action.speakLang, "en");
  assert.equal(beats[3].action.storyCard.kind, "phonics-blend");
  assert.equal(beats[4].action.storyCard.imageUrl, "/storage/visual-bank/test.png");

  // 3. 视觉素材 RAG 离线匹配、自成长索引与课节补全
  assert.ok(["chicken", "rabbit"].includes(VISUAL_RAG.matchBestSprite("鸡兔同笼")));
  assert.equal(VISUAL_RAG.matchBestSprite("草船借箭"), "straw-boat");
  assert.equal(VISUAL_RAG.matchBestSprite("Apple 红苹果"), "apple");

  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), "ai-edu-vrag-"));
  try {
    await VISUAL_RAG.registerGeneratedAsset({
      storageDir: tmpStorage,
      query: "Three Kingdoms straw boat mist",
      fileRelPath: "visual-bank/demo-boat.png",
      subject: "chinese",
      style: "ink-paper",
    });
    const hits = VISUAL_RAG.searchLocalAssets("straw boat", { storageDir: tmpStorage, onlyWithImage: true });
    assert.equal(hits[0].url, "/storage/visual-bank/demo-boat.png");

    const mockLesson = {
      subject: "chinese",
      vibeStyle: "ink-paper",
      topic: "草船借箭",
      scenes: [
        {
          props: { world: "gate-crowd" },
          beats: [
            {
              narration: "大雾草船",
              action: {
                storyCard: {
                  kind: "story-picture",
                  headline: "大雾草船",
                  assetQuery: "straw boat",
                },
              },
            },
          ],
        },
      ],
    };
    const ragStats = await VISUAL_RAG.resolveLessonVisualAssets(mockLesson, {
      storageDir: tmpStorage,
      enableWebFetch: false,
    });
    assert.equal(mockLesson.scenes[0].beats[0].action.storyCard.sprite, "straw-boat");
    assert.equal(mockLesson.scenes[0].beats[0].action.storyCard.imageUrl, "/storage/visual-bank/demo-boat.png");
    assert.equal(ragStats.localHits, 1);
  } finally {
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }

  // 4. Wikimedia 相关性过滤回归（拦截无关现代画作，保留精准主题插画）
  assert.equal(
    VISUAL_RAG.isWikimediaCandidateRelevant(
      "ancient chinese courtyard pear tree children",
      "Jose Escada, S Jeronimo 1978.jpg",
      "",
    ),
    false,
  );
  assert.equal(
    VISUAL_RAG.isWikimediaCandidateRelevant(
      "pear tree illustration",
      "Pear_tree_botanical_illustration.png",
      "",
    ),
    true,
  );

  // 5. 免费英语童声已在 EDGE_VOICES 白名单中
  assert.ok(EDGE_TTS.EDGE_VOICES.includes("en-US-AnaNeural"));

  // 6. OpenMoji 矢量库索引加载、中文同义词检索与 visual-counter 矢量自动挂载
  const tmpOm = await fs.mkdtemp(path.join(os.tmpdir(), "ai-edu-om-"));
  try {
    await fs.mkdir(path.join(tmpOm, "visual-bank"), { recursive: true });
    await fs.writeFile(
      path.join(tmpOm, "visual-bank", "openmoji-index.json"),
      JSON.stringify([
        {
          id: "om-1f996",
          hex: "1F996",
          title: "T-Rex",
          zhTitle: "霸王龙",
          url: "/storage/visual-bank/openmoji/1F996.svg",
          source: "openmoji-vector",
          category: "animals-nature",
          subject: "math",
          styleTags: ["clay", "farm"],
          keywords: ["霸王龙", "t-rex", "dinosaur"],
        },
        {
          id: "om-1f349",
          hex: "1F349",
          title: "watermelon",
          zhTitle: "西瓜",
          url: "/storage/visual-bank/openmoji/1F349.svg",
          source: "openmoji-vector",
          category: "food-drink",
          subject: "math",
          styleTags: ["clay", "farm"],
          keywords: ["西瓜", "watermelon", "fruit"],
        },
      ]),
      "utf8",
    );
    const omStats = VISUAL_RAG.getAssetBankStats(tmpOm);
    assert.equal(omStats.vectorBankCount, 2);
    assert.ok(omStats.totalSearchable >= 34);

    const dinoHits = VISUAL_RAG.searchLocalAssets("恐龙", { storageDir: tmpOm, onlyWithImage: true });
    assert.equal(dinoHits[0].url, "/storage/visual-bank/openmoji/1F996.svg");

    const mathDinoLesson = {
      subject: "math",
      vibeStyle: "farm",
      topic: "恐龙分西瓜",
      scenes: [
        {
          props: { world: "cosmos-grid" },
          beats: [
            {
              narration: "3 只小恐龙分 6 个西瓜！",
              action: {
                storyCard: {
                  kind: "visual-counter",
                  headline: "恐龙分西瓜",
                  groups: [
                    { sprite: "dinosaur", label: "小恐龙", count: 3 },
                    { sprite: "watermelon", label: "大西瓜", count: 6 },
                  ],
                  actionEffect: "group",
                },
              },
            },
          ],
        },
      ],
    };
    await VISUAL_RAG.resolveLessonVisualAssets(mathDinoLesson, { storageDir: tmpOm, enableWebFetch: false });
    const grps = mathDinoLesson.scenes[0].beats[0].action.storyCard.groups;
    assert.equal(grps[0].imageUrl, "/storage/visual-bank/openmoji/1F996.svg");
    assert.equal(grps[1].imageUrl, "/storage/visual-bank/openmoji/1F349.svg");
  } finally {
    await fs.rm(tmpOm, { recursive: true, force: true });
  }

  // 7. 第二梯队：quiz-countdown 3-2-1 互动倒计时卡、storybookArt 标志与三科分镜 Prompt 校验
  const { lesson: quizLesson } = MOTION_SCHEMA.validateMotionLesson(
    {
      subject: "math",
      grade: "primary",
      vibeStyle: "rpg",
      scenes: [
        {
          template: "story-stage",
          title: "互动倒计时测试",
          props: { world: "cosmos-grid", storybookArt: true, imageUrl: "/storage/images/hero.png" },
          beats: [
            {
              narration: "小朋友猜一猜！",
              action: {
                storyCard: {
                  kind: "quiz-countdown",
                  question: "6 ÷ 2 等于几？",
                  options: ["3", "4"],
                  answerIndex: 99,
                  answerExplain: "二三得六！",
                },
              },
            },
          ],
        },
      ],
    },
    { query: "互动测试", styleMode: "story", subject: "math", grade: "primary" },
  );
  assert.equal(quizLesson.scenes[0].props.storybookArt, true);
  const qCard = quizLesson.scenes[0].beats[0].action.storyCard;
  assert.equal(qCard.kind, "quiz-countdown");
  assert.equal(qCard.answerIndex, 1);
  assert.equal(qCard.countdownSec, 3);
  for (const sub of ["chinese", "math", "english"]) {
    const sp = MOTION_SCHEMA.buildMotionScenePrompt(
      { template: "story-stage", world: "gate-crowd", kicker: "02", title: "测试", goal: "互动" },
      1,
      5,
      { query: "测试", subject: sub, grade: "primary", vibeStyle: "gufeng" },
    );
    assert.ok(sp.system.includes("quiz-countdown"), `${sub} scene system should include quiz-countdown`);
  }
});

test("k12-classifier 自动识别语文/数学/英语与幼儿园/小学学段，并支持低置信度 LLM 消歧", async () => {
  const K12 = require("../k12-classifier");

  // 数学（含 cm 单位不误判为英语）
  assert.equal(K12.classifyK12ByRules("3+5等于几").subject, "math");
  assert.equal(K12.classifyK12ByRules("3cm + 5cm 等于多少").subject, "math");
  assert.equal(K12.classifyK12ByRules("三角形内角和是多少度").subject, "math");
  assert.equal(K12.classifyK12ByRules("鸡兔同笼10个头28条腿").subject, "math");

  // 英语
  assert.equal(K12.classifyK12ByRules("自然拼读 C-A-T").subject, "english");
  assert.equal(K12.classifyK12ByRules("怎么用英文说苹果").subject, "english");
  assert.equal(K12.classifyK12ByRules("There be 句型怎么用").subject, "english");

  // 语文与幼儿园学段
  assert.equal(K12.classifyK12ByRules("《静夜思》里李白为什么想家").subject, "chinese");
  assert.equal(K12.classifyK12ByRules("孔融让梨的道理").subject, "chinese");
  const kgRes = K12.classifyK12ByRules("幼儿园小朋友学《咏鹅》");
  assert.equal(kgRes.subject, "chinese");
  assert.equal(kgRes.grade, "kindergarten");

  // 高置信度不触发 LLM；低置信度调用 LLM 消歧
  let llmCalls = 0;
  const highSkip = await K12.classifyK12Smart("鸡兔同笼怎么算", {
    callDeepSeek: async () => {
      llmCalls++;
      return "{}";
    },
  });
  assert.equal(highSkip.subject, "math");
  assert.equal(llmCalls, 0);

  const lowSmart = await K12.classifyK12Smart("天空为什么是蓝色的", {
    callDeepSeek: async () => {
      llmCalls++;
      return JSON.stringify({
        subject: "chinese",
        grade: "kindergarten",
        recommendedStyle: "dunhuang",
        reason: "儿童科普启蒙故事",
      });
    },
  });
  assert.equal(llmCalls, 1);
  assert.equal(lowSmart.source, "llm");
  assert.equal(lowSmart.recommendedStyle, "dunhuang");
  assert.equal(lowSmart.grade, "kindergarten");
});
