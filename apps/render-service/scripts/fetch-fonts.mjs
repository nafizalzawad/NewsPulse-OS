import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const FONTS_DIR = path.resolve(import.meta.dirname, "../fonts");
const MANIFEST_PATH = path.join(FONTS_DIR, "manifest.json");

/**
 * Exact build-time font inventory (ZERO runtime CDN fetches).
 * Static TTF files are fetched so both Linux fontconfig (`fc-list :lang=bn`)
 * and Chromium HarfBuzz `@font-face` load identical local glyphs.
 */
const FONT_SPECS = [
  {
    family: "Hind Siliguri",
    slug: "hind-siliguri",
    weights: [400, 600, 700],
    isBangla: true,
    cssQuery: "Hind+Siliguri:wght@400;600;700",
  },
  {
    family: "Noto Sans Bengali",
    slug: "noto-sans-bengali",
    weights: [400, 600, 700, 800],
    isBangla: true,
    cssQuery: "Noto+Sans+Bengali:wght@400;600;700;800",
  },
  {
    family: "Anek Bangla",
    slug: "anek-bangla",
    weights: [500, 700, 800],
    isBangla: true,
    cssQuery: "Anek+Bangla:wght@500;700;800",
  },
  {
    family: "Plus Jakarta Sans",
    slug: "plus-jakarta-sans",
    weights: [500, 700, 800],
    isBangla: false,
    cssQuery: "Plus+Jakarta+Sans:wght@500;700;800",
  },
  {
    family: "Newsreader",
    slug: "newsreader",
    weights: [500, 600, 700],
    isBangla: false,
    cssQuery: "Newsreader:wght@500;600;700",
  },
  {
    family: "Space Grotesk",
    slug: "space-grotesk",
    weights: [500, 700],
    isBangla: false,
    cssQuery: "Space+Grotesk:wght@500;700",
  },
];

// Minimal legacy User-Agent instructs Google Fonts CSS2 API to serve direct static TTF files
// (compatible with both Linux fontconfig/fc-list AND Chromium @font-face).
const TTF_USER_AGENT = "curl/7.81.0";

function sha256Hex(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function parseFontFaceUrls(cssText) {
  const results = new Map();
  const blockRe = /@font-face\s*\{([^}]+)\}/g;
  let match;
  while ((match = blockRe.exec(cssText)) !== null) {
    const body = match[1] ?? "";
    const weightMatch = /font-weight:\s*(\d+)/.exec(body);
    const urlMatch =
      /src:\s*url\((https:\/\/[^)]+)\)\s*format\(['"]?(truetype|opentype|woff2)['"]?\)/.exec(body);
    if (weightMatch?.[1] && urlMatch?.[1]) {
      const weight = Number.parseInt(weightMatch[1], 10);
      const url = urlMatch[1];
      const format = urlMatch[2] ?? "truetype";
      // Prefer the first matching weight block (full font) if multiple appear
      if (!results.has(weight)) {
        results.set(weight, { url, format });
      }
    }
  }
  return results;
}

async function fetchBuffer(url) {
  const res = await fetch(url, { headers: { "User-Agent": TTF_USER_AGENT } });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  fs.mkdirSync(FONTS_DIR, { recursive: true });

  const existingManifest = fs.existsSync(MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"))
    : { fonts: [] };
  const existingByFile = new Map(
    (existingManifest.fonts ?? []).map((entry) => [entry.file, entry.sha256]),
  );

  const manifestEntries = [];

  for (const spec of FONT_SPECS) {
    const familyDir = path.join(FONTS_DIR, spec.slug);
    fs.mkdirSync(familyDir, { recursive: true });

    const cssUrl = `https://fonts.googleapis.com/css2?family=${spec.cssQuery}&display=block`;
    const cssText = (await fetchBuffer(cssUrl)).toString("utf8");
    const faceMap = parseFontFaceUrls(cssText);

    for (const weight of spec.weights) {
      const face = faceMap.get(weight);
      if (!face) {
        throw new Error(`Missing font-weight ${weight} for "${spec.family}" in CSS2 response`);
      }

      const ext = face.format === "woff2" ? "woff2" : face.format === "opentype" ? "otf" : "ttf";
      const fileName = `${spec.slug}-${weight}.${ext}`;
      const relFile = `${spec.slug}/${fileName}`;
      const absFile = path.join(FONTS_DIR, relFile);

      if (fs.existsSync(absFile) && existingByFile.has(relFile)) {
        const currentHash = sha256Hex(fs.readFileSync(absFile));
        if (currentHash === existingByFile.get(relFile)) {
          manifestEntries.push({
            family: spec.family,
            slug: spec.slug,
            weight,
            format: face.format,
            isBangla: spec.isBangla,
            file: relFile,
            bytes: fs.statSync(absFile).size,
            sha256: currentHash,
          });
          process.stdout.write(`[OK cached] ${relFile}\n`);
          continue;
        }
      }

      const fontBytes = await fetchBuffer(face.url);
      if (fontBytes.length < 10_000) {
        throw new Error(`Suspiciously small font file (${fontBytes.length} bytes) for ${relFile}`);
      }
      fs.writeFileSync(absFile, fontBytes);
      const hash = sha256Hex(fontBytes);

      manifestEntries.push({
        family: spec.family,
        slug: spec.slug,
        weight,
        format: face.format,
        isBangla: spec.isBangla,
        file: relFile,
        bytes: fontBytes.length,
        sha256: hash,
      });
      process.stdout.write(
        `[DOWNLOADED] ${relFile} (${fontBytes.length} bytes, sha256=${hash.slice(0, 12)}...)\n`,
      );
    }
  }

  const manifest = {
    generatedBy: "apps/render-service/scripts/fetch-fonts.mjs",
    fontCount: manifestEntries.length,
    fonts: manifestEntries,
  };
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  process.stdout.write(
    `\n[fetch-fonts] Verified ${manifestEntries.length} local font files in ${MANIFEST_PATH}\n`,
  );
}

main().catch((err) => {
  console.error("[fetch-fonts] FAILED:", err);
  process.exit(1);
});
