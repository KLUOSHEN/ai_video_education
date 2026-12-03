export type MotionThemeId = "dark-tech" | "fresh-edu" | "minimal-white";

export type MotionTemplateId =
  | "title-hero"
  | "flow-graph"
  | "code-trace"
  | "compare-cards"
  | "formula-derive"
  | "visual-callout"
  | "anime-theater"
  | "cinematic"
  | "custom-canvas"
  | "story-stage";

/** 少儿学段与语数英学科分类 */
export type K12Grade = "kindergarten" | "primary";
export type K12Subject = "chinese" | "math" | "english";

/** 课程整体风格：爆款故事片 / Pro自由导演 / Vibe多风格 / 动漫双人小剧场 / 极客科技 */
export type MotionStyleMode = "story" | "director" | "cinematic" | "anime" | "tech";
export type VibeStyleId =
  // 语文 · 东方美学（5套）
  | "gufeng"
  | "ink-paper"
  | "qinghua"
  | "dunhuang"
  | "scroll"
  // 数学 · 游戏闯关与趣味图解（5套）
  | "pixel"
  | "farm"
  | "rpg"
  | "cards"
  | "isotype"
  // 英语 · 明亮流行与手绘启蒙（5套）
  | "clay"
  | "variety"
  | "journal"
  | "memphis"
  | "sketch"
  // 经典保留风格（兼容已有历史课程）
  | "obsidian-gold"
  | "blueprint"
  | "chalkboard"
  | "neon-cyber"
  | "editorial"
  | "investigation";
export type BgmMood = "mystery" | "wonder" | "tension" | "calm" | "guzheng" | "synthwave" | "chiptune" | "playful";

export interface LessonBgm {
  mood: BgmMood;
  /** 0..1 base volume (default 0.34) */
  volume?: number;
}

export interface CameraTarget {
  /** Normalized offset from stage center in px (1920x1080 space) */
  x: number;
  y: number;
  scale: number;
}

export interface WordTiming {
  text: string;
  /** Relative [0..1] start progress inside this beat */
  startRatio: number;
  /** Relative [0..1] end progress inside this beat */
  endRatio: number;
}

export interface ArrayPointer {
  index: number;
  label: string;
  color?: string;
}

export interface ArrayVisualState {
  values: number[];
  pivotIndex?: number;
  pointers?: ArrayPointer[];
  swapped?: [number, number];
  sortedIndices?: number[];
  caption?: string;
}

export interface VariableItem {
  name: string;
  value: string;
  changed?: boolean;
  hint?: string;
}

