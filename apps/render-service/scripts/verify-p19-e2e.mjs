import crypto from "node:crypto";
import fs from "node:fs";

const BASE_URL = process.env["RENDER_SERVICE_URL"] ?? "http://127.0.0.1:4010";
const SERVICE_KEY = process.env["RENDER_INTERNAL_SERVICE_KEY"] ?? "p19-e2e-internal-key";

// Parse JPEG width/height directly from SOF0/SOF2 marker bytes (zero extra native deps).
function readJpegDimensions(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) {
    throw new Error("Buffer is not a valid JPEG (missing SOI marker)");
  }
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    if (marker === 0xc0 || marker === 0xc2) {
      const height = buf.readUInt16BE(offset + 5);
      const width = buf.readUInt16BE(offset + 7);
      return { width, height };
    }
    if (marker === 0xd9 || marker === 0xda) {
      break;
    }
    const segmentLen = buf.readUInt16BE(offset + 2);
    offset += 2 + segmentLen;
  }
  throw new Error("Could not find JPEG SOF marker");
}

// Exact v2.0 3-platform blueprint contract:
// bKash on IG Magazine (4:5) & X Split-Pane (16:9) + City Bank on LinkedIn Editorial Paper (4:5)
const BLUEPRINT_V2_BATCH = {
  render_batch_id: "b1000000-0000-4000-8000-000000000019",
  cluster_id: "c2000000-0000-4000-8000-000000000019",
  brand_id: "d3000000-0000-4000-8000-000000000019",
  brand_design_tokens_version: "2.4.0",
  editorial_payload: {
    language: "BN",
    category: "Economy",
    kicker: "অর্থনীতি",
    headline: "বাংলাদেশ ব্যাংকের নতুন নীতিমালায় রপ্তানি প্রবৃদ্ধি ১২% বেড়েছে",
    highlight_token: "১২% বৃদ্ধি",
    executive_bullets: [
      "গত প্রান্তিকে রপ্তানি আয় রেকর্ড উচ্চতায় পৌঁছেছে",
      "প্রবাসী আয়ে স্থিতিশীল প্রবৃদ্ধি বজায় রয়েছে",
      "বৈদেশিক মুদ্রার রিজার্ভ চাপ অনেকটাই কমে এসেছে",
    ],
    source_credit: "Bangladesh Bank",
    published_timestamp_bst: "2026-12-20T21:00:00+06:00",
    caption_text: "বিস্তারিত তথ্য ও বিশ্লেষণ দেখুন আমাদের পরবর্তী প্রতিবেদনে।",
    hashtags: ["#Bangladesh", "#Economy"],
  },
  visual_asset: {
    asset_url: "https://media.newspulse.example/assets/dhaka-financial-district.jpg",
    focal_point: { x: 0.5, y: 0.35 },
    asset_license_tier: "OWNED_ORIGINAL",
    alt_text: "Dhaka financial skyline",
  },
  platform_targets: [
    {
      adapter_id: "ig_magazine_4_5_v2",
      ad_decision: {
        active: true,
        flight_id: "a7000000-0000-4000-8000-000000000001",
        creative_kit_id: "a5000000-0000-4000-8000-000000000001",
        inventory_format: "FOOTER_LOCKUP",
        slot_height_px: 116,
        lockup_label: "PRESENTED BY",
        resolved_logo_svg_url: "https://assets.newspulse.example/sponsors/bkash/logo-on-dark.svg",
        brand_accent_hex: "#E2136E",
        surface_tint_hex: "#1F0814",
        max_logo_height_px: 46,
        clearspace_px: 16,
      },
    },
    {
      adapter_id: "x_split_pane_16_9_v2",
      ad_decision: {
        active: true,
        flight_id: "a7000000-0000-4000-8000-000000000001",
        creative_kit_id: "a5000000-0000-4000-8000-000000000001",
        inventory_format: "FOOTER_LOCKUP",
        slot_height_px: 84,
        lockup_label: "PRESENTED BY",
        resolved_logo_svg_url: "https://assets.newspulse.example/sponsors/bkash/logo-on-dark.svg",
        brand_accent_hex: "#E2136E",
        surface_tint_hex: "#1F0814",
        max_logo_height_px: 40,
        clearspace_px: 12,
      },
    },
    {
      adapter_id: "li_editorial_paper_4_5_v2",
      ad_decision: {
        active: true,
        flight_id: "a7000000-0000-4000-8000-000000000002",
        creative_kit_id: "a5000000-0000-4000-8000-000000000002",
        inventory_format: "HEADER_STRIPE",
        slot_height_px: 72,
        lockup_label: "MARKET BRIEF POWERED BY",
        resolved_logo_svg_url:
          "https://assets.newspulse.example/sponsors/city-bank/logo-on-light.svg",
        brand_accent_hex: "#B91C1C",
        surface_tint_hex: "#F7F6F2",
        max_logo_height_px: 40,
        clearspace_px: 12,
      },
    },
  ],
};

