export type MotionThemeId = "dark-tech" | "fresh-edu" | "minimal-white";

export type MotionTemplateId =
  | "title-hero"
  | "flow-graph"
  | "code-trace"
  | "compare-cards"
  | "formula-derive";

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
}

export interface MotionBeat {
  id: string;
  narration: string;
  durationFrames: number;
  /** Optional audio URL from Edge-TTS / Qwen CosyVoice */
  audio?: string;
  /** Optional word/phrase timing ratios for karaoke highlight */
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