export interface BeatAction {
  /** Continuous camera target (interpolated smoothly across beats) */
  camera?: CameraTarget;
  /** title-hero: number of tags/highlights revealed up to this beat */
  revealCount?: number;
  /** title-hero: highlight a specific tag index */
  focusTag?: number;
  /** flow-graph: node ids visible so far (empty/omitted = all) */
  visibleNodes?: string[];
  /** flow-graph: edges already drawn before this beat */
  completedEdges?: string[];
  /** flow-graph: edge currently drawing with stroke-dashoffset + flying packet */
  drawEdge?: string;
  /** flow-graph: glowing packet label flying along drawEdge */
  packetLabel?: string;
  /** flow-graph: node ids pulsing in this beat */
  pulseNodes?: string[];
  /** flow-graph: dynamic status badge overrides on nodes */
  nodeBadges?: Record<string, string>;
  /** flow-graph: floating insight banner inside the canvas */
  annotation?: string;
  /** code-trace: 1-based inclusive line range to spotlight */
  focusLines?: [number, number];
  /** code-trace: variable snapshot on right panel */
  variables?: VariableItem[];
  /** code-trace: optional live array/partition visualizer */
  arrayState?: ArrayVisualState;
  /** code-trace: teacher callout bubble */
  callout?: string;
  /** compare-cards: how many cards revealed */
  revealCards?: number;
  /** compare-cards: which card index is focused (-1 or null = overview) */
  focusCard?: number | null;
  /** compare-cards: trigger animated metric bars */
  animateChart?: boolean;
  /** compare-cards: highlight specific bar index */
  highlightBar?: number | null;
  /** formula-derive: how many derivation steps revealed */
  revealSteps?: number;
  /** formula-derive: active derivation step index (0-based) */
  focusStep?: number | null;
  /** formula-derive: active symbol card index (0-based) */
  focusSymbol?: number | null;
  /** formula-derive: animate numeric matrix / attention heatmap */
  showMatrix?: boolean;
  /** formula-derive: spotlight a specific row in the matrix (0-based) */
  focusMatrixRow?: number | null;
  /** formula-derive: intuitive 1-line takeaway banner */
  intuition?: string;
  /** visual-callout: reveal elements with stage <= revealStage */
  revealStage?: number;
  /** visual-callout: element ids to glow/pulse in this beat */
  highlightIds?: string[];
  /** visual-callout: mover ids animating along waypoints in this beat */
  activeMovers?: string[];
  /** visual-callout: spotlight zoom-pan box in 1280x680 canvas coordinates */
  focusBox?: VisualFocusBox | null;
  /** visual-callout: right-panel callout card content */
  calloutCard?: VisualCalloutNote;
  /** anime-theater: active speaker role */
  speaker?: AnimeSpeaker;
  /** anime-theater: senpai & kohai emotions for this beat */
  senpaiEmotion?: AnimeEmotion;
  kohaiEmotion?: AnimeEmotion;
  /** anime-theater: screen-wide manga FX */
  mangaFx?: AnimeMangaFx;
  /** anime-theater: sound effect triggered on beat start */
  sfx?: AnimeSfxType;
  /** anime-theater: center chalkboard/stage visual payload */
  board?: AnimeBoardPayload | null;
  /** cinematic: how many visual items revealed up to this beat */
  reveal?: number;
  /** cinematic: highlighted item index (0-based) or null */
  focus?: number | null;
  /** cinematic: tree node ids on the highlighted path */
  path?: string[];
  /** cinematic: words in the caption painted gold */
  emphasis?: string[];
  /** cinematic balance visual: beam tilt -1 (left heavy) .. 0 .. 1 (right heavy) */
  tilt?: number;
  /** story-stage: beat-level visual stage overlay (changes every 2-3s!) */
  storyCard?: StoryBeatVisual | null;
  /** story-stage: blur silhouette backdrop during this beat */
  blurBg?: boolean;
  /** story-stage: tiny scholarly source footnote printed right below subtitle */
  citation?: string;
  /** story-stage / english: hint TTS voice language for this beat */
  speakLang?: "zh" | "en";
}

export interface MotionBeat {
  id: string;
  narration: string;
  durationFrames: number;
  /** Optional speaker role for dual-voice TTS (senpai=female, kohai=male) */
  speaker?: AnimeSpeaker;
  /** Optional audio URL from Edge-TTS / DeepSeek TTS */
  audio?: string;
  /** Optional word/phrase timing ratios for karaoke & lip-sync */
  wordTimings?: WordTiming[];
  action?: BeatAction;
}

export interface TitleHeroProps {
  badge?: string;
  headline: string;
  subheadline: string;
  mode?: "intro" | "summary";
  tags: Array<{ label: string; detail?: string; accent?: "primary" | "secondary" | "success" | "warn" }>;
  footerHint?: string;
}

export interface FlowNode {
  id: string;
  label: string;
  sub?: string;
  /** Position in 1920x1080 logical canvas */
  x: number;
  y: number;
  width?: number;
  height?: number;
  tone?: "primary" | "secondary" | "success" | "warn" | "neutral";
  initialBadge?: string;
}

export interface FlowEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  subLabel?: string;
  /** Vertical lane offset for parallel edges between same nodes */
  curveOffset?: number;
  tone?: "primary" | "secondary" | "success" | "warn";
}

export interface FlowGraphProps {
  nodes: FlowNode[];
  edges: FlowEdge[];
  canvasHint?: string;
}

export interface CodeTraceProps {
  language: string;
  filename: string;
  code: string;
  panelTitle?: string;
}

export interface CompareCardItem {
  tag: string;
  title: string;
  metric?: string;
  points: string[];
  tone?: "primary" | "secondary" | "success" | "warn" | "danger";
}

export interface CompareBarItem {
  label: string;
  value: number;
  maxValue: number;
  displayValue: string;
  tone?: "primary" | "secondary" | "success" | "warn" | "danger";
}

export interface CompareCardsProps {
  cards: CompareCardItem[];
  chartTitle?: string;
  bars?: CompareBarItem[];
  verdict?: string;
}

