"use client";

import React, { useMemo } from "react";
import { Audio } from "@remotion/media";
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { AnimeTheaterScene } from "./AnimeTheaterScene";
import { getBgmTrack } from "./bgm";
import { CinematicScene, CinematicWatermark } from "./CinematicScene";
import { CodeTraceScene } from "./CodeTraceScene";
import { CompareCardsScene } from "./CompareCardsScene";
import { CustomCanvasScene } from "./CustomCanvasScene";
import { FlowGraphScene } from "./FlowGraphScene";
import { FormulaDeriveScene } from "./FormulaDeriveScene";
import {
  AmbientBackdrop,
  ChapterBar,
  KaraokeSubtitle,
  MOTION_THEMES,
  SceneFrame,
} from "./primitives";
import { getSfxDurationSec, getSfxUri, SFX_VOLUME } from "./sfx";
import { StoryStageScene } from "./StoryStageScene";
import { TitleHeroScene } from "./TitleHeroScene";
import { computeTimeline, type BgmMood, type MotionLessonData, type VibeStyleId } from "./types";
import { resolveVibeStyle, VibeBackdrop, VibeSvgDefs } from "./vibeStyles";
import { VisualCalloutScene } from "./VisualCalloutScene";

export type MotionLessonProps = {
  lesson: MotionLessonData;
  showSubtitles?: boolean;
  /** Optional toggle for K12 companion mascot host (default true) */
  showCompanion?: boolean;
  /** Optional runtime override for BGM mood ("off" disables BGM) */
  bgmOverride?: BgmMood | "off" | null;
  /** Optional runtime override for Vibe multi-style pack */
  vibeStyleOverride?: VibeStyleId | null;
  /** Optional user-imported local MP3/WAV blob URL replacing procedural BGM */
  customBgmUrl?: string | null;
};

