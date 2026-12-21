import pino, { type Logger, type LoggerOptions } from "pino";

export interface JobLogContext {
  correlation_id?: string;
  org_id?: string;
  cluster_id?: string;
  job_id?: string;
  queue?: string;
}

/**
 * Automatic deep redaction of secrets, tokens, passwords, and API keys from JSON logs.
 */
export const LOG_REDACTION_PATHS: readonly string[] = [
  "apiKey",
  "api_key",
  "token",
  "accessToken",
  "access_token",
  "authorization",
  "secret",
  "password",
  "REDIS_PASSWORD",
  "SUPABASE_SERVICE_ROLE_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "ANTHROPIC_API_KEY",
  "FIRECRAWL_API_KEY",
  "TELEGRAM_BOT_TOKEN",
  "META_ACCESS_TOKEN",
  "ENCRYPTION_MASTER_KEY",
  "TOKEN_ENCRYPTION_MASTER_KEY",
  "TOKEN_ENCRYPTION_MASTER_KEY_PREV",
  "R2_SECRET_ACCESS_KEY",
  "encrypted_access_token",
  "token_iv",
  "token_auth_tag",
  "refreshToken",
  "refresh_token",
  "decryptedToken",
  "refreshedToken",
  "plainToken",
  "newToken",
  "*.apiKey",
  "*.api_key",
  "*.token",
  "*.accessToken",
  "*.access_token",
  "*.refreshToken",
  "*.refresh_token",
  "*.decryptedToken",
  "*.refreshedToken",
  "*.plainToken",
  "*.newToken",
  "*.authorization",
  "*.secret",
  "*.password",
  "*.encrypted_access_token",
  "*.token_iv",
  "*.token_auth_tag",
  "headers.authorization",
  'headers["x-internal-service-key"]',
  "headers['x-internal-service-key']",
];

export function createRootLogger(options: Partial<LoggerOptions> = {}): Logger {
  return pino({
    level: process.env["LOG_LEVEL"] ?? "info",
    base: { service: "@newspulse/pipeline-workers" },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [...LOG_REDACTION_PATHS],
      censor: "[Redacted]",
    },
    ...options,
  });
}

export const logger: Logger = createRootLogger();

/**
 * Bind structured correlation, tenant, cluster, and job identifiers to a child logger.
 */
export function createJobLogger(ctx: JobLogContext, parent: Logger = logger): Logger {
  const bindings: Record<string, string> = {};
  if (ctx.correlation_id) bindings["correlation_id"] = ctx.correlation_id;
  if (ctx.org_id) bindings["org_id"] = ctx.org_id;
  if (ctx.cluster_id) bindings["cluster_id"] = ctx.cluster_id;
  if (ctx.job_id) bindings["job_id"] = ctx.job_id;
  if (ctx.queue) bindings["queue"] = ctx.queue;
  return parent.child(bindings);
}
