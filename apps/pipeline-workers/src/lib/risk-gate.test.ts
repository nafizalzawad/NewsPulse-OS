import type { EditorialPayload } from "@newspulse/shared-contracts";
import { describe, expect, it, vi } from "vitest";
import { evaluateRiskGate, type RiskGateInput } from "./risk-gate.js";
import {
  processFactAudit,
  type ClusterForAudit,
  type FactAuditRepository,
  type Tier3RiskAlert,
} from "../workers/fact-audit-worker.js";

const CLEAN_TIER1_INPUT: RiskGateInput = {
  auditPassed: true,
  fidelityScore: 0.998,
  category: "FINTECH",
  headlineAndFactsText: "bKash expands merchant QR network across 64 districts.",
  articleCount: 3,
  isOfficialPressRelease: false,
  safetyConfidence: 0.97,
  llmSponsorSafe: true,
  tragedySignals: [],
  defamationOrLegalRiskFlags: [],
  isFirstFlightPost: false,
  autoPublishTier1Enabled: false,
};

describe("3-Tier Risk Gate & Tragedy Override Classifier", () => {
  it("routes clean corroborated non-sensitive posts to TIER_1_AUTO while holding PENDING in beta mode", () => {
    const betaHold = evaluateRiskGate(CLEAN_TIER1_INPUT);
    expect(betaHold.riskTier).toBe("TIER_1_AUTO");
    expect(betaHold.approvalStatus).toBe("PENDING");
    expect(betaHold.sponsorSafe).toBe(true);
    expect(betaHold.requiresImmediateTelegramAlert).toBe(false);

    const optedIn = evaluateRiskGate({
      ...CLEAN_TIER1_INPUT,
      autoPublishTier1Enabled: true,
    });
    expect(optedIn.riskTier).toBe("TIER_1_AUTO");
    expect(optedIn.approvalStatus).toBe("AUTO_APPROVED");

    // Official press release satisfies corroboration even with articleCount = 1
    const official = evaluateRiskGate({
      ...CLEAN_TIER1_INPUT,
      articleCount: 1,
      isOfficialPressRelease: true,
      autoPublishTier1Enabled: true,
    });
    expect(official.riskTier).toBe("TIER_1_AUTO");
    expect(official.approvalStatus).toBe("AUTO_APPROVED");
  });

  it("routes First-Flight PR posts, single-source news, 0.90-0.95 confidence, and non-Tier1 categories to TIER_2_SOFT_REVIEW", () => {
    const firstFlight = evaluateRiskGate({
      ...CLEAN_TIER1_INPUT,
      isFirstFlightPost: true,
      autoPublishTier1Enabled: true,
    });
    expect(firstFlight.riskTier).toBe("TIER_2_SOFT_REVIEW");
    expect(firstFlight.approvalStatus).toBe("PENDING");
    expect(firstFlight.reasons).toContain("FIRST_FLIGHT_PR_VISUAL_SIGNOFF");

    const singleSource = evaluateRiskGate({
      ...CLEAN_TIER1_INPUT,
      articleCount: 1,
      autoPublishTier1Enabled: true,
    });
    expect(singleSource.riskTier).toBe("TIER_2_SOFT_REVIEW");
    expect(singleSource.reasons).toContain("SINGLE_SOURCE_UNCORROBORATED");

    const midConfidence = evaluateRiskGate({
      ...CLEAN_TIER1_INPUT,
      safetyConfidence: 0.92,
      autoPublishTier1Enabled: true,
    });
    expect(midConfidence.riskTier).toBe("TIER_2_SOFT_REVIEW");
    expect(midConfidence.sponsorSafe).toBe(true);

    const policyCategory = evaluateRiskGate({
      ...CLEAN_TIER1_INPUT,
      category: "POLICY",
      autoPublishTier1Enabled: true,
    });
    expect(policyCategory.riskTier).toBe("TIER_2_SOFT_REVIEW");
    expect(policyCategory.reasons).toContain("NON_TIER1_CATEGORY:POLICY");
  });

  it("forces TIER_3_MANDATORY_HITL and sponsor_safe=false unconditionally on tragedy signals", () => {
    const banglaTragedy = evaluateRiskGate({
      ...CLEAN_TIER1_INPUT,
      category: "NATIONAL",
      headlineAndFactsText: "ঢাকায় ভয়াবহ অগ্নিকাণ্ডে ৩ জন নিহত হয়েছেন",
      llmSponsorSafe: true,
      safetyConfidence: 0.99,
      autoPublishTier1Enabled: true,
    });
    expect(banglaTragedy.riskTier).toBe("TIER_3_MANDATORY_HITL");
    expect(banglaTragedy.approvalStatus).toBe("PENDING");
    expect(banglaTragedy.sponsorSafe).toBe(false);
    expect(banglaTragedy.tragedyDetected).toBe(true);
    expect(banglaTragedy.requiresImmediateTelegramAlert).toBe(true);

    const crisisCategory = evaluateRiskGate({
      ...CLEAN_TIER1_INPUT,
      category: "CRISIS",
      llmSponsorSafe: true,
      safetyConfidence: 0.99,
    });
    expect(crisisCategory.sponsorSafe).toBe(false);
    expect(crisisCategory.riskTier).toBe("TIER_3_MANDATORY_HITL");
  });

  it("escalates legal, criminal, communal, political, and uncorroborated central bank rumors to TIER_3_MANDATORY_HITL", () => {
    expect(
      evaluateRiskGate({
        ...CLEAN_TIER1_INPUT,
        headlineAndFactsText: "High Court delivers guilty verdict in embezzlement trial",
      }).riskTier,
    ).toBe("TIER_3_MANDATORY_HITL");

    expect(
      evaluateRiskGate({
        ...CLEAN_TIER1_INPUT,
        headlineAndFactsText: "আসন্ন নির্বাচন নিয়ে রাজনৈতিক সংঘর্ষের আশঙ্কা",
      }).riskTier,
    ).toBe("TIER_3_MANDATORY_HITL");

    expect(
      evaluateRiskGate({
        ...CLEAN_TIER1_INPUT,
        articleCount: 1,
        isOfficialPressRelease: false,
        headlineAndFactsText: "বাংলাদেশ ব্যাংক নতুন রেপো রেট ঘোষণা করতে পারে",
      }).riskTier,
    ).toBe("TIER_3_MANDATORY_HITL");

    expect(
      evaluateRiskGate({
        ...CLEAN_TIER1_INPUT,
        fidelityScore: 0.994,
      }).riskTier,
    ).toBe("TIER_3_MANDATORY_HITL");

    const lowConfidence = evaluateRiskGate({
      ...CLEAN_TIER1_INPUT,
      safetyConfidence: 0.89,
    });
    expect(lowConfidence.riskTier).toBe("TIER_3_MANDATORY_HITL");
    expect(lowConfidence.sponsorSafe).toBe(false);
  });

  it("integrates into fact-audit-worker: locks sponsor_safe=false on tragedy and fires immediate Telegram alert", async () => {
    const tragedyCluster: ClusterForAudit = {
      id: "cluster-fire",
      org_id: "org-1",
      canonical_headline: "Major factory fire kills 5 workers in Gazipur",
      category: "NATIONAL",
      article_count: 2,
      merged_facts_jsonb: {
        canonical_headline: "Major factory fire kills 5 workers in Gazipur",
        category: "NATIONAL",
        key_facts: [
          {
            fact: "Fire killed 5 workers in Gazipur industrial zone.",
            source_name: "দ্য ডেইলি স্টার",
            source_url: "https://thedailystar.net/fire-gazipur",
          },
        ],
        extracted_entities: ["Gazipur"],
        extracted_numbers: ["5"],
        corroboration_count: 2,
      },
      extracted_numbers: ["5"],
    };

    const draft: EditorialPayload = {
      language: "EN",
      category: "NATIONAL",
      kicker: "BREAKING",
      headline: "Factory fire kills 5 workers in Gazipur",
      highlight_token: "5 dead",
      executive_bullets: [
        "Major fire broke out in Gazipur industrial zone.",
        "Officials confirmed 5 workers lost their lives.",
      ],
      source_credit: "Source: The Daily Star",
      published_timestamp_bst: "2026-12-20T22:12:00+06:00",
      caption_text: "A factory fire in Gazipur killed 5 workers.",
      hashtags: ["#Gazipur", "#Breaking"],
    };

    const savedRows: Array<{ sponsorSafe: boolean; riskTier: string; approvalStatus: string }> = [];
    const alerts: Tier3RiskAlert[] = [];
    const renderJobs: string[] = [];

    const repo: FactAuditRepository = {
      async getGeneratedPost() {
        return {
          id: "post-fire",
          org_id: "org-1",
          cluster_id: tragedyCluster.id,
          brand_id: "brand-en",
          editorial_payload_jsonb: draft,
          auto_publish_tier1_enabled: true,
        };
      },
      async getCluster() {
        return tragedyCluster;
      },
      async saveFactAudit(params) {
        savedRows.push({
          sponsorSafe: params.sponsorSafe,
          riskTier: params.riskTier,
          approvalStatus: params.approvalStatus,
        });
      },
    };

    const outcome = await processFactAudit("post-fire", "org-1", "corr-fire", {
      repo,
      renderQueue: {
        async add(_name, _data, opts) {
          renderJobs.push(opts.jobId);
          return { id: opts.jobId };
        },
      },
      circuitBreaker: {
        assertWithinDailyBudget: vi.fn().mockResolvedValue({ allowed: true }),
        recordSpend: vi.fn().mockResolvedValue(0.001),
      },
      // Simulate naive LLM claiming sponsor_safe=true despite tragedy keywords!
      runPassBLlmFn: vi.fn().mockResolvedValue({
        passed: true,
        fidelity_score: 0.999,
        ungrounded_claims: [],
        defamation_or_legal_risk_flags: [],
        tragedy_signals: [],
        sponsor_safe: true,
        safety_confidence: 0.99,
      }),
      onTier3TelegramAlert: (alert) => {
        alerts.push(alert);
      },
    });

    expect(outcome.riskTier).toBe("TIER_3_MANDATORY_HITL");
    expect(outcome.approvalStatus).toBe("PENDING");
    expect(outcome.auditRecord.sponsor_safe).toBe(false);
    expect(outcome.auditRecord.tragedy_detected).toBe(true);
    expect(outcome.immediateAlertSent).toBe(true);
    expect(outcome.renderEnqueued).toBe(true);
    expect(savedRows[0]).toEqual({
      sponsorSafe: false,
      riskTier: "TIER_3_MANDATORY_HITL",
      approvalStatus: "PENDING",
    });
    expect(alerts).toHaveLength(1);
    expect(renderJobs).toHaveLength(1);
  });
});
