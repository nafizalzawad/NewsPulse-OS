import type { EditorialPayload } from "@newspulse/shared-contracts";
import { describe, expect, it, vi } from "vitest";
import {
  asciiToBanglaDigits,
  banglaToAsciiDigits,
  runNumericAndQuoteGuard,
} from "../lib/numeric-guard.js";
import {
  processFactAudit,
  type ClusterForAudit,
  type FactAuditRepository,
  type GeneratedPostForAudit,
  type StoredFactAuditRecord,
} from "./fact-audit-worker.js";

const BASE_CLUSTER: ClusterForAudit = {
  id: "cluster-bb",
  org_id: "org-1",
  canonical_headline: "Bangladesh Bank raises repo rate by 50 bps to 10%",
  merged_facts_jsonb: {
    canonical_headline: "Bangladesh Bank raises repo rate by 50 bps to 10%",
    category: "ECONOMY",
    key_facts: [
      {
        fact: "Bangladesh Bank raised the policy repo rate by 50 bps to 10%.",
        source_name: "বাংলাদেশ ব্যাংক",
        source_url: "https://bb.org.bd/policy-rate",
      },
      {
        fact: "Export liquidity support remains ৳500 কোটি for FY27.",
        source_name: "টিবিএস",
        source_url: "https://tbsnews.net/policy-rate",
      },
      {
        fact: 'Governor stated: "Inflation must return below single digits before easing."',
        source_name: "টিবিএস",
        source_url: "https://tbsnews.net/policy-rate",
      },
    ],
    extracted_entities: ["Bangladesh Bank", "বাংলাদেশ ব্যাংক"],
    extracted_numbers: ["50 bps", "10%", "৳500 কোটি", "27"],
    corroboration_count: 2,
  },
  extracted_numbers: ["50 bps", "10%", "৳500 কোটি"],
};

const FAITHFUL_BANGLA_DRAFT: EditorialPayload = {
  language: "BN",
  category: "ECONOMY",
  kicker: "মুদ্রানীতি আপডেট",
  headline: "নীতি সুদহার ৫০ বেসিস পয়েন্ট বাড়িয়ে ১০% করল বাংলাদেশ ব্যাংক",
  highlight_token: "১০% রেপো রেট",
  executive_bullets: [
    "কেন্দ্রীয় ব্যাংক নীতি সুদহার ৫০ বিপিএস বাড়িয়ে ১০ শতাংশ নির্ধারণ করেছে।",
    "রপ্তানি তহবিলে ৳৫০০ কোটি তারল্য সহায়তা অপরিবর্তিত রাখা হয়েছে।",
  ],
  source_credit: "সূত্র: বাংলাদেশ ব্যাংক / টিবিএস",
  published_timestamp_bst: "2026-12-20T22:10:00+06:00",
  caption_text: "রেপো রেট ৫০ বেসিস পয়েন্ট বেড়ে ১০% হয়েছে। ৳৫০০ কোটি সহায়তা অপরিবর্তিত।",
  hashtags: ["#BangladeshBank", "#অর্থনীতি"],
};

const CLEAN_PASS_B = {
  passed: true,
  fidelity_score: 0.998,
  ungrounded_claims: [],
  defamation_or_legal_risk_flags: [],
  tragedy_signals: [],
  sponsor_safe: true,
  safety_confidence: 0.97,
};

function makeRepo(draft: EditorialPayload) {
  const saved: Array<{
    auditRecord: StoredFactAuditRecord;
    riskTier: string;
    sponsorSafe: boolean;
    editorialPayload?: EditorialPayload;
  }> = [];

  const post: GeneratedPostForAudit = {
    id: "post-1",
    org_id: "org-1",
    cluster_id: BASE_CLUSTER.id,
    brand_id: "brand-bn",
    editorial_payload_jsonb: draft,
  };

  const repo: FactAuditRepository = {
    async getGeneratedPost(id) {
      return id === post.id ? post : null;
    },
    async getCluster(id) {
      return id === BASE_CLUSTER.id ? BASE_CLUSTER : null;
    },
    async saveFactAudit(params) {
      saved.push({
        auditRecord: params.auditRecord,
        riskTier: params.riskTier,
        sponsorSafe: params.sponsorSafe,
        ...(params.editorialPayload ? { editorialPayload: params.editorialPayload } : {}),
      });
    },
  };

  const circuitBreaker = {
    assertWithinDailyBudget: vi.fn().mockResolvedValue({ allowed: true }),
    recordSpend: vi.fn().mockResolvedValue(0.001),
  };

  return { repo, saved, circuitBreaker };
}

