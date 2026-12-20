import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export interface BundledFontEntry {
  family: string;
  slug: string;
  weight: number;
  format: "truetype" | "opentype" | "woff2";
  isBangla: boolean;
  file: string;
  bytes: number;
  sha256: string;
}

export interface FontManifest {
  generatedBy: string;
  fontCount: number;
  fonts: BundledFontEntry[];
}

export interface FontCssOptions {
  /** Base directory containing bundled fonts + manifest.json */
  fontsDir?: string;
  /** Optional local HTTP base URL (e.g., "http://127.0.0.1:4010/fonts"). Uses file:// if omitted. */
  httpBaseUrl?: string;
}

export const DEFAULT_FONTS_DIR = path.resolve(import.meta.dirname, "../fonts");

export const BANGLA_DISPLAY_FALLBACK_STACK =
  '"Li Ador Noirrit", "Hind Siliguri", "Noto Sans Bengali", sans-serif' as const;

export const BANGLA_BODY_FALLBACK_STACK =
  '"Hind Siliguri", "Noto Sans Bengali", "Anek Bangla", sans-serif' as const;

const LI_ADOR_NOIRRIT_DROP_IN: ReadonlyArray<{ weight: number; file: string }> = [
  { weight: 400, file: "li-ador-noirrit/LiAdorNoirrit-Regular.ttf" },
  { weight: 600, file: "li-ador-noirrit/LiAdorNoirrit-SemiBold.ttf" },
  { weight: 700, file: "li-ador-noirrit/LiAdorNoirrit-Bold.ttf" },
];

export function loadFontManifest(fontsDir: string = DEFAULT_FONTS_DIR): FontManifest {
  const manifestPath = path.join(fontsDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing local font manifest at ${manifestPath}`);
  }
  return JSON.parse(fs.readFileSync(manifestPath, "utf8")) as FontManifest;
}

function resolveFontSrcUrl(relFile: string, fontsDir: string, httpBaseUrl?: string): string {
  if (httpBaseUrl) {
    const cleanBase = httpBaseUrl.replace(/\/+$/, "");
    return `${cleanBase}/${relFile.replace(/\\/g, "/")}`;
  }
  return pathToFileURL(path.join(fontsDir, relFile)).href;
}

/**
 * Build deterministic offline @font-face declarations referencing strictly local
 * filesystem or localhost font URLs. ZERO external CDN references are ever emitted.
 */
export function buildLocalFontsCss(options?: FontCssOptions): string {
  const fontsDir = options?.fontsDir ?? DEFAULT_FONTS_DIR;
  const manifest = loadFontManifest(fontsDir);

  const blocks: string[] = [];

  for (const entry of manifest.fonts) {
    const srcUrl = resolveFontSrcUrl(entry.file, fontsDir, options?.httpBaseUrl);
    blocks.push(
      [
        "@font-face {",
        `  font-family: "${entry.family}";`,
        "  font-style: normal;",
        `  font-weight: ${entry.weight};`,
        "  font-display: block;",
        `  src: url("${srcUrl}") format("${entry.format}");`,
        "}",
      ].join("\n"),
    );
  }

  // Optional licensed Li Ador Noirrit drop-in slot
  for (const dropIn of LI_ADOR_NOIRRIT_DROP_IN) {
    const absPath = path.join(fontsDir, dropIn.file);
    if (fs.existsSync(absPath)) {
      const srcUrl = resolveFontSrcUrl(dropIn.file, fontsDir, options?.httpBaseUrl);
      blocks.push(
        [
          "@font-face {",
          '  font-family: "Li Ador Noirrit";',
          "  font-style: normal;",
          `  font-weight: ${dropIn.weight};`,
          "  font-display: block;",
          `  src: url("${srcUrl}") format("truetype");`,
          "}",
        ].join("\n"),
      );
    }
  }

  // Enforce zero letter-spacing on Bangla runs globally
  blocks.push(
    [
      '[lang="bn"], .bn-text {',
      "  letter-spacing: 0;",
      "  font-kerning: normal;",
      "  font-variant-ligatures: normal;",
      "}",
    ].join("\n"),
  );

  return blocks.join("\n\n");
}
