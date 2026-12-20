import {
  FactAuditResultSchema,
  type EditorialPayload,
  type FactAuditResult,
  type RiskTier,
} from "@newspulse/shared-contracts";
import type { CostCircuitBreaker } from "../lib/cost-circuit-breaker.js";
import type { ExtractedFactsBundle } from "../lib/fact-extractor.js";
import { makeJobId } from "../lib/idempotency.js";
import {
  runNumericAndQuoteGuard,
  type NumericGuardResult,
  type NumericMismatch,
} from "../lib/numeric-guard.js";
import {
  PASS_B_GEMINI_RESPONSE_SCHEMA,
  PassBFactAuditSchema,
  buildFactAuditorSystemPrompt,
  buildFactAuditorUserPrompt,
  type PassBFactAudit,
} from "../prompts/fact-auditor.js";
import type { ResolveVisualAndRenderPayload } from "../queues/registry.js";

export const DEFAULT_AUDITOR_MODEL = "gemini-2.0-flash";
export const DEFAULT_AUDITOR_COST_USD = 0.001;
export const MIN_PASS_B_FIDELITY_SCORE = 0.995;
export const MIN_SPONSOR_SAFE_CONFIDENCE = 0.9;

export interface GeneratedPostForAudit {
  id: string;
  org_id: string;
  cluster_id: string;
  brand_id: string;
  editorial_payload_jsonb: EditorialPayload;
}

export interface ClusterForAudit {
  id: string;
  org_id: string;
  canonical_headline: string;
  merged_facts_jsonb: ExtractedFactsBundle;
  extracted_numbers: string[];
}

export interface StoredFactAuditRecord extends FactAuditResult {
  numeric_fidelity_passed: boolean;
  numeric_mismatches: NumericMismatch[];
  unattributed_quotes: string[];
  defamation_or_legal_risk_flags: string[];
  repair_attempted: boolean;
  repair_succeeded: boolean;
  redline_summary: string[];
}

export interface FactAuditRepository {
  getGeneratedPost(postId: string, orgId: string): Promise<GeneratedPostForAudit | null>;
  getCluster(clusterId: string, orgId: string): Promise<ClusterForAudit | null>;
  saveFactAudit(params: {
    postId: string;
    orgId: string;
    editorialPayload?: EditorialPayload;
    auditRecord: StoredFactAuditRecord;
    riskTier: RiskTier;
    sponsorSafe: boolean;
    safetyConfidence: number;
    clusterId: string;
  }): Promise<void>;
}

export interface RenderQueueProducer {
  add(name: string, data: ResolveVisualAndRenderPayload, opts: { jobId: string }): Promise<unknown>;
}

export interface PassBLlmRequest {
  systemPrompt: string;
  userPrompt: string;
  responseSchema: typeof PASS_B_GEMINI_RESPONSE_SCHEMA;
  temperature: 0;
}

export interface EditorialRepairRequest {
  orgId: string;
  clusterId: string;
  brandId: string;
  previousDraft: EditorialPayload;
  violations: readonly string[];
}

export interface FactAuditWorkerDeps {
  repo: FactAuditRepository;
  renderQueue?: RenderQueueProducer;
  circuitBreaker: Pick<CostCircuitBreaker, "assertWithinDailyBudget" | "recordSpend">;
  /** Independent Pass B adversarial LLM call (`temperature: 0`). */
  runPassBLlmFn?: (request: PassBLlmRequest) => Promise<unknown>;
  /** Optional single automatic repair callback delegating back to Stage 3 with exact redline diffs. */
  repairDraftFn?: (request: EditorialRepairRequest) => Promise<EditorialPayload>;
  apiKey?: string;
  model?: string;
  fetchFn?: typeof fetch;
  estimatedCostUsd?: number;
}

export interface FactAuditOutcome {
  generatedPostId: string;
  clusterId: string;
  passed: boolean;
  repairAttempted: boolean;
  repairSucceeded: boolean;
  riskTier: RiskTier;
  auditRecord: StoredFactAuditRecord;
  renderEnqueued: boolean;
}

