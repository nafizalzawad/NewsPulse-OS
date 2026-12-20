import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";
import { DEFAULT_FONTS_DIR, loadFontManifest } from "./fonts-css.js";

const PORT = Number.parseInt(process.env["PORT"] ?? "4010", 10);
const HOST = process.env["HOST"] ?? "0.0.0.0";
const FONTS_DIR = process.env["NEWSPULSE_FONTS_DIR"] ?? DEFAULT_FONTS_DIR;

function getHealthPayload() {
  let fontCount = 0;
  let banglaFamilies: string[] = [];
  let fontsReady: boolean;
  try {
    const manifest = loadFontManifest(FONTS_DIR);
    fontCount = manifest.fontCount;
    banglaFamilies = [...new Set(manifest.fonts.filter((f) => f.isBangla).map((f) => f.family))];
    fontsReady = fontCount > 0 && banglaFamilies.length >= 3;
  } catch {
    fontsReady = false;
  }

  let chromiumReady: boolean;
  try {
    const chromiumExecutable = chromium.executablePath();
    chromiumReady = fs.existsSync(chromiumExecutable);
  } catch {
    chromiumReady = false;
  }

  const ok = fontsReady && chromiumReady;
  return {
    statusCode: ok ? 200 : 503,
    body: {
      status: ok ? "ok" : "degraded",
      service: "@newspulse/render-service",
      engine: "playwright-chromium-harfbuzz",
      fontsReady,
      fontCount,
      banglaFamilies,
      chromiumReady,
      timestampUtc: new Date().toISOString(),
    },
  };
}

function handleFontRequest(reqPath: string, res: http.ServerResponse): void {
  const rel = reqPath.replace(/^\/fonts\//, "");
  const safePath = path.resolve(FONTS_DIR, rel);
  if (!safePath.startsWith(path.resolve(FONTS_DIR) + path.sep) || !fs.existsSync(safePath)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }
  const ext = path.extname(safePath).toLowerCase();
  const mime =
    ext === ".woff2"
      ? "font/woff2"
      : ext === ".otf"
        ? "font/otf"
        : ext === ".ttf"
          ? "font/ttf"
          : "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": mime,
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  fs.createReadStream(safePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);

  if (req.method === "GET" && reqUrl.pathname === "/health") {
    const health = getHealthPayload();
    res.writeHead(health.statusCode, { "Content-Type": "application/json" });
    res.end(JSON.stringify(health.body));
    return;
  }

  if (req.method === "GET" && reqUrl.pathname.startsWith("/fonts/")) {
    handleFontRequest(reqUrl.pathname, res);
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(PORT, HOST, () => {
  console.warn(`[render-service] Listening on http://${HOST}:${PORT} (fontsDir=${FONTS_DIR})`);
});