export const MotionLesson: React.FC<MotionLessonProps> = ({
  lesson,
  showSubtitles = true,
  showCompanion = true,
  bgmOverride = null,
  vibeStyleOverride = null,
  customBgmUrl = null,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = MOTION_THEMES[lesson.theme] || MOTION_THEMES["dark-tech"];
  const timeline = useMemo(() => computeTimeline(lesson), [lesson]);

  const currentScene =
    timeline.scenes.find((s) => frame >= s.startFrame && frame < s.endFrame) ||
    timeline.scenes[timeline.scenes.length - 1];

  const isFilmScene = (tpl?: string) => tpl === "cinematic" || tpl === "custom-canvas" || tpl === "story-stage";
  const isCinematicLesson =
    lesson.styleMode === "story" ||
    lesson.styleMode === "cinematic" ||
    lesson.styleMode === "director" ||
    (lesson.scenes.length > 0 && lesson.scenes.every((s) => isFilmScene(s.template)));
  const isCurrentCinematic = isFilmScene(currentScene?.scene.template);
  const isCurrentStory = currentScene?.scene.template === "story-stage";
  const hideGenericSubtitle =
    currentScene?.scene.template === "anime-theater" || isCurrentCinematic;

  // 语文科目强制显示字幕，确保孩子边听人声解说边认字
  const effectiveShowSubtitles = lesson.subject === "chinese" ? true : showSubtitles;

  const activeVibeStyleId: VibeStyleId =
    vibeStyleOverride || lesson.vibeStyle || (isCurrentStory ? "gufeng" : "obsidian-gold");
  const vibeSpec = resolveVibeStyle(activeVibeStyleId);

  const activeBgmMood: BgmMood | null =
    bgmOverride === "off"
      ? null
      : bgmOverride
        ? bgmOverride
        : vibeStyleOverride
          ? vibeSpec.defaultBgm
          : lesson.bgm === null
            ? null
            : lesson.bgm?.mood || (isCinematicLesson ? vibeSpec.defaultBgm : null);

  const bgmBaseVolume =
    typeof lesson.bgm?.volume === "number"
      ? Math.max(0.05, Math.min(0.85, lesson.bgm.volume))
      : isCinematicLesson
        ? 0.42
        : 0.24;

  const proceduralBgm = useMemo(
    () => (!customBgmUrl && activeBgmMood ? getBgmTrack(activeBgmMood) : null),
    [activeBgmMood, customBgmUrl],
  );
  const bgmSrc = bgmOverride === "off" ? null : customBgmUrl || proceduralBgm?.url || null;

  const voicedSpans = useMemo(
    () =>
      timeline.flatBeats
        .filter((b) => Boolean(b.beat.audio))
        .map((b) => [b.globalStart, b.globalEnd] as const),
    [timeline.flatBeats],
  );

  const bgmVolumeFn = useMemo(() => {
    const fadeIn = Math.max(15, Math.round(fps * 1.4));
    const fadeOut = Math.max(20, Math.round(fps * 2.2));
    const total = timeline.totalFrames;
    const ramp = 10;
    return (f: number) => {
      const envIn = Math.min(1, f / fadeIn);
      const envOut = Math.min(1, Math.max(0, (total - f) / fadeOut));
      let duck = 1;
      for (let i = 0; i < voicedSpans.length; i++) {
        const [s, e] = voicedSpans[i];
        if (f >= s - ramp && f <= e + ramp) {
          let spanDuck = 0.38;
          if (f < s) {
            const p = (f - (s - ramp)) / ramp;
            spanDuck = 1 - 0.62 * Math.max(0, Math.min(1, p));
          } else if (f > e) {
            const p = (f - e) / ramp;
            spanDuck = 0.38 + 0.62 * Math.max(0, Math.min(1, p));
          }
          duck = Math.min(duck, spanDuck);
        }
      }
      return bgmBaseVolume * envIn * envOut * duck;
    };
  }, [bgmBaseVolume, fps, timeline.totalFrames, voicedSpans]);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: isCurrentCinematic ? vibeSpec.bg : theme.bg,
        overflow: "hidden",
      }}
    >
      <VibeSvgDefs />

      {isCurrentStory ? null : isCurrentCinematic ? (
        <VibeBackdrop
          styleId={activeVibeStyleId}
          sceneIndex={currentScene?.sceneIndex || 0}
          topic={lesson.topic}
        />
      ) : (
        <AmbientBackdrop theme={theme} />
      )}

      {timeline.scenes.map((sc) => (
        <Sequence
          key={sc.scene.id}
          from={sc.startFrame}
          durationInFrames={sc.durationInFrames}
          name={sc.scene.title}
        >
          {sc.scene.template === "story-stage" ? (
            <StoryStageScene
              props={sc.scene.props}
              beats={sc.beats}
              durationInFrames={sc.durationInFrames}
              vibeStyle={activeVibeStyleId}
              subject={lesson.subject}
              showCompanion={showCompanion}
              sceneIndex={sc.sceneIndex}
              topic={lesson.topic}
              showCaptions={effectiveShowSubtitles}
            />
          ) : sc.scene.template === "custom-canvas" ? (
            <CustomCanvasScene
              props={sc.scene.props}
              beats={sc.beats}
              durationInFrames={sc.durationInFrames}
              vibeStyle={activeVibeStyleId}
              showCaptions={effectiveShowSubtitles}
            />
          ) : sc.scene.template === "cinematic" ? (
            <CinematicScene
              props={sc.scene.props}
              beats={sc.beats}
              durationInFrames={sc.durationInFrames}
              vibeStyle={activeVibeStyleId}
              showCaptions={effectiveShowSubtitles}
            />
          ) : (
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
              {sc.scene.template === "visual-callout" && (
                <VisualCalloutScene
                  title={sc.scene.title}
                  props={sc.scene.props}
                  beats={sc.beats}
                  theme={theme}
                />
              )}
              {sc.scene.template === "anime-theater" && (
                <AnimeTheaterScene
                  title={sc.scene.title}
                  props={sc.scene.props}
                  beats={sc.beats}
                  theme={theme}
                />
              )}
            </SceneFrame>
          )}
        </Sequence>
      ))}

      {/* Continuous BGM: custom user MP3/WAV or 3-act procedural film score */}
      {bgmSrc && <Audio src={bgmSrc} loop volume={bgmVolumeFn} />}

      {/* Synced per-beat TTS voiceover tracks */}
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

      {/* Procedural SFX */}
      {timeline.flatBeats.map((b) => {
        const sfxType = b.beat.action?.sfx;
        const sfxUri = getSfxUri(sfxType);
        if (!sfxUri || !sfxType || sfxType === "none") return null;
        const durFrames = Math.max(18, Math.ceil(getSfxDurationSec(sfxType) * fps) + 6);
        const vol = SFX_VOLUME[sfxType] ?? 0.36;
        return (
          <Sequence key={`sfx-${b.beat.id}`} from={b.globalStart} durationInFrames={durFrames}>
            <Audio src={sfxUri} volume={vol} />
          </Sequence>
        );
      })}

      {/* 3-2-1 问答互动倒计时嘀嗒 + 叮咚揭晓音效 */}
      {timeline.flatBeats.map((b) => {
        if (b.beat.action?.storyCard?.kind !== "quiz-countdown") return null;
        const beatDur = Math.max(1, b.globalEnd - b.globalStart);
        const revealOffset = Math.max(45, Math.round(beatDur * 0.62));
        const tickUri = getSfxUri("tick");
        const chimeUri = getSfxUri("chime");
        const tickDur = Math.max(15, Math.ceil(getSfxDurationSec("tick") * fps) + 4);
        const chimeDur = Math.max(24, Math.ceil(getSfxDurationSec("chime") * fps) + 6);
        return (
          <React.Fragment key={`qcd-${b.beat.id}`}>
            {tickUri &&
              [0, 1, 2].map((k) => (
                <Sequence
                  key={`qcd-t-${k}`}
                  from={b.globalStart + Math.round((revealOffset * k) / 3)}
                  durationInFrames={tickDur}
                >
                  <Audio src={tickUri} volume={SFX_VOLUME.tick ?? 0.32} />
                </Sequence>
              ))}
            {chimeUri && (
              <Sequence from={b.globalStart + revealOffset} durationInFrames={chimeDur}>
                <Audio src={chimeUri} volume={SFX_VOLUME.chime ?? 0.42} />
              </Sequence>
            )}
          </React.Fragment>
        );
      })}

      {/* Persistent chrome */}
      {isCurrentCinematic ? (
        <>
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              right: 0,
              height: 4,
              background: vibeSpec.isLight ? "rgba(30,27,23,0.08)" : "rgba(255,255,255,0.08)",
            }}
          >
            <div
              style={{
                width: `${Math.min(100, (frame / Math.max(1, timeline.totalFrames)) * 100)}%`,
                height: "100%",
                background: `linear-gradient(90deg, ${vibeSpec.accentDeep}, ${vibeSpec.accent})`,
                opacity: 0.85,
              }}
            />
          </div>
          <CinematicWatermark styleId={activeVibeStyleId} />
        </>
      ) : (
        <ChapterBar
          topic={lesson.topic}
          scenes={timeline.scenes}
          totalFrames={timeline.totalFrames}
          theme={theme}
        />
      )}

      <KaraokeSubtitle
        flatBeats={timeline.flatBeats}
        theme={theme}
        visible={showSubtitles && !hideGenericSubtitle}
      />
    </AbsoluteFill>
  );
};
