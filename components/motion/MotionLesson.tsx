"use client";

import React, { useMemo } from "react";
import { AbsoluteFill, Audio, Sequence } from "remotion";
import { CodeTraceScene } from "./CodeTraceScene";
import { CompareCardsScene } from "./CompareCardsScene";
import { FlowGraphScene } from "./FlowGraphScene";
import { FormulaDeriveScene } from "./FormulaDeriveScene";
import {
  AmbientBackdrop,
  ChapterBar,
  KaraokeSubtitle,
  MOTION_THEMES,
  SceneFrame,
} from "./primitives";
import { TitleHeroScene } from "./TitleHeroScene";
import { computeTimeline, type MotionLessonData } from "./types";

export interface MotionLessonProps {
  lesson: MotionLessonData;
  showSubtitles?: boolean;
}

export const MotionLesson: React.FC<MotionLessonProps> = ({
  lesson,
  showSubtitles = true,
}) => {
  const theme = MOTION_THEMES[lesson.theme] || MOTION_THEMES["dark-tech"];
  const timeline = useMemo(() => computeTimeline(lesson), [lesson]);

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, overflow: "hidden" }}>
      {/* Continuous animated technical backdrop */}
      <AmbientBackdrop theme={theme} />

      {/* Render each scene inside its exact frame Sequence */}
      {timeline.scenes.map((sc) => (
        <Sequence
          key={sc.scene.id}
          from={sc.startFrame}
          durationInFrames={sc.durationInFrames}
          name={sc.scene.title}
        >
          <SceneFrame
            durationInFrames={sc.durationInFrames}
            transition={sc.scene.transition || "fade"}
          >
            {sc.scene.template === "title-hero" && (
              <TitleHeroScene
                kicker={sc.scene.kicker}
                props={sc.scene.props}
                beats={sc.beats}
                theme={theme}
              />
            )}
            {sc.scene.template === "flow-graph" && (
              <FlowGraphScene
                title={sc.scene.title}
                props={sc.scene.props}
                beats={sc.beats}
                theme={theme}
              />
            )}
            {sc.scene.template === "code-trace" && (
              <CodeTraceScene
                title={sc.scene.title}
                props={sc.scene.props}
                beats={sc.beats}
                theme={theme}
              />
            )}
            {sc.scene.template === "compare-cards" && (
              <CompareCardsScene
                title={sc.scene.title}
                props={sc.scene.props}
                beats={sc.beats}
                theme={theme}
              />
            )}
            {sc.scene.template === "formula-derive" && (
              <FormulaDeriveScene
                title={sc.scene.title}
                props={sc.scene.props}
                beats={sc.beats}
                theme={theme}
              />
            )}
          </SceneFrame>
        </Sequence>
      ))}

      {/* Optional synced per-beat TTS audio tracks (auto-enabled once Edge-TTS/Qwen audio URLs are provided) */}
      {timeline.flatBeats.map((b) =>
        b.beat.audio ? (
          <Sequence
            key={`audio-${b.beat.id}`}
            from={b.globalStart}
            durationInFrames={Math.max(1, b.globalEnd - b.globalStart)}
          >
            <Audio src={b.beat.audio} />
          </Sequence>
        ) : null,
      )}

      {/* Persistent chapter progress & timecode bar */}
      <ChapterBar
        topic={lesson.topic}
        scenes={timeline.scenes}
        totalFrames={timeline.totalFrames}
        theme={theme}
      />

      {/* Persistent word-level karaoke subtitle dock */}
      <KaraokeSubtitle
        flatBeats={timeline.flatBeats}
        theme={theme}
        visible={showSubtitles}
      />
    </AbsoluteFill>
  );
};
