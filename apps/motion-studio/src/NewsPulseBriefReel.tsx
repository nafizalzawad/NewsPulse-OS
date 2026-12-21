import React, { useMemo } from "react";
import {
  AbsoluteFill,
  Img,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { generateNoiseSvgDataUri } from "@newspulse/design-tokens";
import { buildLocalFontFaceCss } from "./lib/fonts.js";
import {
  REEL_SAFE_BOTTOM_PX,
  REEL_SAFE_HORIZONTAL_PX,
  REEL_SAFE_TOP_PX,
  buildWordCaptionWindows,
  computeReelActBoundaries,
  formatAnimatedHighlight,
  getActiveCaptionChunk,
  parseHighlightToken,
  type NewsPulseBriefReelProps,
} from "./lib/reel-timing.js";

/**
 * 3-Act Editorial Video Reel (`1080x1920`, 30fps, 10s–25s):
 * - Act 1 (0–20% / 0–4s @ 20s): Ken Burns focal zoom + kicker + bold Bangla headline reveal + film grain.
 * - Act 2 (20–80% / 4–16s @ 20s): Animated `highlight_token` counter + executive bullets + synced word captions inside safe zones.
 * - Act 3 (80–100% / 16–20s @ 20s): Dynamic PR Sponsor Outro (if `ad_payload.active`) OR clean Brand Source Outro (Tragedy/Ad-Free).
 */
export const NewsPulseBriefReel: React.FC<NewsPulseBriefReelProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const {
    brand_tokens: tokens,
    editorial_payload: editorial,
    visual_asset: visualAsset,
    ad_payload: adPayload,
    brand_display_name: brandDisplayName,
    sponsor_tagline: sponsorTagline,
  } = props;

  const acts = useMemo(() => computeReelActBoundaries(durationInFrames), [durationInFrames]);
  const fontFaceCss = useMemo(() => buildLocalFontFaceCss(), []);
  const noiseUri = useMemo(
    () => generateNoiseSvgDataUri(tokens.geometry.grain_opacity),
    [tokens.geometry.grain_opacity],
  );
  const parsedHighlight = useMemo(
    () => parseHighlightToken(editorial.highlight_token),
    [editorial.highlight_token],
  );
  const captionWindows = useMemo(
    () => buildWordCaptionWindows(editorial.caption_text, acts.dataStart, acts.dataEnd),
    [editorial.caption_text, acts.dataStart, acts.dataEnd],
  );

  const isBanglaOrBilingual = editorial.language === "BN" || editorial.language === "BILINGUAL";
  const bnDisplayFont = `"${tokens.typography.bangla_display_family}", "Hind Siliguri", "Noto Sans Bengali", sans-serif`;
  const bnBodyFont = `"${tokens.typography.bangla_body_family}", "Noto Sans Bengali", "Hind Siliguri", sans-serif`;
  const latinDisplayFont = `"${tokens.typography.latin_display_family}", "Plus Jakarta Sans", sans-serif`;
  const monoFont = `"${tokens.typography.mono_family}", "Space Grotesk", monospace`;

  const focalX = (visualAsset?.focal_point.x ?? 0.5) * 100;
  const focalY = (visualAsset?.focal_point.y ?? 0.35) * 100;

  // Act 1 slow Ken Burns zoom (continuous across Act 1 + Act 2 for cinematic continuity).
  const kenBurnsScale = interpolate(frame, [0, acts.dataEnd], [1.0, 1.12], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const scrimGradient = `linear-gradient(180deg, ${tokens.surfaces.scrim_stops.join(", ")})`;

  return (
    <AbsoluteFill
      data-lang={isBanglaOrBilingual ? "BN" : "EN"}
      style={{
        backgroundColor: tokens.surfaces.canvas_bg,
        color: tokens.ink.primary,
        fontFamily: isBanglaOrBilingual ? bnBodyFont : latinDisplayFont,
        overflow: "hidden",
      }}
    >
      <style>{fontFaceCss}</style>

      {/* Background Layer: Cleared Photo + Ken Burns OR Pure Typographic Architectural Grid */}
      <AbsoluteFill style={{ overflow: "hidden" }}>
        {visualAsset ? (
          <Img
            src={visualAsset.asset_url}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: `${focalX}% ${focalY}%`,
              transform: `scale(${kenBurnsScale})`,
              transformOrigin: `${focalX}% ${focalY}%`,
            }}
          />
        ) : (
          <AbsoluteFill
            style={{
              background: `radial-gradient(circle at ${focalX}% ${focalY}%, ${tokens.brand_accent.primary}22 0%, ${tokens.surfaces.card_surface} 52%, ${tokens.surfaces.canvas_bg} 100%)`,
              backgroundImage: `linear-gradient(${tokens.surfaces.hairline} 1px, transparent 1px), linear-gradient(90deg, ${tokens.surfaces.hairline} 1px, transparent 1px)`,
              backgroundSize: "72px 72px",
            }}
          />
        )}
        <AbsoluteFill style={{ backgroundImage: scrimGradient }} />
        <AbsoluteFill
          style={{
            backgroundImage: `url("${noiseUri}")`,
            backgroundRepeat: "repeat",
            opacity: 1,
            pointerEvents: "none",
          }}
        />
      </AbsoluteFill>

      {/* Act 1 — Hook (0–20%) */}
      <Sequence from={acts.hookStart} durationInFrames={acts.hookEnd - acts.hookStart}>
        <HookAct
          brandDisplayName={brandDisplayName}
          category={editorial.category}
          kicker={editorial.kicker}
          headline={editorial.headline}
          publishedAtBst={editorial.published_timestamp_bst}
          sourceCredit={editorial.source_credit}
          accentHex={tokens.brand_accent.primary}
          hairline={tokens.surfaces.hairline}
          inkPrimary={tokens.ink.primary}
          inkMuted={tokens.ink.muted}
          bnDisplayFont={bnDisplayFont}
          monoFont={monoFont}
          letterSpacingPx={isBanglaOrBilingual ? 0 : -0.8}
          lineHeight={tokens.typography.line_height_bn}
          fps={fps}
        />
      </Sequence>

      {/* Act 2 — Data & Context (20–80%) */}
      <Sequence from={acts.dataStart} durationInFrames={acts.dataEnd - acts.dataStart}>
        <DataContextAct
          parsedHighlight={parsedHighlight}
          headline={editorial.headline}
          bullets={editorial.executive_bullets}
          captionWindows={captionWindows}
          actStartFrame={acts.dataStart}
          actDurationFrames={acts.dataEnd - acts.dataStart}
          sourceCredit={editorial.source_credit}
          accentHex={tokens.brand_accent.primary}
          elevatedSurface={tokens.surfaces.elevated_surface}
          hairline={tokens.surfaces.hairline}
          inkPrimary={tokens.ink.primary}
          inkSecondary={tokens.ink.secondary}
          inkMuted={tokens.ink.muted}
          bnDisplayFont={bnDisplayFont}
          bnBodyFont={bnBodyFont}
          monoFont={monoFont}
          fps={fps}
        />
      </Sequence>

      {/* Act 3 — Dynamic PR Outro or Clean Brand Source Outro (80–100%) */}
      <Sequence from={acts.outroStart} durationInFrames={acts.outroEnd - acts.outroStart}>
        <OutroAct
          brandDisplayName={brandDisplayName}
          sourceCredit={editorial.source_credit}
          publishedAtBst={editorial.published_timestamp_bst}
          adPayload={adPayload}
          sponsorTagline={sponsorTagline}
          brandAccentHex={tokens.brand_accent.primary}
          cardSurface={tokens.surfaces.card_surface}
          hairline={tokens.surfaces.hairline}
          inkPrimary={tokens.ink.primary}
          inkSecondary={tokens.ink.secondary}
          inkMuted={tokens.ink.muted}
          bnDisplayFont={bnDisplayFont}
          bnBodyFont={bnBodyFont}
          monoFont={monoFont}
          fps={fps}
        />
      </Sequence>
    </AbsoluteFill>
  );
};

