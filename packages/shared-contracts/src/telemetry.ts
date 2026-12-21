export type TelemetrySeverity = "INFO" | "WARNING" | "ERROR" | "FATAL";

export interface TelemetryEvent {
  service: string;
  severity: TelemetrySeverity;
  message: string;
  error_name?: string;
  stack?: string;
  org_id?: string;
  cluster_id?: string;
  correlation_id?: string;
  tags?: Record<string, string | number | boolean>;
  timestamp_utc: string;
}

const SECRET_PATTERNS: readonly RegExp[] = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /sk-[A-Za-z0-9_-]{16,}/g,
  /ghp_[A-Za-z0-9]{20,}/g,
  /EAA[A-Za-z0-9]{20,}/g,
  /eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
];

const SENSITIVE_KEY_REGEX =
  /(token|secret|password|authorization|api_?key|encrypted_access_token|token_iv|token_auth_tag|cookie)/i;

/**
 * Redact known secret formats and PII tokens from error messages and stack traces.
 */
export function scrubSensitiveText(input: string): string {
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, "[REDACTED]");
  }
  return out;
}

/**
 * Scrub sensitive keys and values recursively from structured telemetry metadata.
 */
export function scrubSensitiveTags(
  tags: Record<string, string | number | boolean>,
): Record<string, string | number | boolean> {
  const cleaned: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(tags)) {
    if (SENSITIVE_KEY_REGEX.test(key)) {
      cleaned[key] = "[REDACTED]";
    } else if (typeof value === "string") {
      cleaned[key] = scrubSensitiveText(value);
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

/**
 * Build a scrubbed, OpenTelemetry/Sentry-compatible error event tagged with `org_id` & `cluster_id`.
 */
export function buildTelemetryEvent(params: {
  service: string;
  severity?: TelemetrySeverity;
  error: unknown;
  orgId?: string;
  clusterId?: string;
  correlationId?: string;
  tags?: Record<string, string | number | boolean>;
}): TelemetryEvent {
  const errObj = params.error instanceof Error ? params.error : null;
  const rawMessage = errObj ? errObj.message : String(params.error);

  return {
    service: params.service,
    severity: params.severity ?? "ERROR",
    message: scrubSensitiveText(rawMessage),
    ...(errObj ? { error_name: errObj.name } : {}),
    ...(errObj?.stack ? { stack: scrubSensitiveText(errObj.stack) } : {}),
    ...(params.orgId !== undefined ? { org_id: params.orgId } : {}),
    ...(params.clusterId !== undefined ? { cluster_id: params.clusterId } : {}),
    ...(params.correlationId !== undefined ? { correlation_id: params.correlationId } : {}),
    ...(params.tags !== undefined ? { tags: scrubSensitiveTags(params.tags) } : {}),
    timestamp_utc: new Date().toISOString(),
  };
}

/**
 * Dispatch a scrubbed telemetry event to console JSON and optional OTLP/Sentry HTTP collector.
 * Never throws so observability outages never break production request/worker flows.
 */
export async function captureErrorEvent(params: {
  service: string;
  severity?: TelemetrySeverity;
  error: unknown;
  orgId?: string;
  clusterId?: string;
  correlationId?: string;
  tags?: Record<string, string | number | boolean>;
  endpointUrl?: string;
  fetchFn?: typeof fetch;
}): Promise<TelemetryEvent> {
  const event = buildTelemetryEvent(params);
  const endpoint = params.endpointUrl ?? process.env["OTEL_EXPORTER_OTLP_ENDPOINT"] ?? "";

  if (endpoint.startsWith("https://")) {
    const fetchFn = params.fetchFn ?? fetch;
    try {
      await fetchFn(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(event),
      });
    } catch {
      // Fail-open on telemetry transport so primary pipelines remain resilient.
    }
  }

  return event;
}
