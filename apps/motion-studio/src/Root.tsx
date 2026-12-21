import React from "react";
import { Composition } from "remotion";
import { NewsPulseBriefReel } from "./NewsPulseBriefReel.js";
import { sampleBanglaReelProps } from "./fixtures/sample-bangla-reel.js";
import {
  DEFAULT_REEL_DURATION_FRAMES,
  REEL_FPS,
  REEL_HEIGHT_PX,
  REEL_WIDTH_PX,
  type NewsPulseBriefReelProps,
} from "./lib/reel-timing.js";

export const NEWS_PULSE_REEL_COMPOSITION_ID = "NewsPulseBriefReel" as const;

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id={NEWS_PULSE_REEL_COMPOSITION_ID}
      component={NewsPulseBriefReel}
      width={REEL_WIDTH_PX}
      height={REEL_HEIGHT_PX}
      fps={REEL_FPS}
      durationInFrames={DEFAULT_REEL_DURATION_FRAMES}
      defaultProps={sampleBanglaReelProps}
      calculateMetadata={({ props }) => {
        const typed = props as NewsPulseBriefReelProps;
        return {
          durationInFrames: typed.duration_in_frames ?? DEFAULT_REEL_DURATION_FRAMES,
        };
      }}
    />
  );
};