describe("Stage 3.5 Two-Pass Fact Auditor", () => {
  it("treats Bangla numerals (১০%, ৫০ বেসিস পয়েন্ট, ৳৫০০ কোটি) as exact equivalents of ASCII source values", async () => {
    expect(banglaToAsciiDigits("১০% ও ৳৫০০ কোটি")).toBe("10% ও ৳500 কোটি");
    expect(asciiToBanglaDigits("10%")).toBe("১০%");

    const passA = runNumericAndQuoteGuard({
      draft: FAITHFUL_BANGLA_DRAFT,
      mergedFacts: BASE_CLUSTER.merged_facts_jsonb,
      sourceExtractedNumbers: BASE_CLUSTER.extracted_numbers,
      canonicalHeadline: BASE_CLUSTER.canonical_headline,
    });
    expect(passA.numeric_fidelity_passed).toBe(true);
    expect(passA.mismatches).toHaveLength(0);
    expect(passA.unattributed_quotes).toHaveLength(0);

    const env = makeRepo(FAITHFUL_BANGLA_DRAFT);
    const outcome = await processFactAudit("post-1", "org-1", "corr-1", {
      repo: env.repo,
      circuitBreaker: env.circuitBreaker,
      runPassBLlmFn: vi.fn().mockResolvedValue(CLEAN_PASS_B),
    });

    expect(outcome.passed).toBe(true);
    // Corroborated (2 sources) clean ECONOMY story with safety_confidence=0.97 -> TIER_1_AUTO (held PENDING in beta)
    expect(outcome.riskTier).toBe("TIER_1_AUTO");
    expect(outcome.approvalStatus).toBe("PENDING");
    expect(outcome.auditRecord.sponsor_safe).toBe(true);
    expect(outcome.auditRecord.numeric_fidelity_passed).toBe(true);
    expect(env.saved).toHaveLength(1);
  });

  it("catches subtle hallucinations (50 bps -> 5%, ৳৫০০ কোটি -> ৳৫০ কোটি) via Pass A EVEN when Pass B misses them", async () => {
    const hallucinatedBps: EditorialPayload = {
      ...FAITHFUL_BANGLA_DRAFT,
      headline: "নীতি সুদহার 5% বাড়িয়ে ১০% করল বাংলাদেশ ব্যাংক",
      highlight_token: "5% বৃদ্ধি",
    };

    const env1 = makeRepo(hallucinatedBps);
    const res1 = await processFactAudit("post-1", "org-1", "corr-bps", {
      repo: env1.repo,
      circuitBreaker: env1.circuitBreaker,
      // Simulate naive Pass B mistakenly approving the hallucination!
      runPassBLlmFn: vi.fn().mockResolvedValue(CLEAN_PASS_B),
    });

    expect(res1.passed).toBe(false);
    expect(res1.auditRecord.numeric_fidelity_passed).toBe(false);
    expect(res1.riskTier).toBe("TIER_3_MANDATORY_HITL");
    expect(res1.auditRecord.numeric_mismatches.some((m) => m.canonicalDraft === "5:%")).toBe(true);

    const hallucinatedCrore: EditorialPayload = {
      ...FAITHFUL_BANGLA_DRAFT,
      executive_bullets: [
        "কেন্দ্রীয় ব্যাংক নীতি সুদহার ৫০ বিপিএস বাড়িয়ে ১০ শতাংশ নির্ধারণ করেছে।",
        "রপ্তানি তহবিলে ৳৫০ কোটি তারল্য সহায়তা অপরিবর্তিত রাখা হয়েছে।",
      ],
    };

    const env2 = makeRepo(hallucinatedCrore);
    const res2 = await processFactAudit("post-1", "org-1", "corr-crore", {
      repo: env2.repo,
      circuitBreaker: env2.circuitBreaker,
      runPassBLlmFn: vi.fn().mockResolvedValue(CLEAN_PASS_B),
    });

    expect(res2.passed).toBe(false);
    expect(res2.auditRecord.numeric_fidelity_passed).toBe(false);
    expect(res2.riskTier).toBe("TIER_3_MANDATORY_HITL");
    expect(
      res2.auditRecord.numeric_mismatches.some((m) => m.canonicalDraft === "BDT:50:crore"),
    ).toBe(true);
  });

  it("flags unattributed quotes and low Pass B fidelity score", async () => {
    const quotedDraft: EditorialPayload = {
      ...FAITHFUL_BANGLA_DRAFT,
      caption_text: 'গভর্নর বলেন, "আগামী মাসে সুদহার আরও দুই শতাংশ কমানো হবে।" সূত্র: বাংলাদেশ ব্যাংক।',
    };

    const passA = runNumericAndQuoteGuard({
      draft: quotedDraft,
      mergedFacts: BASE_CLUSTER.merged_facts_jsonb,
      sourceExtractedNumbers: BASE_CLUSTER.extracted_numbers,
    });
    expect(passA.unattributed_quotes).toEqual(["আগামী মাসে সুদহার আরও দুই শতাংশ কমানো হবে।"]);

    const env = makeRepo(quotedDraft);
    const res = await processFactAudit("post-1", "org-1", "corr-quote", {
      repo: env.repo,
      circuitBreaker: env.circuitBreaker,
      runPassBLlmFn: vi.fn().mockResolvedValue({
        ...CLEAN_PASS_B,
        passed: true,
        fidelity_score: 0.99, // below 0.995 hard threshold
      }),
    });

    expect(res.passed).toBe(false);
    expect(res.riskTier).toBe("TIER_3_MANDATORY_HITL");
    expect(res.auditRecord.redline_summary.some((r) => r.startsWith("UNATTRIBUTED_QUOTE:"))).toBe(
      true,
    );
    expect(res.auditRecord.redline_summary.some((r) => r.startsWith("LOW_FIDELITY_SCORE:"))).toBe(
      true,
    );
  });

  it("triggers ONE automatic repair pass on failure and locks TIER_3_MANDATORY_HITL if repair still fails", async () => {
    const badDraft: EditorialPayload = {
      ...FAITHFUL_BANGLA_DRAFT,
      highlight_token: "৳৫০ কোটি",
    };

    // Case 1: repair succeeds
    const envOk = makeRepo(badDraft);
    const repairOk = vi.fn().mockResolvedValue(FAITHFUL_BANGLA_DRAFT);
    const outcomeOk = await processFactAudit("post-1", "org-1", "corr-rep-ok", {
      repo: envOk.repo,
      circuitBreaker: envOk.circuitBreaker,
      runPassBLlmFn: vi.fn().mockResolvedValue(CLEAN_PASS_B),
      repairDraftFn: repairOk,
    });
    expect(repairOk).toHaveBeenCalledTimes(1);
    expect(outcomeOk.repairAttempted).toBe(true);
    expect(outcomeOk.repairSucceeded).toBe(true);
    expect(outcomeOk.passed).toBe(true);
    expect(envOk.saved[0]?.editorialPayload?.highlight_token).toBe("১০% রেপো রেট");

    // Case 2: repair still fails -> hard TIER_3_MANDATORY_HITL with redline summary
    const envFail = makeRepo(badDraft);
    const repairFail = vi.fn().mockResolvedValue({
      ...FAITHFUL_BANGLA_DRAFT,
      highlight_token: "5% রেপো",
    });
    const outcomeFail = await processFactAudit("post-1", "org-1", "corr-rep-fail", {
      repo: envFail.repo,
      circuitBreaker: envFail.circuitBreaker,
      runPassBLlmFn: vi.fn().mockResolvedValue(CLEAN_PASS_B),
      repairDraftFn: repairFail,
    });
    expect(repairFail).toHaveBeenCalledTimes(1);
    expect(outcomeFail.repairAttempted).toBe(true);
    expect(outcomeFail.repairSucceeded).toBe(false);
    expect(outcomeFail.passed).toBe(false);
    expect(outcomeFail.riskTier).toBe("TIER_3_MANDATORY_HITL");
    expect(outcomeFail.auditRecord.redline_summary.length).toBeGreaterThan(0);
  });

  it("enforces default-closed sponsor_safe=false when tragedy_signals or safety_confidence < 0.90", async () => {
    const env = makeRepo(FAITHFUL_BANGLA_DRAFT);
    const res = await processFactAudit("post-1", "org-1", "corr-safe", {
      repo: env.repo,
      circuitBreaker: env.circuitBreaker,
      runPassBLlmFn: vi.fn().mockResolvedValue({
        ...CLEAN_PASS_B,
        sponsor_safe: true,
        safety_confidence: 0.85,
        tragedy_signals: ["fire"],
      }),
    });

    expect(res.auditRecord.sponsor_safe).toBe(false);
    expect(res.riskTier).toBe("TIER_3_MANDATORY_HITL");
  });
});
