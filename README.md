# 栈知映（AI Video Education）

面向 **幼儿园（3–6 岁）与小学（6–12 岁）少儿启蒙与学科学习** 的纯代码多风格 AI 教学动画生成平台。输入任意语文、数学或英语知识点，**25–35 秒即可自动联网查证、分科编排 5 幕动画分镜、匹配 1,100+ 本地矢量卡通素材、合成免费微软神经网络人声与逐词卡拉 OK 字幕，并在浏览器端一键导出 720p/1080p 真 `.mp4` 视频**。

> 核心架构亮点：后端采用**零外部运行时依赖的 Node.js 20/24 单体服务**（`server.js`），前端采用 **Next.js 16 静态导出 + React 19 + Remotion 4 + WebCodecs**；视频渲染与 MP4 编码完全在用户浏览器端完成，**服务端无需 GPU，低配轻量服务器/容器即可流畅部署**。

---

## 核心特性

### 1. 语 / 数 / 英 3 科独立导演流水线 × 15 套少儿视觉风格
打破“所有学科套用同一模板只换背景”的局限，三大主科各自拥有独立的 5 幕教学弧线、专属动态教具组件与配色材质：

| 学科 | 视觉风格（各 5 套） | 专属动态教具组件 | 配音与教学特色 |
|---|---|---|---|
| **📖 语文** | 古风绘卷 `gufeng`、水墨纸本 `ink-paper`、青花瓷韵 `qinghua`、敦煌壁画 `dunhuang`、工笔长卷 `scroll` | `poem-recite`（古诗逐句点亮 + **田字格拼音识字**）、`story-picture`（东方绘本入画）、`scroll-quote`（竖排宣纸原典） | 默认古筝 BGM + 晓晓亲切女声；**前后端双保险强制开启人声配音与逐词字幕**，边听边认字 |
| **🔢 数学** | 像素闯关 `pixel`、田园农场 `farm`、RPG 冒险 `rpg`、卡牌对战 `cards`、象形统计 `isotype` | `visual-counter`（卡通动物/水果/恐龙逐个跳出，支持**抬腿 / 分组 / 划掉 / 拆分**动画）、`math-lab`（动态天平 / 跳格数轴 / 分步算式） | 默认 8-bit / 欢快木琴 BGM + 云希活力少年声；告别枯燥背公式 |
| **🔤 英语** | 黏土卡哇伊 `clay`、综艺花字 `variety`、英语手账 `journal`、孟菲斯波普 `memphis`、彩笔手绘 `sketch` | `phonics-blend`（**自然拼读音素积木碰撞拼合** + 音标 + 例句跟读）、`story-picture`、`dilemma`（听音选词闯关） | 中英双语混配：遇到英文单词/跟读拍**自动切换免费微软英语童声 `en-US-AnaNeural`** 慢速清晰领读 |

> 同时向下兼容 6 套经典科技/纪实风格与 `自由导演 Canvas`、`信息图纪录片`、`动漫双人小剧场` 等进阶制作模式。

### 2. 3 层自成长视觉资产 RAG（Visual Asset RAG）
彻底告别纯文字卡片与高成本 AI 生图延迟：
- **Layer 0 · 32+ 学科动画矢量精灵**（`components/motion/StorySprites.tsx`）：支持 `chicken`/`rabbit` 抬腿动画、`straw-boat` 飞箭插船、`zhuge` 摇扇等程序化动态演出。
- **Layer 1 · 1,087 张统一画风 OpenMoji 中英双语矢量库**（`scripts/sync-openmoji-bank.mjs`）：一键同步 OpenMoji v17.0.0（CC-BY-SA-4.0）少儿安全彩色 SVG 并注入 Unicode CLDR 官方中文词库（仅占 3.37 MB），支持「恐龙 / 梨 / 西瓜 / 长颈鹿 / 火箭 / 望远镜」等中英文毫秒检索，自动挂载到绘本与数学计数卡片；顶部工坊支持点击 **「🖼️ 本地矢量库」** 实时检索预览。
- **Layer 2 · 开源图库按需抓取与本地自成长缓存**（`visual-asset-rag.js`）：相关性过滤抓取 Wikimedia Commons 公开图并落盘同源 `/storage/visual-bank/`（导出 MP4 零 CORS 报错）。
- **Layer 3 · Qwen-Image 3.0 可选兜底**：开启生图且前两层未提供主图时兜底绘制，生成后自动回流注册到本地 RAG 索引供后续零成本复用。

### 3. 8 步低成本实时生成与导出流水线

```text
[1] /motion-stage 选择「学段(幼儿园/小学) + 科目(语/数/英) + 画风」并输入知识点
      ↓  POST /api/v1/motion/generate
[2] DeepSeek 实时联网查证（web-search.js → /v1/tools/search），抓回权威史料/原诗防编造
      ↓
[3] DeepSeek-V4.1-Flash 规划分科 5 幕大纲（静态规则全进字节不变 system，最大化命中硬盘前缀缓存）
      ↓
[4] 首幕预热缓存 + 第 2~5 幕并发生成详细分镜（共享上下文前置，单条生成成本约 ¥0.025–0.04）
      ↓
[5] 3 层 Visual Asset RAG 自动补齐矢量精灵、OpenMoji 双语矢量图与可选 Qwen-Image 3.0 兜底插画
      ↓
[6] 零依赖纯 Node 微软 Edge-TTS v2（¥0）并发合成逐拍人声 + WordBoundary 词级时间戳，音画毫秒对齐
      ↓
[7] Remotion 30fps 浏览器实时合成播放（15 套动态背景 + 逐词卡拉 OK 字幕 + 平滑压音 BGM + 13 种程序化音效 + 0.75x~3x 倍速）
      ↓
[8] 浏览器 @remotion/web-renderer（WebCodecs H.264 + AAC）一键导出 720p/1080p 真 .mp4 并校验落盘 exports/
```