async function invokePassBLlm(
  request: PassBLlmRequest,
  deps: FactAuditWorkerDeps,
): Promise<PassBFactAudit> {
  let rawJson: unknown;
  if (deps.runPassBLlmFn) {
    rawJson = await deps.runPassBLlmFn(request);
  } else {
    const apiKey = deps.apiKey ?? process.env["GEMINI_API_KEY"] ?? "";
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured for Stage 3.5 Pass B fact auditor");
    }
    const model = deps.model ?? process.env["AUDITOR_LLM_MODEL"] ?? DEFAULT_AUDITOR_MODEL;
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
          temperature: 0,
        },
      }),
    });
    if (!res.ok) {
      throw new Error(`Gemini Pass B fact auditor failed (${res.status})`);
    }
    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    rawJson = JSON.parse(text);
  }

  return PassBFactAuditSchema.parse(rawJson);
}

function buildRedlineSummary(passA: NumericGuardResult, passB: PassBFactAudit): string[] {
  const lines: string[] = [];
  for (const m of passA.mismatches) {
    lines.push(
      `NUMERIC_MISMATCH [${m.field}]: draft '${m.draftValue}' (${m.canonicalDraft}) not grounded in source [${m.sourceValues.join(", ")}]`,
    );
  }
  for (const q of passA.unattributed_quotes) {
    lines.push(`UNATTRIBUTED_QUOTE: "${q}" not found in source facts`);
  }
  for (const c of passB.ungrounded_claims) {
    lines.push(`UNGROUNDED_CLAIM: ${c}`);
  }
  for (const flag of passB.defamation_or_legal_risk_flags) {
    lines.push(`LEGAL_RISK_FLAG: ${flag}`);
  }
  if (passB.fidelity_score < MIN_PASS_B_FIDELITY_SCORE) {
    lines.push(
      `LOW_FIDELITY_SCORE: ${passB.fidelity_score.toFixed(4)} < ${MIN_PASS_B_FIDELITY_SCORE}`,
    );
  }
  return lines;
}

function combineAuditVerdict(
  passA: NumericGuardResult,
  passB: PassBFactAudit,
  repairAttempted: boolean,
  repairSucceeded: boolean,
): StoredFactAuditRecord {
  const redlineSummary = buildRedlineSummary(passA, passB);

  const combinedUngrounded = Array.from(
    new Set([
      ...passB.ungrounded_claims,
      ...passA.unattributed_quotes.map((q) => `Unattributed quote: "${q}"`),
      ...passA.mismatches.map(
        (m) => `Ungrounded number in ${m.field}: '${m.draftValue}' (${m.canonicalDraft})`,
      ),
    ]),
  );

  const passed =
    passA.numeric_fidelity_passed &&
    passA.unattributed_quotes.length === 0 &&
    passB.passed &&
    passB.fidelity_score >= MIN_PASS_B_FIDELITY_SCORE &&
    passB.ungrounded_claims.length === 0 &&
    passB.defamation_or_legal_risk_flags.length === 0;

  // Law #5: Default-closed sponsor safety gating.
  const sponsorSafe =
    passB.sponsor_safe &&
    passB.safety_confidence >= MIN_SPONSOR_SAFE_CONFIDENCE &&
    passB.tragedy_signals.length === 0;

  const riskTier: RiskTier =
    !passed || passB.tragedy_signals.length > 0 || passB.defamation_or_legal_risk_flags.length > 0
      ? "TIER_3_MANDATORY_HITL"
      : sponsorSafe
        ? "TIER_2_SOFT_REVIEW"
        : "TIER_3_MANDATORY_HITL";

  const effectiveFidelity = passA.numeric_fidelity_passed
    ? passB.fidelity_score
    : Math.min(passB.fidelity_score, 0.5);

  const canonical = FactAuditResultSchema.parse({
    passed,
    fidelity_score: effectiveFidelity,
    extracted_source_numbers: passA.extracted_source_numbers,
    extracted_draft_numbers: passA.extracted_draft_numbers,
    ungrounded_claims: combinedUngrounded,
    tragedy_signals: passB.tragedy_signals,
    sponsor_safe: sponsorSafe,
    safety_confidence: passB.safety_confidence,
    risk_tier: riskTier,
  });

  return {
    ...canonical,
    numeric_fidelity_passed: passA.numeric_fidelity_passed,
    numeric_mismatches: passA.mismatches,
    unattributed_quotes: passA.unattributed_quotes,
    defamation_or_legal_risk_flags: passB.defamation_or_legal_risk_flags,
    repair_attempted: repairAttempted,
    repair_succeeded: repairSucceeded,
    redline_summary: redlineSummary,
  };
}