export interface FormulaStep {
  id: string;
  label: string;
  latex: string;
  note?: string;
  tone?: "primary" | "secondary" | "success" | "warn";
}

export interface FormulaSymbolItem {
  sym: string;
  name: string;
  meaning: string;
  tone?: "primary" | "secondary" | "success" | "warn";
}

export interface FormulaMatrixData {
  title: string;
  rowLabels: string[];
  colLabels: string[];
  values: number[][];
  caption?: string;
}

export interface FormulaDeriveProps {
  subtitle?: string;
  steps: FormulaStep[];
  symbols: FormulaSymbolItem[];
  matrix?: FormulaMatrixData | null;
}

export type VisualTone = "primary" | "secondary" | "success" | "warn" | "danger" | "neutral";

export interface VisualFocusBox {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  tone?: VisualTone;
}

export interface VisualCalloutNote {
  title: string;
  detail: string;
  metric?: string;
  tone?: VisualTone;
}

export type VisualElement =
  | {
      id: string;
      type: "grid";
      stage?: number;
      xLabel?: string;
      yLabel?: string;
      origin?: [number, number];
    }
  | {
      id: string;
      type: "rect";
      stage?: number;
      x: number;
      y: number;
      w: number;
      h: number;
      rx?: number;
      label?: string;
      subLabel?: string;
      tone?: VisualTone;
      dashed?: boolean;
      fillOpacity?: number;
    }
  | {
      id: string;
      type: "circle";
      stage?: number;
      cx: number;
      cy: number;
      r: number;
      label?: string;
      tone?: VisualTone;
      dashed?: boolean;
      fillOpacity?: number;
    }
  | {
      id: string;
      type: "line";
      stage?: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      label?: string;
      tone?: VisualTone;
      dashed?: boolean;
      arrow?: boolean;
      strokeWidth?: number;
    }
  | {
      id: string;
      type: "path";
      stage?: number;
      d: string;
      label?: string;
      labelPos?: [number, number];
      tone?: VisualTone;
      dashed?: boolean;
      arrow?: boolean;
      strokeWidth?: number;
      fillOpacity?: number;
    }
  | {
      id: string;
      type: "text";
      stage?: number;
      x: number;
      y: number;
      text: string;
      size?: number;
      tone?: VisualTone;
      align?: "start" | "middle" | "end";
    };

export interface VisualMover {
  id: string;
  shape: "dot" | "beam" | "box";
  waypoints: Array<[number, number]>;
  w?: number;
  h?: number;
  r?: number;
  label?: string;
  tone?: VisualTone;
  loop?: boolean;
}

export interface VisualLegendItem {
  label: string;
  detail: string;
  tone?: VisualTone;
}

export interface VisualCalloutProps {
  subtitle?: string;
  /** Optional realistic backdrop image URL (Mode B: Doubao image callout slot) */
  imageUrl?: string;
  /** Optional image prompt metadata reserved for on-demand Doubao image generation */
  imagePrompt?: string;
  showGrid?: boolean;
  elements: VisualElement[];
  movers?: VisualMover[];
  legend?: VisualLegendItem[];
}

export type AnimeSpeaker = "senpai" | "kohai";
export type AnimeEmotion = "happy" | "confused" | "shocked" | "thinking" | "eureka" | "proud";
export type AnimeBackdropId = "classroom" | "cyber-lab" | "star-observatory" | "meadow-sky";
export type AnimeMangaFx = "none" | "speedlines" | "sparkle" | "sweat";
export type SfxType =
  | "none"
  | "pop"
  | "ding"
  | "whoosh"
  | "boing"
  | "boom"
  | "riser"
  | "tick"
  | "chime"
  | "shimmer"
  | "paper"
  | "type"
  | "coin"
  | "glitch";
export type AnimeSfxType = SfxType;

// ── Vibe 知识大赏（cinematic 多风格引擎，16 种视觉母版）──
export type CinematicKind =
  | "hook"
  | "hero-art"
  | "balance"
  | "kinetic"
  | "timeline"
  | "compare"
  | "tree"
  | "bars"
  | "quote"
  | "list"
  | "flow"
  | "sequence"
  | "formula"
  | "code"
  | "bignumber"
  | "title";

export type CinematicObject = "cube" | "coin" | "orb" | "glyph";
export type CinematicAccent = "gold" | "red" | "cream";