---

## 目录结构

```text
.
├─ server.js                         # 零依赖 Node.js 主服务（API 路由、静态托管、健康探针 vibe-6.0）
├─ motion-schema.js                  # format: 3 分科导演 Prompt、Schema 白名单归一化、MP3/VTT 解析
├─ visual-asset-rag.js               # 3 层自成长视觉资产 RAG 检索与开源图抓取引擎
├─ edge-tts.js                       # 纯 Node 免费微软 Edge-TTS v2（Sec-MS-GEC v2 + 词级时间戳 + 英语童声）
├─ web-search.js                     # DeepSeek /v1/tools/search 实时联网查证模块
├─ qwen-image.js                     # 阿里云百炼 qwen-image-3.0 可选风格配图兜底
├─ canvas-sandbox.js                 # 自由导演 Canvas 2D 安全沙箱与 VM 预演校验
├─ assets/visual-bank/manifest.json  # 32+ 学科动画精灵种子语义索引
├─ components/motion/                # Remotion 动画舞台、15 套画风库、32 个精灵、BGM/SFX 与 MP4 导出组件
├─ app/motion-stage/                 # Next.js 少儿动画工坊主入口（/motion-stage）
├─ scripts/sync-openmoji-bank.mjs    # 一键同步 1,087 张 OpenMoji 中英双语矢量卡通图库脚本
├─ storage/                          # 运行时生成的音频、缓存图与本地 OpenMoji 矢量库（不入 Git）
├─ exports/                          # 浏览器一键导出的 .mp4 视频落盘目录（不入 Git）
├─ data/                             # RAG 索引与本地 JSON 持久化（store.json）
├─ tests/                            # 34 项自动化单元与集成回归测试
└─ Dockerfile                        # 多阶段容器构建文件（Next.js 静态导出 + Node.js 运行时）
```

---

## 本地快速启动

需要 **Node.js >= 20**。

### Windows (PowerShell)

```powershell
npm.cmd ci
Copy-Item .env.example .env
# 在 .env 中填入 DEEPSEEK_API_KEY（可选填 QWEN_API_KEY 开启生图兜底）

npm.cmd run assets:sync   # 一键拉取 1,087 张统一画风 OpenMoji 中英矢量图（仅 ~3.4 MB）
npm.cmd run build         # 构建 Next.js 静态导出产物到 out/
npm.cmd start             # 启动服务（默认 http://localhost:3000）
```

### macOS / Linux

```bash
npm ci
cp .env.example .env
npm run assets:sync
npm run build
npm start
```

启动后浏览器访问：
- **少儿动画工坊（核心入口）**：`http://localhost:3000/motion-stage`（内置《草船借箭》《鸡兔同笼》《水果启蒙》《商鞅立木》精选示范，开箱即播）
- **首页 / 搜索页**：`http://localhost:3000/`、`http://localhost:3000/search.html`

---

## 核心 API 速览

| 接口 | 方法 | 说明 |
|---|---|---|
| `/api/v1/health` | `GET` | 服务健康探针与引擎能力（`engineVersion: "vibe-6.0"`） |
| `/api/v1/motion/generate` | `POST` | 创建少儿语/数/英分科动画生成任务（异步分阶段推进） |
| `/api/v1/video/status?task_id=...` | `GET` | 轮询任务进度、分镜 JSON、缓存命中率与预估成本 |
| `/api/v1/motion/history` | `GET` | 查询最近生成的动画课程历史记录 |
| `/api/v1/motion/export` | `POST` | 校验并保存浏览器端 WebCodecs 导出的 `.mp4` 至 `exports/` |
| `/api/v1/assets/stats` | `GET` | 查询本地视觉资产库规模（精灵数 + OpenMoji 矢量数 + 缓存图数） |
| `/api/v1/assets/search?q=...` | `GET` | 中英双语检索本地视觉资产库 |

详细接口与部署说明可参考 [API 文档](docs/API.md) 与 [部署指南](docs/DEPLOYMENT.md)。

---

## 测试与上线前检查

```powershell
npm.cmd test                       # 34 项后端、Schema、视觉 RAG 与语音回归测试
npm.cmd run build                  # Next.js 16 + TypeScript 静态构建检查
npm.cmd run smoke                  # 端到端页面、静态资源与安全隔离冒烟测试
npm.cmd run check:deploy -- --strict
```

---

## 开源许可与素材致谢

- 本项目源码采用 **Apache-2.0 License** 开源。
- 本地矢量卡通素材库由 [OpenMoji](https://openmoji.org/)（**CC BY-SA 4.0**）与 [Unicode CLDR](https://cldr.unicode.org/) 中文词库提供支持。
- 视觉风格体系受开源项目 `vibe-knowledge` 启发并面向 K12 少儿语数英学科进行原创重构。
