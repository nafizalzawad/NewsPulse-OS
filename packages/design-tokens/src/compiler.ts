import type { BrandDesignTokens } from "@newspulse/shared-contracts";

export type PlatformSurfaceKey = keyof BrandDesignTokens["platform_surface_map"];

/**
 * Pure offline monochrome SVG film-grain noise data URI (zero external network fetches).
 */
export function generateNoiseSvgDataUri(opacity: number): string {
  if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
    throw new RangeError(`Grain opacity must be between 0 and 1 (got ${opacity})`);
  }
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'>` +
    `<filter id='n'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/>` +
    `<feColorMatrix type='saturate' values='0'/>` +
    `</filter>` +
    `<rect width='100%' height='100%' filter='url(#n)' opacity='${opacity}'/>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Compile versioned BrandDesignTokens into a deterministic CSS `:root { ... }` block
 * for injection into the Dockerized Playwright/HarfBuzz render engine.
 */
export function compileTokensToCssVariables(
  tokens: BrandDesignTokens,
  platformSurfaceKey: PlatformSurfaceKey,
): string {
  const surface = tokens.platform_surface_map[platformSurfaceKey];
  const [s0, s1, s2, s3, s4] = tokens.surfaces.scrim_stops;
  const grainUri = generateNoiseSvgDataUri(tokens.geometry.grain_opacity);

  const lines: readonly string[] = [
    `:root {`,
    `  --surface-bg: ${tokens.surfaces.canvas_bg};`,
    `  --surface-elevated: ${tokens.surfaces.elevated_surface};`,
    `  --hairline-color: ${tokens.surfaces.hairline};`,
    `  --ink-primary: ${tokens.ink.primary};`,
    `  --ink-muted: ${tokens.ink.muted};`,
    `  --brand-accent: ${tokens.brand_accent.primary};`,
    `  --breaking-alert: ${tokens.brand_accent.breaking};`,
    `  --kicker-bg: ${tokens.brand_accent.primary};`,
    `  --kicker-text: ${tokens.ink.inverse};`,
    `  --font-bn-display: "${tokens.typography.bangla_display_family}", "Noto Sans Bengali", sans-serif;`,
    `  --font-bn-body: "${tokens.typography.bangla_body_family}", "Noto Sans Bengali", sans-serif;`,
    `  --font-en-display: "${tokens.typography.latin_body_family}", sans-serif;`,
    `  --font-en-serif: "${tokens.typography.latin_display_family}", Georgia, serif;`,
    `  --font-mono: "${tokens.typography.mono_family}", monospace;`,
    `  --pad-x: ${tokens.geometry.outer_padding_px}px;`,
    `  --radius: ${tokens.geometry.border_radius_px}px;`,
    `  --hairline-w: ${tokens.geometry.hairline_width_px}px;`,
    `  --accent-bar-w: 4px;`,
    `  --grain-opacity: ${tokens.geometry.grain_opacity};`,
    `  --grain-data-uri: url("${grainUri}");`,
    `  --scrim-gradient: linear-gradient(180deg, ${s0} 0%, ${s1} 28%, ${s2} 56%, ${s3} 80%, ${s4} 100%);`,
    `  --letter-spacing-bn: ${tokens.typography.letter_spacing_bn_px}px;`,
    `  --canvas-w: ${surface.width_px}px;`,
    `  --canvas-h: ${surface.height_px}px;`,
    `  --safe-top: ${surface.safe_top_px}px;`,
    `  --safe-bottom: ${surface.safe_bottom_px}px;`,
    `  --ad-slot-default-h: ${surface.ad_slot_height_px}px;`,
    `  --min-contrast-ratio: ${surface.min_contrast_ratio};`,
    `}`,
  ];

  return lines.join("\n");
}