export type CinematicVisual =
  | { kind: "hook"; object: CinematicObject; faces?: string[]; glyph?: string; label?: string }
  | {
      kind: "hero-art";
      headline: string;
      caption?: string;
      tag?: string;
      callouts?: Array<{ x: number; y: number; label: string; detail?: string }>;
    }
  | {
      kind: "balance";
      left: { label: string; value?: string; sub?: string };
      right: { label: string; value?: string; sub?: string };
      fulcrum?: string;
      initialTilt?: number;
    }
  | {
      kind: "kinetic";
      lines: Array<{ text: string; highlight?: string; accent?: CinematicAccent }>;
      kicker?: string;
    }
  | { kind: "timeline"; events: Array<{ year: string; label: string; sub?: string }> }
  | {
      kind: "compare";
      items: Array<{ label: string; value: string; sub?: string; accent?: CinematicAccent }>;
      verdict?: string;
    }
  | {
      kind: "tree";
      nodes: Array<{ id: string; label: string; parent?: string; accent?: CinematicAccent }>;
      note?: string;
    }
  | {
      kind: "bars";
      title?: string;
      bars: Array<{ label: string; value: number; display?: string }>;
      curve?: boolean;
      unit?: string;
    }
  | { kind: "quote"; text: string; author: string; keywords?: string[] }
  | { kind: "list"; items: Array<{ title: string; detail?: string }> }
  | { kind: "flow"; nodes: Array<{ label: string; sub?: string }> }
  | {
      kind: "sequence";
      actors: [string, string];
      messages: Array<{ from: 0 | 1; label: string; sub?: string }>;
    }
  | { kind: "formula"; latex: string; caption?: string; terms?: Array<{ tex: string; meaning: string }> }
  | { kind: "code"; language: string; code: string; note?: string }
  | { kind: "bignumber"; value: string; label: string; sub?: string }
  | {
      kind: "title";
      title: string;
      latin?: string;
      tagline?: string;
      credit?: string;
      references?: string[];
    };

export interface CinematicProps {
  /** Top-left gold anchor: year / step, e.g. "1974" or "第一步" */
  era?: string;
  /** Under the anchor: place · people or stage description */
  place?: string;
  /** Top-right faint source citation (latin / english) */
  source?: string;
  /** Top-right source in Chinese, e.g. 《分组网络互联协议》 */
  sourceZh?: string;
  /** Optional AI backdrop (Qwen-Image) */
  imageUrl?: string;
  imagePrompt?: string;
  visual: CinematicVisual;
}

// ── 爆款故事片（story-stage：《商鞅立木》同款剪影舞台 + 每拍切换视觉组件 + 文献脚标）──
export type StoryWorldId =
  | "gate-crowd"
  | "hall-pillars"
  | "desert-army"
  | "night-inn"
  | "candle-dark"
  | "city-skyline"
  | "cosmos-grid";

