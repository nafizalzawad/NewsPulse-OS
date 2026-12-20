import type { EditorialPayload } from "@newspulse/shared-contracts";
import type { CostCircuitBreaker } from "../lib/cost-circuit-breaker.js";
import { makeJobId } from "../lib/idempotency.js";
import {
  EDITORIAL_GEMINI_RESPONSE_SCHEMA,
  buildEditorialRepairPrompt,
  buildEditorialSystemPrompt,
  buildEditorialUserPrompt,
  collectExpectedSources,
  validateEditorialDraft,
  type EditorialBrandConfig,
  type EditorialPromptClusterInput,
  type SourceAttributionRequirement,
} from "../prompts/editorial-rewriter.js";
import type { FactAuditAndRiskPayload } from "../queues/registry.js";

export const DEFAULT_EDITORIAL_MODEL = "gemini-2.5-pro";
export const DEFAULT_LLM_PRO_COST_USD = 0.008;
export const MAX_EDITORIAL_REPAIR_RETRIES = 2;

export class EditorialValidationError extends Error {
  public readonly attempts: number;
  public readonly validationErrors: readonly string[];

  constructor(message: string, attempts: number, validationErrors: readonly string[]) {
    super(message);
    this.name = "EditorialValidationError";
    this.attempts = attempts;
    this.validationErrors = validationErrors;
  }
}

export interface CreateGeneratedPostInput {
  org_id: string;
  cluster_id: string;
  brand_id: string;
  token_version: string;
  editorial_payload_jsonb: EditorialPayload;
  fact_audit_jsonb: { status: "PENDING" };
  /** Law #5 / AI safety: default-closed until Stage 4 fact audit passes. */
  risk_tier: "TIER_3_MANDATORY_HITL";
  approval_status: "PENDING";
}

export interface EditorialRepository {
  getCluster(clusterId: string, orgId: string): Promise<EditorialPromptClusterInput | null>;
  getBrand(brandId: string, orgId: string): Promise<EditorialBrandConfig | null>;
  createGeneratedPost(input: CreateGeneratedPostInput): Promise<{ id: string }>;
}

export interface FactAuditQueueProducer {
  add(name: string, data: FactAuditAndRiskPayload, opts: { jobId: string }): Promise<unknown>;
}

export interface EditorialLlmRequest {
  systemPrompt: string;
  userPrompt: string;
  responseSchema: typeof EDITORIAL_GEMINI_RESPONSE_SCHEMA;
  attempt: number;
  isRepair: boolean;
}

export interface EditorialWorkerDeps {
  repo: EditorialRepository;
  factAuditQueue: FactAuditQueueProducer;
  circuitBreaker: Pick<CostCircuitBreaker, "assertWithinDailyBudget" | "recordSpend">;
  generateJsonFn?: (request: EditorialLlmRequest) => Promise<unknown>;
  apiKey?: string;
  model?: string;
  fetchFn?: typeof fetch;
  estimatedCostPerAttemptUsd?: number;
  maxRepairRetries?: number;
  /** Optional clock override for deterministic BST timestamp tests. */
  nowFn?: () => Date;
  /** Optional map of Bangla/source aliases for cross-lingual attribution verification. */
  sourceAliases?: Readonly<Record<string, readonly string[]>>;
}

export interface EditorialRewriteResult {
  generatedPostId: string;
  clusterId: string;
  brandId: string;
  tokenVersion: string;
  attempts: number;
  repaired: boolean;
  approvalStatus: "PENDING";
  factAuditJobId: string;
  payload: EditorialPayload;
}

/**
 * Format a UTC Date as Asia/Dhaka BST ISO string (`YYYY-MM-DDTHH:mm:ss+06:00`).
 */
export function formatBstTimestamp(date: Date): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "00";
  const hour = pick("hour") === "24" ? "00" : pick("hour");
  return `${pick("year")}-${pick("month")}-${pick("day")}T${hour}:${pick("minute")}:${pick("second")}+06:00`;
}

async function invokeGeminiProJson(
  request: EditorialLlmRequest,
  deps: EditorialWorkerDeps,
): Promise<unknown> {
  if (deps.generateJsonFn) {
    return deps.generateJsonFn(request);
  }
  const apiKey = deps.apiKey ?? process.env["GEMINI_API_KEY"] ?? "";
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured for Stage 3 editorial rewriting");
  }
  const model = deps.model ?? process.env["LLM_PRO_MODEL"] ?? DEFAULT_EDITORIAL_MODEL;
  const fetchFn = deps.fetchFn ?? fetch;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetchFn(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: request.systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: request.userPrompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: request.responseSchema,
        temperature: request.isRepair ? 0 : 0.25,
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`Gemini pro editorial request failed (${res.status})`);
  }
  const payload = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  return JSON.parse(text);
}

function attachSourceAliases(
  sources: SourceAttributionRequirement[],
  aliasMap?: Readonly<Record<string, readonly string[]>>,
): SourceAttributionRequirement[] {
  if (!aliasMap) return sources;
  return sources.map((src) => {
    const aliases = aliasMap[src.source_name];
    return aliases ? { source_name: src.source_name, aliases } : src;
  });
}