/**
 * Run Stage 3.5 Defense-in-Depth Two-Pass Fact Auditor:
 * - Pass A: Deterministic Bangla/English numeral, unit, currency, and quote guard
 * - Pass B: Independent zero-memory adversarial sub-editor LLM (`temperature: 0`)
 * - If either fails: triggers ONE automatic editorial repair pass feeding exact redlines back;
 *   if still failing after repair, locks `risk_tier = 'TIER_3_MANDATORY_HITL'`.
 */
export async function processFactAudit(
  generatedPostId: string,
  orgId: string,
  correlationId: string,
  deps: FactAuditWorkerDeps,
): Promise<FactAuditOutcome> {
  const post = await deps.repo.getGeneratedPost(generatedPostId, orgId);
  if (!post) {
    throw new Error(`generated_post not found: ${generatedPostId} (org=${orgId})`);
  }
  const cluster = await deps.repo.getCluster(post.cluster_id, orgId);
  if (!cluster) {
    throw new Error(`story_cluster not found: ${post.cluster_id} (org=${orgId})`);
  }

  const systemPrompt = buildFactAuditorSystemPrompt();
  const auditCostUsd = deps.estimatedCostUsd ?? DEFAULT_AUDITOR_COST_USD;

  const evaluateDraft = async (draft: EditorialPayload) => {
    const passA = runNumericAndQuoteGuard({
      draft,
      mergedFacts: cluster.merged_facts_jsonb,
      sourceExtractedNumbers: cluster.extracted_numbers,
      canonicalHeadline: cluster.canonical_headline,
    });

    await deps.circuitBreaker.assertWithinDailyBudget(orgId, "llm_fast", auditCostUsd);
    const passB = await invokePassBLlm(
      {
        systemPrompt,
        userPrompt: buildFactAuditorUserPrompt({
          draft,
          mergedFacts: cluster.merged_facts_jsonb,
          canonicalHeadline: cluster.canonical_headline,
        }),
        responseSchema: PASS_B_GEMINI_RESPONSE_SCHEMA,
        temperature: 0,
      },
      deps,
    );
    await deps.circuitBreaker.recordSpend(orgId, "llm_fast", auditCostUsd);

    return { passA, passB };
  };

  let activeDraft = post.editorial_payload_jsonb;
  let { passA, passB } = await evaluateDraft(activeDraft);
  let verdict = combineAuditVerdict(passA, passB, false, false);
  let repairAttempted = false;
  let repairSucceeded = false;

  if (!verdict.passed && deps.repairDraftFn) {
    repairAttempted = true;
    const repairedDraft = await deps.repairDraftFn({
      orgId,
      clusterId: cluster.id,
      brandId: post.brand_id,
      previousDraft: activeDraft,
      violations: verdict.redline_summary,
    });
    const reEval = await evaluateDraft(repairedDraft);
    passA = reEval.passA;
    passB = reEval.passB;
    const reVerdict = combineAuditVerdict(passA, passB, true, false);
    if (reVerdict.passed) {
      repairSucceeded = true;
      activeDraft = repairedDraft;
      verdict = combineAuditVerdict(passA, passB, true, true);
    } else {
      verdict = {
        ...reVerdict,
        risk_tier: "TIER_3_MANDATORY_HITL",
      };
    }
  }

  await deps.repo.saveFactAudit({
    postId: post.id,
    orgId,
    ...(repairSucceeded ? { editorialPayload: activeDraft } : {}),
    auditRecord: verdict,
    riskTier: verdict.risk_tier,
    sponsorSafe: verdict.sponsor_safe,
    safetyConfidence: verdict.safety_confidence,
    clusterId: cluster.id,
  });

  let renderEnqueued = false;
  if (deps.renderQueue) {
    const jobId = makeJobId("render-prep", [orgId, cluster.id, post.id]);
    await deps.renderQueue.add(
      "resolve-visual-and-render",
      {
        org_id: orgId,
        cluster_id: cluster.id,
        generated_post_id: post.id,
        brand_id: post.brand_id,
        correlation_id: correlationId,
      },
      { jobId },
    );
    renderEnqueued = true;
  }

  return {
    generatedPostId: post.id,
    clusterId: cluster.id,
    passed: verdict.passed,
    repairAttempted,
    repairSucceeded,
    riskTier: verdict.risk_tier,
    auditRecord: verdict,
    renderEnqueued,
  };
}
