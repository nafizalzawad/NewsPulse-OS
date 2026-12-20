import { z } from "zod";

export const RiskTierSchema = z.enum([
  "TIER_1_AUTO",
  "TIER_2_SOFT_REVIEW",
  "TIER_3_MANDATORY_HITL",
]);
export type RiskTier = z.infer<typeof RiskTierSchema>;

export const FactAuditResultSchema = z
  .object({
    passed: z.boolean(),
    fidelity_score: z.number().min(0).max(1),
    extracted_source_numbers: z.array(z.string().min(1)),
    extracted_draft_numbers: z.array(z.string().min(1)),
    ungrounded_claims: z.array(z.string().min(1)),
    tragedy_signals: z.array(z.string().min(1)),
    sponsor_safe: z.boolean(),
    safety_confidence: z.number().min(0).max(1),
    risk_tier: RiskTierSchema,
  })
  .strict()
  .superRefine((audit, ctx) => {
    if (audit.sponsor_safe && audit.safety_confidence < 0.9) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sponsor_safe"],
        message: "sponsor_safe cannot be true when safety_confidence < 0.90 (default-closed)",
      });
    }
    if (audit.sponsor_safe && audit.tragedy_signals.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sponsor_safe"],
        message: "sponsor_safe cannot be true when tragedy_signals are present",
      });
    }
    if (!audit.passed && audit.risk_tier === "TIER_1_AUTO") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["risk_tier"],
        message: "Failed fact audit cannot be assigned TIER_1_AUTO",
      });
    }
  });

export type FactAuditResult = z.infer<typeof FactAuditResultSchema>;

export function validateFactAuditResult(input: unknown): FactAuditResult {
  return FactAuditResultSchema.parse(input);
}