export type StoryBeatVisual =
  | {
      kind: "counter-stamp";
      kicker?: string;
      number: string;
      sub?: string;
      multiplier?: string;
      stamp?: string;
      stampTone?: "red" | "gold";
    }
  | {
      kind: "dilemma";
      kicker?: string;
      question: string;
      leftBtn: { label: string; sub?: string };
      rightBtn: { label: string; sub?: string };
      highlight?: "left" | "right" | "none";
    }
  | {
      kind: "tech-card";
      era?: string;
      headline: string;
      sub?: string;
      cardTag: string;
      cardTitle: string;
      status: string;
      progress: number; // 0..100
      metricLabel?: string;
      metricValue?: string;
    }
  | {
      kind: "scroll-quote";
      leftTitle: string;
      leftSub?: string;
      leftAccent?: string;
      sourceTitle: string;
      verticalLines: string[];
    }
  | {
      kind: "stack-cards";
      items: Array<{ title: string; detail: string; accent?: "gold" | "red" }>;
      revealCount?: number;
      stamp?: string;
    }
  | {
      kind: "morph-word";
      fromWord?: string;
      toWord: string;
      kicker?: string;
      sub?: string;
      tone?: "gold" | "red";
    }
  | {
      kind: "hockey-curve";
      headline: string;
      badge?: string;
      badgeSub?: string;
      milestones: [string, string, string];
      progress?: number;
    }
  | {
      kind: "step-arc";
      headline: string;
      sub?: string;
      steps: Array<{ title: string; detail?: string }>;
      revealCount?: number;
      arcFrom?: string;
      arcTo?: string;
      highlightTag?: string;
    }
  | {
      kind: "bumper";
      series?: string;
      title: string;
      subtitle?: string;
    }
  | {
      kind: "visual-counter";
      headline: string;
      sub?: string;
      groups: Array<{ sprite: string; label: string; count: number; badge?: string; imageUrl?: string }>;
      actionEffect?: "none" | "lift-legs" | "group" | "cross-out" | "split";
      equation?: string;
      callout?: string;
    }
  | {
      kind: "math-lab";
      mode: "balance" | "number-line" | "steps";
      headline: string;
      sub?: string;
      steps?: Array<{ expr: string; note?: string; highlight?: boolean }>;
      leftLabel?: string;
      leftValue?: string;
      rightLabel?: string;
      rightValue?: string;
      tilt?: number;
      answer?: string;
      sprite?: string;
      imageUrl?: string;
    }
  | {
      kind: "poem-recite";
      title: string;
      author?: string;
      lines: string[];
      highlightLine?: number;
      focusChar?: { char: string; pinyin: string; meaning: string };
      sprite?: string;
      imageUrl?: string;
      assetQuery?: string;
    }
  | {
      kind: "phonics-blend";
      word: string;
      phonetic?: string;
      meaning: string;
      parts: string[];
      exampleSentence?: string;
      exampleZh?: string;
      sprite?: string;
      imageUrl?: string;
      assetQuery?: string;
      repeatHint?: string;
    }
  | {
      kind: "story-picture";
      kicker?: string;
      headline: string;
      caption?: string;
      sprite?: string;
      secondarySprite?: string;
      sceneAction?: "idle" | "sail-arrows" | "hop" | "lift-legs" | "sparkle";
      imageUrl?: string;
      assetQuery?: string;
      badges?: string[];
    }
  | {
      kind: "quiz-countdown";
      kicker?: string;
      question: string;
      options: string[];
      answerIndex: number;
      answerExplain?: string;
      sprite?: string;
      countdownSec?: number;
    };

export interface StoryStageProps {
  world: StoryWorldId;
  chapterTag?: string;
  /** Optional Qwen-Image 3.0 or Visual-RAG background image blended gently into the world */
  imageUrl?: string;
  imagePrompt?: string;
  /** True when rendered in Storybook Picture-Book Enhanced Mode (full-bleed Ken Burns + light foreground) */
  storybookArt?: boolean;
  /** Optional visual RAG search query for scene-level illustration */
  assetQuery?: string;
  /** Optional prop highlight inside world (e.g. "pole" 7m wooden beam) */
  propLabel?: string;
}

export interface CustomCanvasProps {
  /** Top-left anchor: year or act label */
  era?: string;
  place?: string;
  source?: string;
  sourceZh?: string;
  /** Optional Qwen-Image 3.0 art asset passed into state.img */
  imageUrl?: string;
  imagePrompt?: string;
  /** Brief description of what this bespoke scene visualizes */
  visualSummary?: string;
  /** Sandboxed deterministic Canvas 2D body receiving (ctx, state, H) */
  code: string;
}

export interface AnimeBoardPayload {
  kind: "none" | "prop" | "formula" | "diagram" | "code";
  title?: string;
  /** prop: emoji/icon badge + bold highlight phrase */
  badge?: string;
  headline?: string;
  subline?: string;
  /** formula: KaTeX LaTeX string */
  latex?: string;
  /** diagram: 2-4 crisp flow steps shown on anime chalkboard */
  nodes?: Array<{ label: string; sub?: string; tone?: VisualTone }>;
  /** code: compact 3-6 lines of code */
  code?: string;
  language?: string;
  tone?: VisualTone;
}

export interface AnimeTheaterProps {
  backdrop: AnimeBackdropId;
  /** Optional AI-generated anime backdrop image URL (Mode B slot) */
  imageUrl?: string;
  episodeTag?: string;
  senpaiName?: string;
  kohaiName?: string;
  defaultBoard?: AnimeBoardPayload | null;
}

