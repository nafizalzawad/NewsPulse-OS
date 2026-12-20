import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createR2Uploader } from "./r2-uploader.js";
import { buildRenderServer } from "./server.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "newspulse-srv-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("render-service Fastify server auth & validation", () => {
  it("exposes GET /health with RSS memory and pool stats", async () => {
    const app = buildRenderServer({
      internalServiceKey: "test-secret-key",
      uploader: createR2Uploader({ driver: "local", localStorageDir: makeTempDir() }),
    });
    const res = await app.inject({ method: "GET", url: "/health" });
    const body = res.json<{ service: string; rssMb: number; pool: unknown }>();
    expect([200, 503]).toContain(res.statusCode);
    expect(body.service).toBe("@newspulse/render-service");
    expect(typeof body.rssMb).toBe("number");
    expect(body.pool).toBeTruthy();
    await app.close();
  });

  it("rejects POST /v2/render-batch and /v2/preview without valid X-Internal-Service-Key", async () => {
    const app = buildRenderServer({
      internalServiceKey: "super-secret-internal-key",
      uploader: createR2Uploader({ driver: "local", localStorageDir: makeTempDir() }),
    });

    const missingBatch = await app.inject({
      method: "POST",
      url: "/v2/render-batch",
      payload: {},
    });
    expect(missingBatch.statusCode).toBe(401);

    const wrongPreview = await app.inject({
      method: "POST",
      url: "/v2/preview",
      headers: { "x-internal-service-key": "wrong-key" },
      payload: {},
    });
    expect(wrongPreview.statusCode).toBe(401);
    await app.close();
  });

  it("returns 400 on malformed RenderBatchV2 payload", async () => {
    const app = buildRenderServer({
      internalServiceKey: "valid-key-123",
      uploader: createR2Uploader({ driver: "local", localStorageDir: makeTempDir() }),
    });

    const res = await app.inject({
      method: "POST",
      url: "/v2/render-batch",
      headers: { "x-internal-service-key": "valid-key-123" },
      payload: { invalid: true },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: string }>().error).toBe("INVALID_RENDER_BATCH_PAYLOAD");
    await app.close();
  });
});
