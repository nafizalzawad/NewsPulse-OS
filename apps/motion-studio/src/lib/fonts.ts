import { staticFile } from "remotion";

/**
 * Offline local `@font-face` declarations loaded from `apps/motion-studio/public/fonts/`
 * (copied from verified `apps/render-service/fonts/`). ZERO external CDN fetches.
 */
export function buildLocalFontFaceCss(): string {
  const faces: ReadonlyArray<{ family: string; weight: number; file: string }> = [
    { family: "Hind Siliguri", weight: 400, file: "fonts/hind-siliguri/hind-siliguri-400.ttf" },
    { family: "Hind Siliguri", weight: 600, file: "fonts/hind-siliguri/hind-siliguri-600.ttf" },
    { family: "Hind Siliguri", weight: 700, file: "fonts/hind-siliguri/hind-siliguri-700.ttf" },
    {
      family: "Noto Sans Bengali",
      weight: 400,
      file: "fonts/noto-sans-bengali/noto-sans-bengali-400.ttf",
    },
    {
      family: "Noto Sans Bengali",
      weight: 600,
      file: "fonts/noto-sans-bengali/noto-sans-bengali-600.ttf",
    },
    {
      family: "Noto Sans Bengali",
      weight: 700,
      file: "fonts/noto-sans-bengali/noto-sans-bengali-700.ttf",
    },
    {
      family: "Noto Sans Bengali",
      weight: 800,
      file: "fonts/noto-sans-bengali/noto-sans-bengali-800.ttf",
    },
    { family: "Anek Bangla", weight: 500, file: "fonts/anek-bangla/anek-bangla-500.ttf" },
    { family: "Anek Bangla", weight: 700, file: "fonts/anek-bangla/anek-bangla-700.ttf" },
    { family: "Anek Bangla", weight: 800, file: "fonts/anek-bangla/anek-bangla-800.ttf" },
    {
      family: "Plus Jakarta Sans",
      weight: 500,
      file: "fonts/plus-jakarta-sans/plus-jakarta-sans-500.ttf",
    },
    {
      family: "Plus Jakarta Sans",
      weight: 700,
      file: "fonts/plus-jakarta-sans/plus-jakarta-sans-700.ttf",
    },
    {
      family: "Plus Jakarta Sans",
      weight: 800,
      file: "fonts/plus-jakarta-sans/plus-jakarta-sans-800.ttf",
    },
    { family: "Space Grotesk", weight: 500, file: "fonts/space-grotesk/space-grotesk-500.ttf" },
    { family: "Space Grotesk", weight: 700, file: "fonts/space-grotesk/space-grotesk-700.ttf" },
  ];

  return faces
    .map(
      (f) => `@font-face {
  font-family: "${f.family}";
  src: url("${staticFile(f.file)}") format("truetype");
  font-weight: ${f.weight};
  font-style: normal;
  font-display: block;
}`,
    )
    .join("\n");
}