/**
 * Process a single `generate-editorial` job through Stage 3:
 * 1. Load `story_clusters.merged_facts_jsonb` and target brand persona/language mode
 * 2. Call high-capability LLM (`llm_pro`) with strict JSON Schema & Design-System-Lock prompt
 * 3. Validate via `EditorialPayloadSchema.strict()` + studio budgets + emoji/font/source guards
 * 4. Automatic repair loop (max 2 retries), feeding exact Zod/validation errors back to LLM
 * 5. Persist draft to `generated_posts` with `approval_status = 'PENDING'`
 * 6. Enqueue idempotent `fact-audit-and-risk` job
 */
export async function processEditorialRewrite(
  clusterId: string,
  brandId: string,
  orgId: string,
  correlationId: string,
  deps: EditorialWorkerDeps,
): Promise<EditorialRewriteResult> {
  const [cluster, brand] = await Promise.all([
    deps.repo.getCluster(clusterId, orgId),
    deps.repo.getBrand(brandId, orgId),
  ]);
  if (!cluster) {
    throw new Error(`story_cluster not found: ${clusterId} (org=${orgId})`);
  }
  if (!brand) {
    throw new Error(`brand not found: ${brandId} (org=${orgId})`);
  }

  const maxRetries = deps.maxRepairRetries ?? MAX_EDITORIAL_REPAIR_RETRIES;
  const maxAttempts = 1 + Math.max(0, maxRetries);
  const costPerAttempt = deps.estimatedCostPerAttemptUsd ?? DEFAULT_LLM_PRO_COST_USD;
  const publishedTimestampBst = formatBstTimestamp((deps.nowFn ?? (() => new Date()))());

  const systemPrompt = buildEditorialSystemPrompt(brand);
  const baseUserPrompt = buildEditorialUserPrompt(cluster, brand, publishedTimestampBst);
  const expectedSources = attachSourceAliases(
    collectExpectedSources(cluster.merged_facts_jsonb),
    deps.sourceAliases,
  );

  let currentUserPrompt = baseUserPrompt;
  let lastErrors: string[] = [];
  let validatedPayload: EditorialPayload | null = null;
  let attemptsUsed = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    attemptsUsed = attempt;
    await deps.circuitBreaker.assertWithinDailyBudget(orgId, "llm_pro", costPerAttempt);

    const rawJson = await invokeGeminiProJson(
      {
        systemPrompt,
        userPrompt: currentUserPrompt,
        responseSchema: EDITORIAL_GEMINI_RESPONSE_SCHEMA,
        attempt,
        isRepair: attempt > 1,
      },
      deps,
    );

    await deps.circuitBreaker.recordSpend(orgId, "llm_pro", costPerAttempt);

    const validation = validateEditorialDraft(rawJson, {
      languageMode: brand.language_mode,
      expectedSources,
    });

    if (validation.ok) {
      validatedPayload = validation.data;
      break;
    }

    lastErrors = validation.errors;
    if (attempt < maxAttempts) {
      currentUserPrompt = buildEditorialRepairPrompt({
        previousOutput: rawJson,
        validationErrors: validation.errors,
        originalUserPrompt: baseUserPrompt,
      });
    }
  }

  if (!validatedPayload) {
    throw new EditorialValidationError(
      `Editorial draft failed validation after ${attemptsUsed} attempt(s): ${lastErrors.join("; ")}`,
      attemptsUsed,
      lastErrors,
    );
  }

  const created = await deps.repo.createGeneratedPost({
    org_id: orgId,
    cluster_id: cluster.id,
    brand_id: brand.id,
    token_version: brand.token_version,
    editorial_payload_jsonb: validatedPayload,
    fact_audit_jsonb: { status: "PENDING" },
    risk_tier: "TIER_3_MANDATORY_HITL",
    approval_status: "PENDING",
  });

  const factAuditJobId = makeJobId("audit", [orgId, cluster.id, brand.id, created.id]);
  await deps.factAuditQueue.add(
    "fact-audit-and-risk",
    {
      org_id: orgId,
      cluster_id: cluster.id,
      generated_post_id: created.id,
      correlation_id: correlationId,
    },
    { jobId: factAuditJobId },
  );

  return {
    generatedPostId: created.id,
    clusterId: cluster.id,
    brandId: brand.id,
    tokenVersion: brand.token_version,
    attempts: attemptsUsed,
    repaired: attemptsUsed > 1,
    approvalStatus: "PENDING",
    factAuditJobId,
    payload: validatedPayload,
  };
}

/**
 * Fan out one story cluster across multiple target brands (e.g., Bangla flagship + English business desk).
 */
export async function runMultiBrandEditorialFanOut(
  clusterId: string,
  brandIds: readonly string[],
  orgId: string,
  correlationId: string,
  deps: EditorialWorkerDeps,
): Promise<EditorialRewriteResult[]> {
  const results: EditorialRewriteResult[] = [];
  for (const brandId of brandIds) {
    results.push(await processEditorialRewrite(clusterId, brandId, orgId, correlationId, deps));
  }
  return results;
}