interface HookActProps {
  brandDisplayName: string;
  category: string;
  kicker: string;
  headline: string;
  publishedAtBst: string;
  sourceCredit: string;
  accentHex: string;
  hairline: string;
  inkPrimary: string;
  inkMuted: string;
  bnDisplayFont: string;
  monoFont: string;
  letterSpacingPx: number;
  lineHeight: number;
  fps: number;
}

const HookAct: React.FC<HookActProps> = (props) => {
  const localFrame = useCurrentFrame();
  const enter = spring({
    frame: localFrame,
    fps: props.fps,
    config: { damping: 20, stiffness: 120 },
  });
  const translateY = interpolate(enter, [0, 1], [48, 0]);
  const opacity = interpolate(localFrame, [0, 14], [0, 1], { extrapolateRight: "clamp" });

  return (
    <AbsoluteFill
      style={{
        paddingTop: REEL_SAFE_TOP_PX,
        paddingBottom: REEL_SAFE_BOTTOM_PX,
        paddingLeft: REEL_SAFE_HORIZONTAL_PX,
        paddingRight: REEL_SAFE_HORIZONTAL_PX,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 12,
            borderBottom: `2px solid ${props.accentHex}`,
            paddingBottom: 10,
            fontFamily: props.monoFont,
            fontSize: 28,
            fontWeight: 700,
            color: props.inkPrimary,
          }}
        >
          <span>{props.brandDisplayName}</span>
        </div>
        <div
          style={{
            padding: "10px 22px",
            borderRadius: 6,
            border: `1px solid ${props.hairline}`,
            fontFamily: props.monoFont,
            fontSize: 22,
            fontWeight: 700,
            color: props.inkPrimary,
            backgroundColor: "rgba(10,12,16,0.55)",
          }}
        >
          {props.category}
        </div>
      </div>

      <div
        style={{
          transform: `translateY(${translateY}px)`,
          opacity,
          borderLeft: `6px solid ${props.accentHex}`,
          paddingLeft: 32,
          display: "flex",
          flexDirection: "column",
          gap: 28,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignSelf: "flex-start",
            padding: "10px 22px",
            borderRadius: 6,
            backgroundColor: props.accentHex,
            color: "#FFFFFF",
            fontFamily: props.bnDisplayFont,
            fontSize: 30,
            fontWeight: 700,
            letterSpacing: 0,
            lineHeight: 1.25,
          }}
        >
          {props.kicker}
        </div>
        <h1
          data-lang="BN"
          style={{
            margin: 0,
            fontFamily: props.bnDisplayFont,
            fontSize: 74,
            fontWeight: 700,
            lineHeight: Math.max(1.22, Math.min(1.32, props.lineHeight)),
            letterSpacing: props.letterSpacingPx,
            color: props.inkPrimary,
          }}
        >
          {props.headline}
        </h1>
        <div
          style={{
            fontFamily: props.bnDisplayFont,
            fontSize: 28,
            fontWeight: 600,
            letterSpacing: 0,
            color: props.inkMuted,
          }}
        >
          {props.sourceCredit} · {props.publishedAtBst}
        </div>
      </div>
    </AbsoluteFill>
  );
};

