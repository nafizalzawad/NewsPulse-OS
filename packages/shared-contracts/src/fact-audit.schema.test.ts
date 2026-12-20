import { describe, expect, it } from "vitest";
import { FactAuditResultSchema, validateFactAuditResult, type FactAuditResult } from "./index.js";

function validAudit(): FactAuditResult {
  return {
    passed: true,
    fidelity_score: 0.96,
    extracted_source_numbers: ["12%", "2026", "4.2B"],
    extracted_draft_numbers: ["12%", "2026"],
    ungrounded_claims: [],
    tragedy_signals: [],
    sponsor_safe: true,
    safety_confidence: 0.95,
    risk_tier: "TIER_1_AUTO",
  };
}

describe("FactAuditResultSchema", () => {
  it("accepts a valid TIER_1_AUTO passing fact audit", () => {
    const parsed = validateFactAuditResult(validAudit());
    expect(parsed.passed).toBe(true);
    expect(parsed.sponsor_safe).toBe(true);
  });

  it("rejects invalid risk_tier", () => {
    const input = { ...validAudit(), risk_tier: "TIER_0_BYPASS" };
    expect(FactAuditResultSchema.safeParse(input).success).toBe(false);
  });

  it("rejects out-of-range scores", () => {
    expect(FactAuditResultSchema.safeParse({ ...validAudit(), fidelity_score: 1.2 }).success).toBe(
      false,
    );
    expect(
      FactAuditResultSchema.safeParse({ ...validAudit(), safety_confidence: -0.1 }).success,
    ).toBe(false);
  });

  it("fails closed: rejects sponsor_safe=true when safety_confidence < 0.90", () => {
    const input = { ...validAudit(), sponsor_safe: true, safety_confidence: 0.89 };
    expect(FactAuditResultSchema.safeParse(input).success).toBe(false);
  });

  it("fails closed: rejects sponsor_safe=true when tragedy_signals is non-empty", () => {
    const input = {
      ...validAudit(),
      sponsor_safe: true,
      safety_confidence: 0.98,
      tragedy_signals: ["earthquake_casualties"],
    };
    expect(FactAuditResultSchema.safeParse(input).success).toBe(false);
  });

  it("accepts sponsor_safe=false with tragedy_signals and TIER_3_MANDATORY_HITL", () => {
    const input: FactAuditResult = {
      ...validAudit(),
      passed: false,
      ungrounded_claims: ["Unverified toll figure"],
      tragedy_signals: ["fatal_fire"],
      sponsor_safe: false,
      safety_confidence: 0.62,
      risk_tier: "TIER_3_MANDATORY_HITL",
    };
    expect(FactAuditResultSchema.safeParse(input).success).toBe(true);
  });

  it("rejects TIER_1_AUTO when audit failed", () => {
    const input = { ...validAudit(), passed: false, risk_tier: "TIER_1_AUTO" };
    expect(FactAuditResultSchema.safeParse(input).success).toBe(false);
  });
});