export type MotionScene =
  | {
      id: string;
      template: "title-hero";
      kicker: string;
      title: string;
      transition?: "fade" | "slide" | "zoom";
      props: TitleHeroProps;
      beats: MotionBeat[];
    }
  | {
      id: string;
      template: "flow-graph";
      kicker: string;
      title: string;
      transition?: "fade" | "slide" | "zoom";
      props: FlowGraphProps;
      beats: MotionBeat[];
    }
  | {
      id: string;
      template: "code-trace";
      kicker: string;
      title: string;
      transition?: "fade" | "slide" | "zoom";
      props: CodeTraceProps;
      beats: MotionBeat[];
    }
  | {
      id: string;
      template: "compare-cards";
      kicker: string;
      title: string;
      transition?: "fade" | "slide" | "zoom";
      props: CompareCardsProps;
      beats: MotionBeat[];
    }
  | {
      id: string;
      template: "formula-derive";
      kicker: string;
      title: string;
      transition?: "fade" | "slide" | "zoom";
      props: FormulaDeriveProps;
      beats: MotionBeat[];
    }
  | {
      id: string;
      template: "visual-callout";
      kicker: string;
      title: string;
      transition?: "fade" | "slide" | "zoom";
      props: VisualCalloutProps;
      beats: MotionBeat[];
    }
  | {
      id: string;
      template: "anime-theater";
      kicker: string;
      title: string;
      transition?: "fade" | "slide" | "zoom";
      props: AnimeTheaterProps;
      beats: MotionBeat[];
    }
  | {
      id: string;
      template: "cinematic";
      kicker: string;
      title: string;
      transition?: "fade" | "slide" | "zoom";
      props: CinematicProps;
      beats: MotionBeat[];
    }
  | {
      id: string;
      template: "custom-canvas";
      kicker: string;
      title: string;
      transition?: "fade" | "slide" | "zoom";
      props: CustomCanvasProps;
      beats: MotionBeat[];
    }
  | {
      id: string;
      template: "story-stage";
      kicker: string;
      title: string;
      transition?: "fade" | "slide" | "zoom";
      props: StoryStageProps;
      beats: MotionBeat[];
    };

export interface MotionLessonData {
  version: 3;
  id: string;
  topic: string;
  category: string;
  fps: number;
  width: number;
  height: number;
  theme: MotionThemeId;
  styleMode?: MotionStyleMode;
  subject?: K12Subject;
  grade?: K12Grade;
  vibeStyle?: VibeStyleId;
  bgm?: LessonBgm | null;
  sources?: Array<{ title: string; url?: string; site?: string }>;
  scenes: MotionScene[];
}

export interface ComputedBeatRange {
  sceneIndex: number;
  beatIndex: number;
  beat: MotionBeat;
  /** Frame offset relative to the parent scene */
  localStart: number;
  localEnd: number;
  /** Frame offset relative to the full lesson */
  globalStart: number;
  globalEnd: number;
}

export interface ComputedSceneRange {
  sceneIndex: number;
  scene: MotionScene;
  startFrame: number;
  durationInFrames: number;
  endFrame: number;
  beats: ComputedBeatRange[];
}

export function computeTimeline(lesson: MotionLessonData): {
  totalFrames: number;
  scenes: ComputedSceneRange[];
  flatBeats: ComputedBeatRange[];
} {
  let cursor = 0;
  const scenes: ComputedSceneRange[] = [];
  const flatBeats: ComputedBeatRange[] = [];

  lesson.scenes.forEach((scene, sceneIndex) => {
    const startFrame = cursor;
    let localCursor = 0;
    const beats: ComputedBeatRange[] = [];

    scene.beats.forEach((beat, beatIndex) => {
      const dur = Math.max(30, Math.round(beat.durationFrames || 90));
      const item: ComputedBeatRange = {
        sceneIndex,
        beatIndex,
        beat,
        localStart: localCursor,
        localEnd: localCursor + dur,
        globalStart: startFrame + localCursor,
        globalEnd: startFrame + localCursor + dur,
      };
      beats.push(item);
      flatBeats.push(item);
      localCursor += dur;
    });

    const durationInFrames = Math.max(60, localCursor);
    scenes.push({
      sceneIndex,
      scene,
      startFrame,
      durationInFrames,
      endFrame: startFrame + durationInFrames,
      beats,
    });
    cursor += durationInFrames;
  });

  return {
    totalFrames: Math.max(60, cursor),
    scenes,
    flatBeats,
  };
}