interface DataContextActProps {
  parsedHighlight: ReturnType<typeof parseHighlightToken>;
  headline: string;
  bullets: readonly string[];
  captionWindows: ReturnType<typeof buildWordCaptionWindows>;
  actStartFrame: number;
  actDurationFrames: number;
  sourceCredit: string;
  accentHex: string;
  elevatedSurface: string;
  hairline: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  bnDisplayFont: string;
  bnBodyFont: string;
  monoFont: string;
  fps: number;
}

const DataContextAct: React.FC<DataContextActProps> = (props) => {
  const localFrame = useCurrentFrame();
  const globalFrame = props.actStartFrame + localFrame;
  const counterProgress = interpolate(
    localFrame,
    [0, Math.max(30, Math.round(props.actDurationFrames * 0.35))],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const animatedValue = formatAnimatedHighlight(props.parsedHighlight, counterProgress);
  const chunk = getActiveCaptionChunk(props.captionWindows, globalFrame, 5);

  const cardSpring = spring({
    frame: localFrame,
    fps: props.fps,
    config: { damping: 22, stiffness: 110 },
  });

  return (
    <AbsoluteFill
      style={{
        paddingTop: REEL_SAFE_TOP_PX,
        paddingBottom: REEL_SAFE_BOTTOM_PX,
        paddingLeft: REEL_SAFE_HORIZONTAL_PX,
        paddingRight: REEL_SAFE_HORIZONTAL_PX,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div
        style={{
          opacity: cardSpring,
          borderTop: `2px solid ${props.accentHex}`,
          paddingTop: 28,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div
          style={{
            fontFamily: props.monoFont,
            fontSize: 24,
            fontWeight: 700,
            color: props.inkMuted,
            letterSpacing: "0.08em",
          }}
        >
          KEY DATA POINT
        </div>
        <div
          data-lang="BN"
          style={{
            fontFamily: props.bnDisplayFont,
            fontSize: 116,
            fontWeight: 800,
            lineHeight: 1.18,
            letterSpacing: 0,
            fontVariantNumeric: "tabular-nums",
            color: props.accentHex,
          }}
        >
          {animatedValue}
        </div>
        <div
          data-lang="BN"
          style={{
            fontFamily: props.bnBodyFont,
            fontSize: 34,
            fontWeight: 600,
            lineHeight: 1.28,
            letterSpacing: 0,
            color: props.inkSecondary,
          }}
        >
          {props.headline}
        </div>
      </div>

      {/* Executive Bullets */}
      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        {props.bullets.slice(0, 3).map((bullet, idx) => {
          const reveal = interpolate(localFrame, [idx * 18, idx * 18 + 18], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          return (
            <div
              key={bullet}
              style={{
                opacity: reveal,
                transform: `translateX(${interpolate(reveal, [0, 1], [-24, 0])}px)`,
                padding: "22px 26px",
                borderRadius: 12,
                border: `1px solid ${props.hairline}`,
                backgroundColor: props.elevatedSurface,
                fontFamily: props.bnBodyFont,
                fontSize: 34,
                fontWeight: 600,
                lineHeight: 1.28,
                letterSpacing: 0,
                color: props.inkPrimary,
                display: "flex",
                alignItems: "center",
                gap: 18,
              }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 999,
                  backgroundColor: props.accentHex,
                  flexShrink: 0,
                }}
              />
              <span>{bullet}</span>
            </div>
          );
        })}
      </div>

      {/* Synced Word-by-Word Bangla/English Caption Strip strictly above Bottom 340px Safe Zone */}
      <div
        style={{
          minHeight: 112,
          padding: "20px 28px",
          borderRadius: 14,
          backgroundColor: "rgba(10,12,16,0.82)",
          border: `1px solid ${props.hairline}`,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: "8px 14px",
        }}
      >
        {chunk.words.map((item, idx) => {
          const isCurrent = idx === chunk.activeIndex;
          return (
            <span
              key={`${item.word}-${item.startFrame}`}
              data-lang="BN"
              style={{
                fontFamily: props.bnDisplayFont,
                fontSize: 40,
                fontWeight: isCurrent ? 800 : 600,
                letterSpacing: 0,
                lineHeight: 1.28,
                color: isCurrent ? props.accentHex : props.inkPrimary,
              }}
            >
              {item.word}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

interface OutroActProps {
  brandDisplayName: string;
  sourceCredit: string;
  publishedAtBst: string;
  adPayload: NewsPulseBriefReelProps["ad_payload"];
  sponsorTagline?: string | undefined;
  brandAccentHex: string;
  cardSurface: string;
  hairline: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  bnDisplayFont: string;
  bnBodyFont: string;
  monoFont: string;
  fps: number;
}

const OutroAct: React.FC<OutroActProps> = (props) => {
  const localFrame = useCurrentFrame();
  const enter = spring({
    frame: localFrame,
    fps: props.fps,
    config: { damping: 20, stiffness: 100 },
  });
  const isSponsored = props.adPayload.active === true;

  return (
    <AbsoluteFill
      data-ad-active={isSponsored ? "true" : "false"}
      style={{
        backgroundColor: props.adPayload.active
          ? props.adPayload.surface_tint_hex
          : props.cardSurface,
        paddingTop: REEL_SAFE_TOP_PX,
        paddingBottom: REEL_SAFE_BOTTOM_PX,
        paddingLeft: REEL_SAFE_HORIZONTAL_PX,
        paddingRight: REEL_SAFE_HORIZONTAL_PX,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        gap: 36,
        opacity: enter,
      }}
    >
      <div
        style={{
          width: 120,
          height: 6,
          backgroundColor: props.adPayload.active
            ? props.adPayload.brand_accent_hex
            : props.brandAccentHex,
        }}
      />

      {props.adPayload.active ? (
        <div
          className="pr-sponsor-outro"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 28,
            padding: `${props.adPayload.clearspace_px + 28}px`,
            border: `1px solid ${props.hairline}`,
            borderRadius: 16,
            width: "100%",
          }}
        >
          <div
            data-lang="BN"
            style={{
              fontFamily: props.bnDisplayFont,
              fontSize: 32,
              fontWeight: 700,
              letterSpacing: 0,
              color: props.inkSecondary,
            }}
          >
            {props.adPayload.lockup_label}
          </div>
          <Img
            src={props.adPayload.resolved_logo_svg_url}
            style={{
              maxHeight: props.adPayload.max_logo_height_px * 2,
              maxWidth: "70%",
              objectFit: "contain",
            }}
          />
          {props.sponsorTagline ? (
            <div
              data-lang="BN"
              style={{
                fontFamily: props.bnBodyFont,
                fontSize: 30,
                fontWeight: 600,
                letterSpacing: 0,
                textAlign: "center",
                color: props.inkPrimary,
                lineHeight: 1.3,
              }}
            >
              {props.sponsorTagline}
            </div>
          ) : null}
          <div
            style={{
              borderTop: `1px solid ${props.hairline}`,
              width: "100%",
              paddingTop: 20,
              textAlign: "center",
              fontFamily: props.monoFont,
              fontSize: 24,
              color: props.inkMuted,
            }}
          >
            {props.brandDisplayName} · {props.sourceCredit}
          </div>
        </div>
      ) : (
        <div
          className="brand-source-outro"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 24,
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontFamily: props.monoFont,
              fontSize: 44,
              fontWeight: 700,
              color: props.inkPrimary,
            }}
          >
            {props.brandDisplayName}
          </div>
          <div
            data-lang="BN"
            style={{
              fontFamily: props.bnBodyFont,
              fontSize: 32,
              fontWeight: 600,
              letterSpacing: 0,
              lineHeight: 1.3,
              color: props.inkSecondary,
            }}
          >
            {props.sourceCredit}
          </div>
          <div
            style={{
              fontFamily: props.monoFont,
              fontSize: 24,
              color: props.inkMuted,
            }}
          >
            {props.publishedAtBst}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
