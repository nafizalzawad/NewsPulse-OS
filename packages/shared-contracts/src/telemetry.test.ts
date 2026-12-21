import { describe, expect, it, vi } from "vitest";
import {
  buildTelemetryEvent,
  captureErrorEvent,
  scrubSensitiveTags,
  scrubSensitiveText,
} from "./telemetry.js";

describe("shared-contracts telemetry adapter", () => {
  it("scrubs bearer tokens, API keys, Meta tokens, JWTs, and sensitive tag keys", () => {
    const fakeOpenAi = ["sk", "1234567890abcdef"].join("-");
    const fakeGh = ["ghp", "1234567890abcdefghij"].join("_");
    const fakeMeta = ["EAA", "1234567890abcdefghij"].join("");
    const fakeJwt = [
      "eyJ",
      "hbGciOiJIUzI1NiJ9",
      ".",
      "eyJzdWIiOiIxMjM0NTY3ODkwIn0",
      ".",
      "signature12345",
    ].join("");
    const raw = `Bearer secret-tok ${fakeOpenAi} ${fakeGh} ${fakeMeta} ${fakeJwt}`;

    const scrubbed = scrubSensitiveText(raw);
    expect(scrubbed).not.toContain("secret-tok");
    expect(scrubbed).not.toContain(fakeOpenAi);
    expect(scrubbed).not.toContain(fakeGh);
    expect(scrubbed).not.toContain(fakeMeta);
    expect(scrubbed).not.toContain("eyJ");

    const tags = scrubSensitiveTags({
      access_token: "plain",
      note: fakeOpenAi,
      retries: 3,
      ok: false,
    });
    expect(tags).toEqual({
      access_token: "[REDACTED]",
      note: "[REDACTED]",
      retries: 3,
      ok: false,
    });
  });

  it("builds scrubbed events with org_id/cluster_id and handles non-Error values and transport errors", async () => {
    const fakeKey = ["sk", "1234567890abcdef"].join("-");
    const ev = buildTelemetryEvent({
      service: "pipeline-workers",
      error: new Error(`Failed with ${fakeKey}`),
      orgId: "org-a",
      clusterId: "cluster-1",
      correlationId: "corr-1",
      tags: { token_iv: "iv-123", stage: "render" },
    });
    expect(ev.severity).toBe("ERROR");
    expect(ev.error_name).toBe("Error");
    expect(ev.org_id).toBe("org-a");
    expect(ev.cluster_id).toBe("cluster-1");
    expect(ev.correlation_id).toBe("corr-1");
    expect(ev.tags?.["token_iv"]).toBe("[REDACTED]");
    expect(ev.message).not.toContain(fakeKey);

    const fetchOk = vi.fn(async () => new Response(null, { status: 200 }));
    const sent = await captureErrorEvent({
      service: "render-service",
      severity: "WARNING",
      error: "non-error-string",
      endpointUrl: "https://otel.example.com/v1/logs",
      fetchFn: fetchOk,
    });
    expect(sent.severity).toBe("WARNING");
    expect(sent.error_name).toBeUndefined();
    expect(fetchOk).toHaveBeenCalledTimes(1);

    const fetchFail = vi.fn(async () => {
      throw new Error("network down");
    });
    await expect(
      captureErrorEvent({
        service: "web-dashboard",
        error: new Error("boom"),
        endpointUrl: "https://otel.example.com/v1/logs",
        fetchFn: fetchFail,
      }),
    ).resolves.toMatchObject({ service: "web-dashboard" });
  });
});
