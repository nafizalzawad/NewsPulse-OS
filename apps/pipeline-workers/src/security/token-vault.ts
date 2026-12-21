import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const AES_GCM_ALGORITHM = "aes-256-gcm" as const;
export const MASTER_KEY_BYTES = 32;
export const GCM_IV_BYTES = 12;
export const GCM_AUTH_TAG_BYTES = 16;

export const TOKEN_KEY_ENV = "TOKEN_ENCRYPTION_MASTER_KEY";
export const TOKEN_KEY_PREV_ENV = "TOKEN_ENCRYPTION_MASTER_KEY_PREV";

/**
 * Matches the `public.social_accounts` encrypted column trio exactly.
 */
export interface EncryptedTokenRecord {
  encrypted_access_token: string;
  token_iv: string;
  token_auth_tag: string;
}

export interface DecryptTokenResult {
  plaintext: string;
  usedPreviousKey: boolean;
}

export interface TokenVaultConfig {
  /** Base64 or 64-char hex 32-byte master key. Defaults to `TOKEN_ENCRYPTION_MASTER_KEY`. */
  masterKey?: string;
  /** Optional previous 32-byte master key for zero-downtime key rotation. */
  previousMasterKey?: string;
}

export class TokenVaultError extends Error {
  public readonly code:
    "INVALID_KEY" | "MISSING_KEY" | "MALFORMED_ENVELOPE" | "DECRYPTION_FAILED" | "EMPTY_PLAINTEXT";

  constructor(
    code:
      | "INVALID_KEY"
      | "MISSING_KEY"
      | "MALFORMED_ENVELOPE"
      | "DECRYPTION_FAILED"
      | "EMPTY_PLAINTEXT",
    message: string,
  ) {
    super(message);
    this.name = "TokenVaultError";
    this.code = code;
  }
}

/**
 * Parse a 32-byte master key from either 64-char hex or base64 encoding.
 */
export function parseMasterKey(rawKey: string | undefined, envLabel: string): Buffer {
  const clean = rawKey?.trim() ?? "";
  if (!clean) {
    throw new TokenVaultError(
      "MISSING_KEY",
      `Missing required 32-byte encryption key: ${envLabel}`,
    );
  }

  let keyBuf: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(clean)) {
    keyBuf = Buffer.from(clean, "hex");
  } else {
    keyBuf = Buffer.from(clean, "base64");
  }

  if (keyBuf.byteLength !== MASTER_KEY_BYTES) {
    throw new TokenVaultError(
      "INVALID_KEY",
      `Encryption key ${envLabel} must decode to exactly ${MASTER_KEY_BYTES} bytes (got ${keyBuf.byteLength})`,
    );
  }
  return keyBuf;
}

function resolveVaultKeys(config: TokenVaultConfig = {}): {
  currentKey: Buffer;
  previousKey: Buffer | null;
} {
  const rawCurrent = config.masterKey ?? process.env[TOKEN_KEY_ENV];
  const currentKey = parseMasterKey(rawCurrent, TOKEN_KEY_ENV);

  const rawPrev = config.previousMasterKey ?? process.env[TOKEN_KEY_PREV_ENV];
  const previousKey = rawPrev?.trim() ? parseMasterKey(rawPrev, TOKEN_KEY_PREV_ENV) : null;

  return { currentKey, previousKey };
}

function decodeBase64Field(value: string, label: string, expectedBytes?: number): Buffer {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TokenVaultError("MALFORMED_ENVELOPE", `Encrypted envelope missing ${label}`);
  }
  const buf = Buffer.from(value, "base64");
  if (buf.byteLength === 0) {
    throw new TokenVaultError("MALFORMED_ENVELOPE", `Encrypted envelope has empty ${label}`);
  }
  if (expectedBytes !== undefined && buf.byteLength !== expectedBytes) {
    throw new TokenVaultError(
      "MALFORMED_ENVELOPE",
      `Encrypted envelope ${label} must be ${expectedBytes} bytes (got ${buf.byteLength})`,
    );
  }
  return buf;
}

