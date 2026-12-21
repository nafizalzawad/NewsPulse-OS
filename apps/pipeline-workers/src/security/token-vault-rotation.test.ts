import { randomBytes } from "node:crypto";
import { Writable } from "node:stream";
import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import { LOG_REDACTION_PATHS } from "../lib/logger.js";
import {
  runTokenRotationSweep,
  type SocialAccountRotationRecord,
  type TokenRotationAlertPayload,
  type TokenRotationRepository,
} from "./token-rotation-worker.js";
import { TokenVaultError, decryptToken, encryptToken, reencryptIfNeeded } from "./token-vault.js";

function makeKeyBase64(): string {
  return randomBytes(32).toString("base64");
}

function flipFirstByteBase64(b64: string): string {
  const buf = Buffer.from(b64, "base64");
  buf[0] = (buf[0] ?? 0) ^ 0xff;
  return buf.toString("base64");
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("AES-256-GCM Token Vault & 45-Day OAuth Rotation Worker", () => {
  it("encrypts/decrypts round-trip with unique 12-byte IVs and rejects 1-byte tampering", () => {
    const masterKey = makeKeyBase64();
    const secret = "EAAG_super_secret_meta_token_123456789";

    const enc1 = encryptToken(secret, { masterKey });
    const enc2 = encryptToken(secret, { masterKey });

    // Random 12-byte IV per encryption ensures distinct ciphertexts.
    expect(enc1.token_iv).not.toBe(enc2.token_iv);
    expect(Buffer.from(enc1.token_iv, "base64").byteLength).toBe(12);
    expect(Buffer.from(enc1.token_auth_tag, "base64").byteLength).toBe(16);

    const dec = decryptToken(enc1, { masterKey });
    expect(dec).toEqual({ plaintext: secret, usedPreviousKey: false });

    // 1-byte flip in ciphertext MUST throw immediately.
    expect(() =>
      decryptToken(
        { ...enc1, encrypted_access_token: flipFirstByteBase64(enc1.encrypted_access_token) },
        { masterKey },
      ),
    ).toThrow(TokenVaultError);

    // 1-byte flip in auth tag MUST throw immediately.
    expect(() =>
      decryptToken(
        { ...enc1, token_auth_tag: flipFirstByteBase64(enc1.token_auth_tag) },
        { masterKey },
      ),
    ).toThrow(TokenVaultError);

    // 1-byte flip in IV MUST throw immediately.
    expect(() =>
      decryptToken({ ...enc1, token_iv: flipFirstByteBase64(enc1.token_iv) }, { masterKey }),
    ).toThrow(TokenVaultError);
  });

  it("supports zero-downtime key rotation via TOKEN_ENCRYPTION_MASTER_KEY_PREV fallback", () => {
    const oldKey = makeKeyBase64();
    const newKey = makeKeyBase64();
    const secret = "linkedin_oauth_token_abcdef";

    const oldEnvelope = encryptToken(secret, { masterKey: oldKey });

    // Decrypting with only new key fails.
    expect(() => decryptToken(oldEnvelope, { masterKey: newKey })).toThrow(TokenVaultError);

    // Decrypting with PREV fallback succeeds and signals re-encryption needed.
    const rotated = reencryptIfNeeded(oldEnvelope, {
      masterKey: newKey,
      previousMasterKey: oldKey,
    });
    expect(rotated.rotated).toBe(true);
    expect(rotated.plaintext).toBe(secret);
    expect(rotated.envelope.token_iv).not.toBe(oldEnvelope.token_iv);

    // New envelope decrypts cleanly with ONLY the new key.
    expect(decryptToken(rotated.envelope, { masterKey: newKey })).toEqual({
      plaintext: secret,
      usedPreviousKey: false,
    });
  });

  it("rotates expiring Meta & LinkedIn tokens, verifies /debug_token, and never logs decrypted tokens", async () => {
    const masterKey = makeKeyBase64();
    const oldMetaToken = "META_OLD_PLAINTEXT_SECRET_XYZ";
    const newMetaToken = "META_NEW_PLAINTEXT_SECRET_999";
    const oldLiRefresh = "LI_OLD_REFRESH_SECRET_111";
    const newLiToken = "LI_NEW_ACCESS_SECRET_222";

    const accounts: SocialAccountRotationRecord[] = [
      {
        id: "acc-meta-1",
        org_id: "org-a",
        brand_id: "brand-1",
        platform: "FACEBOOK",
        external_account_id: "page-123",
        account_name: "Business Pulse BD",
        status: "ACTIVE",
        token_expires_at: "2027-01-01T00:00:00.000Z",
        last_rotated_at: null,
        ...encryptToken(oldMetaToken, { masterKey }),
      },
      {
        id: "acc-li-1",
        org_id: "org-a",
        brand_id: "brand-1",
        platform: "LINKEDIN",
        external_account_id: "12345678",
        account_name: "Business Pulse LinkedIn",
        status: "ACTIVE",
        token_expires_at: "2027-01-02T00:00:00.000Z",
        last_rotated_at: null,
        ...encryptToken("LI_OLD_ACCESS_000", { masterKey }),
        encrypted_refresh_token: encryptToken(oldLiRefresh, { masterKey }),
      },
    ];

    const logChunks: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        logChunks.push(String(chunk));
        cb();
      },
    });
    const capturedLogger = pino(
      { redact: { paths: [...LOG_REDACTION_PATHS], censor: "[Redacted]" } },
      sink,
    );

    const updatedRows: Array<{ accountId: string; tokenExpiresAtIso: string; plaintext: string }> =
      [];
    const repo: TokenRotationRepository = {
      listExpiringAccounts: async () => accounts,
      updateRotatedToken: async (params) => {
        const plain = decryptToken(params.envelope, { masterKey }).plaintext;
        updatedRows.push({
          accountId: params.accountId,
          tokenExpiresAtIso: params.tokenExpiresAtIso,
          plaintext: plain,
        });
      },
      markNeedsReauth: vi.fn(async () => undefined),
      pauseAccountPublishing: vi.fn(async () => undefined),
    };

    const fetchSpy = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/oauth/access_token?grant_type=fb_exchange_token")) {
        expect(u).toContain(encodeURIComponent(oldMetaToken));
        return jsonRes({ access_token: newMetaToken, expires_in: 5184000 });
      }
      if (u.includes("/debug_token?")) {
        expect(u).toContain(encodeURIComponent(newMetaToken));
        return jsonRes({ data: { is_valid: true, expires_at: 1804000000 } });
      }
      if (u.includes("linkedin.com/oauth/v2/accessToken")) {
        return jsonRes({ access_token: newLiToken, expires_in: 5184000 });
      }
      throw new Error(`Unexpected URL: ${u}`);
    });

    const summary = await runTokenRotationSweep({
      repo,
      vaultConfig: { masterKey },
      metaAppId: "app-id-1",
      metaAppSecret: "app-secret-1",
      linkedInClientId: "li-client",
      linkedInClientSecret: "li-secret",
      fetchFn: fetchSpy,
      log: capturedLogger,
      nowMsFn: () => Date.parse("2026-12-21T00:00:00.000Z"),
    });

    // Ensure Pino redaction strips any accidental secret fields too.
    capturedLogger.info({
      accessToken: newMetaToken,
      decryptedToken: oldMetaToken,
      refresh_token: oldLiRefresh,
      token_iv: "iv-should-redact",
      token_auth_tag: "tag-should-redact",
    });

    expect(summary).toMatchObject({
      scanned: 2,
      rotated: 2,
      needsReauth: 0,
      skipped: 0,
    });
    expect(updatedRows.map((r) => [r.accountId, r.plaintext])).toEqual([
      ["acc-meta-1", newMetaToken],
      ["acc-li-1", newLiToken],
    ]);

    const joinedLogs = logChunks.join("");
    expect(joinedLogs).not.toContain(oldMetaToken);
    expect(joinedLogs).not.toContain(newMetaToken);
    expect(joinedLogs).not.toContain(oldLiRefresh);
    expect(joinedLogs).not.toContain(newLiToken);
    expect(joinedLogs).not.toContain("iv-should-redact");
    expect(joinedLogs).not.toContain("tag-should-redact");
  });

  it("marks NEEDS_REAUTH, pauses publishing, and sends high-priority Telegram alert on failed Meta refresh", async () => {
    const masterKey = makeKeyBase64();
    const accounts: SocialAccountRotationRecord[] = [
      {
        id: "acc-meta-revoked",
        org_id: "org-a",
        brand_id: "brand-1",
        platform: "INSTAGRAM",
        external_account_id: "ig-123",
        account_name: "Business Pulse IG",
        status: "ACTIVE",
        token_expires_at: "2026-12-25T00:00:00.000Z",
        last_rotated_at: null,
        ...encryptToken("revoked_meta_tok_abc", { masterKey }),
      },
    ];

    const markNeedsReauth = vi.fn(async () => undefined);
    const pauseAccountPublishing = vi.fn(async () => undefined);
    const alerts: TokenRotationAlertPayload[] = [];

    const repo: TokenRotationRepository = {
      listExpiringAccounts: async () => accounts,
      updateRotatedToken: vi.fn(async () => undefined),
      markNeedsReauth,
      pauseAccountPublishing,
    };

    const fetchSpy = vi.fn(async () =>
      jsonRes(
        { error: { code: 190, message: "Error validating access token: session invalidated" } },
        400,
      ),
    );

    const summary = await runTokenRotationSweep({
      repo,
      vaultConfig: { masterKey },
      metaAppId: "app-id-1",
      metaAppSecret: "app-secret-1",
      dashboardBaseUrl: "https://studio.newspulse.bd",
      fetchFn: fetchSpy,
      onTelegramAlert: (alert) => {
        alerts.push(alert);
      },
      nowMsFn: () => Date.parse("2026-12-21T00:00:00.000Z"),
    });

    expect(summary).toMatchObject({ scanned: 1, rotated: 0, needsReauth: 1 });
    expect(markNeedsReauth).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: "acc-meta-revoked",
        orgId: "org-a",
      }),
    );
    expect(pauseAccountPublishing).toHaveBeenCalledWith({
      accountId: "acc-meta-revoked",
      orgId: "org-a",
      brandId: "brand-1",
      platform: "INSTAGRAM",
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.severity).toBe("HIGH");
    expect(alerts[0]?.reauthUrl).toBe(
      "https://studio.newspulse.bd/app/system?reauth=acc-meta-revoked",
    );
    expect(alerts[0]?.message).toContain("NEEDS_REAUTH");
    expect(alerts[0]?.message).not.toContain("revoked_meta_tok_abc");
  });
});