async function main() {
  // 1. Health check
  const healthRes = await fetch(`${BASE_URL}/health`);
  if (!healthRes.ok) {
    throw new Error(`/health returned ${healthRes.status}`);
  }
  const health = await healthRes.json();
  if (!health.fontsReady || !health.chromiumReady || typeof health.rssMb !== "number") {
    throw new Error(`Invalid /health payload: ${JSON.stringify(health)}`);
  }
  process.stdout.write(
    `[PASS] GET /health -> status=${health.status}, fonts=${health.fontCount}, bn=${health.banglaFamilies.join(",")}, rss=${health.rssMb}MB\n`,
  );

  // 2. Auth guard check
  const unauthRes = await fetch(`${BASE_URL}/v2/render-batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(BLUEPRINT_V2_BATCH),
  });
  if (unauthRes.status !== 401) {
    throw new Error(`Expected 401 without service key, got ${unauthRes.status}`);
  }
  process.stdout.write(
    "[PASS] POST /v2/render-batch rejects missing X-Internal-Service-Key (401)\n",
  );

  // 3. Full 3-platform blueprint render batch (bKash IG + bKash X + City Bank LI)
  const batchRes = await fetch(`${BASE_URL}/v2/render-batch`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Service-Key": SERVICE_KEY,
    },
    body: JSON.stringify(BLUEPRINT_V2_BATCH),
  });
  if (!batchRes.ok) {
    const errText = await batchRes.text();
    throw new Error(`POST /v2/render-batch failed (${batchRes.status}): ${errText}`);
  }
  const batch = await batchRes.json();
  if (batch.totalCardsRendered !== 3 || batch.results.length !== 3) {
    throw new Error(`Expected 3 rendered cards, got ${batch.totalCardsRendered}`);
  }

  const expectedDims = new Map([
    ["ig_magazine_4_5_v2", { width: 1080, height: 1350 }],
    ["x_split_pane_16_9_v2", { width: 1600, height: 900 }],
    ["li_editorial_paper_4_5_v2", { width: 1200, height: 1500 }],
  ]);

  for (const item of batch.results) {
    const exp = expectedDims.get(item.adapterId);
    const artifactRes = await fetch(item.primaryAsset.publicUrl);
    if (!artifactRes.ok) {
      throw new Error(
        `Failed to fetch artifact ${item.primaryAsset.publicUrl}: ${artifactRes.status}`,
      );
    }
    const bytes = Buffer.from(await artifactRes.arrayBuffer());
    const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
    if (sha256 !== item.primaryAsset.sha256Hash || sha256 !== item.telemetry.verifiedHash) {
      throw new Error(`SHA-256 mismatch for ${item.adapterId}`);
    }
    const dims = readJpegDimensions(bytes);
    if (!exp || dims.width !== exp.width || dims.height !== exp.height) {
      throw new Error(
        `${item.adapterId} dim mismatch: got ${dims.width}x${dims.height}, expected ${exp?.width}x${exp?.height}`,
      );
    }
    process.stdout.write(
      `[PASS] ${item.adapterId}: ${dims.width}x${dims.height} JPEG, ${bytes.byteLength}B, ${item.telemetry.renderDurationMs}ms, font=${item.telemetry.finalHeadlineFontSizePx}px, sha256=${sha256.slice(0, 12)}...\n`,
    );
  }

  if (batch.averageDurationMsPerCard >= 2500) {
    throw new Error(
      `Average render time ${batch.averageDurationMsPerCard}ms/card exceeded 2500ms budget!`,
    );
  }
  process.stdout.write(
    `[PASS] Batch average render time: ${batch.averageDurationMsPerCard}ms/card (< 2500ms gate)\n`,
  );

  // 4. Preview endpoint (in-memory base64, zero storage write)
  const previewRes = await fetch(`${BASE_URL}/v2/preview`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Service-Key": SERVICE_KEY,
    },
    body: JSON.stringify({
      ...BLUEPRINT_V2_BATCH,
      platform_targets: [BLUEPRINT_V2_BATCH.platform_targets[0]],
    }),
  });
  if (!previewRes.ok) {
    throw new Error(`POST /v2/preview failed (${previewRes.status}): ${await previewRes.text()}`);
  }
  const preview = await previewRes.json();
  if (!preview.previews?.[0]?.dataUrl?.startsWith("data:image/jpeg;base64,")) {
    throw new Error("Invalid /v2/preview dataUrl response");
  }
  const previewBytes = Buffer.from(preview.previews[0].base64Data, "base64");
  const pDims = readJpegDimensions(previewBytes);
  process.stdout.write(
    `[PASS] POST /v2/preview -> ${pDims.width}x${pDims.height} in-memory base64 (${previewBytes.byteLength}B, ${preview.totalDurationMs}ms)\n`,
  );

  const storageSummaryPath = process.env["SAVE_E2E_SUMMARY"];
  if (storageSummaryPath) {
    fs.writeFileSync(storageSummaryPath, JSON.stringify({ health, batch }, null, 2));
  }
  process.stdout.write("\n[verify-p19-e2e] ALL CHECKS PASSED\n");
}

main().catch((err) => {
  console.error("[verify-p19-e2e] FAILED:", err);
  process.exit(1);
});