function decryptWithSingleKey(record: EncryptedTokenRecord, key: Buffer, aad?: string): string {
  const ciphertext = decodeBase64Field(record.encrypted_access_token, "encrypted_access_token");
  const iv = decodeBase64Field(record.token_iv, "token_iv", GCM_IV_BYTES);
  const authTag = decodeBase64Field(record.token_auth_tag, "token_auth_tag", GCM_AUTH_TAG_BYTES);

  const decipher = createDecipheriv(AES_GCM_ALGORITHM, key, iv, {
    authTagLength: GCM_AUTH_TAG_BYTES,
  });
  if (aad !== undefined) {
    decipher.setAAD(Buffer.from(aad, "utf8"));
  }
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

/**
 * Encrypt an OAuth access/refresh token using Node.js native AES-256-GCM
 * with a cryptographically random 12-byte IV per encryption.
 */
export function encryptToken(
  plaintext: string,
  config: TokenVaultConfig = {},
  aad?: string,
): EncryptedTokenRecord {
  if (!plaintext || plaintext.length === 0) {
    throw new TokenVaultError("EMPTY_PLAINTEXT", "Cannot encrypt an empty token string");
  }
  const { currentKey } = resolveVaultKeys(config);
  const iv = randomBytes(GCM_IV_BYTES);
  const cipher = createCipheriv(AES_GCM_ALGORITHM, currentKey, iv, {
    authTagLength: GCM_AUTH_TAG_BYTES,
  });
  if (aad !== undefined) {
    cipher.setAAD(Buffer.from(aad, "utf8"));
  }
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encrypted_access_token: encrypted.toString("base64"),
    token_iv: iv.toString("base64"),
    token_auth_tag: authTag.toString("base64"),
  };
}

/**
 * Decrypt an AES-256-GCM token envelope. Supports zero-downtime key rotation:
 * attempts `TOKEN_ENCRYPTION_MASTER_KEY` first, then falls back to
 * `TOKEN_ENCRYPTION_MASTER_KEY_PREV` (returning `usedPreviousKey: true`).
 * Any tampered ciphertext, IV, auth tag, or AAD throws `TokenVaultError` immediately.
 */
export function decryptToken(
  record: EncryptedTokenRecord,
  config: TokenVaultConfig = {},
  aad?: string,
): DecryptTokenResult {
  const { currentKey, previousKey } = resolveVaultKeys(config);

  try {
    return {
      plaintext: decryptWithSingleKey(record, currentKey, aad),
      usedPreviousKey: false,
    };
  } catch (err) {
    if (err instanceof TokenVaultError && err.code === "MALFORMED_ENVELOPE") {
      throw err;
    }
    if (!previousKey) {
      throw new TokenVaultError(
        "DECRYPTION_FAILED",
        "Token authentication or decryption failed under current master key",
      );
    }
  }

  try {
    return {
      plaintext: decryptWithSingleKey(record, previousKey, aad),
      usedPreviousKey: true,
    };
  } catch {
    throw new TokenVaultError(
      "DECRYPTION_FAILED",
      "Token authentication or decryption failed under both current and previous master keys",
    );
  }
}

/**
 * Zero-downtime envelope rotation helper: decrypts with fallback to `PREV`
 * and re-encrypts with a fresh 12-byte IV under the current master key if needed.
 */
export function reencryptIfNeeded(
  record: EncryptedTokenRecord,
  config: TokenVaultConfig = {},
  aad?: string,
): { plaintext: string; rotated: boolean; envelope: EncryptedTokenRecord } {
  const { plaintext, usedPreviousKey } = decryptToken(record, config, aad);
  if (!usedPreviousKey) {
    return { plaintext, rotated: false, envelope: record };
  }
  return {
    plaintext,
    rotated: true,
    envelope: encryptToken(plaintext, config, aad),
  };
}
