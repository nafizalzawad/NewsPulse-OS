import type { RiskTier } from "@newspulse/shared-contracts";

export const TIER_1_AUTO_ELIGIBLE_CATEGORIES = new Set<string>([
  "ECONOMY",
  "TECH",
  "FINTECH",
  "CRICKET",
  "LIFESTYLE",
]);

export const MIN_TIER_1_FIDELITY_SCORE = 0.995;
export const MIN_TIER_1_SAFETY_CONFIDENCE = 0.95;
export const MIN_SPONSOR_SAFETY_CONFIDENCE = 0.9;

const TRAGEDY_PATTERNS: readonly RegExp[] = [
  /\b(?:killed|dead|death|deaths|fatality|fatal|crash|fire|blaze|bomb|blast|murder|flood|earthquake|disaster|mourning|drowned|victim|casualties)\b/i,
  /(?:নিহত|মৃত্যু|মারা গেছেন|আগুন|অগ্নিকাণ্ড|দুর্ঘটনা|হত্যা|খুন|বন্যা|ভূমিকম্প|বিস্ফোরণ|বোমা|শোক|লাশ|ডুবে|ধ্বংস)/,
];

const LEGAL_OR_CRIMINAL_PATTERNS: readonly RegExp[] = [
  /\b(?:verdict|guilty|indicted|arrested|charged with|embezzlement|money laundering|fraud allegation|corrupt|defamation|contempt of court|high court|supreme court|accused of|crime|criminal)\b/i,
  /(?:রায়|দণ্ডিত|গ্রেপ্তার|অভিযুক্ত|দুর্নীতি|অর্থপাচার|জালিয়াতি|মানহানি|আদালত অবমাননা|হাইকোর্ট|সুপ্রিম কোর্ট|মামলা|হত্যা মামলা|ফৌজদারি)/,
];

const COMMUNAL_OR_POLITICAL_PATTERNS: readonly RegExp[] = [
  /\b(?:communal|religious riot|blasphemy|election|ballot|referendum|hartal|blockade|political clash|partisan|coalition feud|opposition rally)\b/i,
  /(?:সাম্প্রদায়িক|ধর্মীয়|নির্বাচন|ভোট|হরতাল|অবরোধ|রাজনৈতিক সংঘর্ষ|বিক্ষোভ|দলীয় দ্বন্দ্ব)/,
];

const CENTRAL_BANK_PATTERNS: readonly RegExp[] = [
  /\b(?:bangladesh bank|central bank|repo rate|governor|monetary policy|fx reserve)\b/i,
  /(?:বাংলাদেশ ব্যাংক|কেন্দ্রীয় ব্যাংক|রেপো রেট|গভর্নর|মুদ্রানীতি|রিজার্ভ)/,
];

export type RiskApprovalStatus = "PENDING" | "AUTO_APPROVED";

export interface RiskGateInput {
  auditPassed: boolean;
  fidelityScore: number;
  category: string;
  headlineAndFactsText: string;
  articleCount: number;
  isOfficialPressRelease: boolean;
  safetyConfidence: number;
  llmSponsorSafe: boolean;
  tragedySignals: readonly string[];
  defamationOrLegalRiskFlags: readonly string[];
  isFirstFlightPost: boolean;
  autoPublishTier1Enabled: boolean;
}

export interface RiskGateDecision {
  riskTier: RiskTier;
  approvalStatus: RiskApprovalStatus;
  /** Law #5: Forced FALSE unconditionally on any tragedy/disaster/fatality or confidence < 0.90. */
  sponsorSafe: boolean;
  tragedyDetected: boolean;
  requiresImmediateTelegramAlert: boolean;
  detectedTragedySignals: string[];
  reasons: string[];
}

function normalizeForScan(text: string): string {
  return text
    .normalize("NFC")
    .replace(/(?:\u200B|\u200C|\u200D|\uFEFF)/g, "")
    .trim();
}

function findPatternHits(text: string, patterns: readonly RegExp[]): string[] {
  const hits: string[] = [];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[0]) {
      hits.push(match[0]);
    }
  }
  return hits;
}

/**
 * Pure deterministic 3-Tier Risk Gate & Tragedy Override Classifier.
 *
 * Hierarchy (highest severity wins):
 * 1. `TIER_3_MANDATORY_HITL`: Hard stop + immediate Telegram alert (never auto-publish).
 * 2. `TIER_2_SOFT_REVIEW`: 1-tap Dashboard/Telegram approval (single source, 0.90–0.95 confidence,
 *    non-Tier-1 category, or First-Flight PR visual sign-off).
 * 3. `TIER_1_AUTO`: Eligible for auto-publish ONLY when `autoPublishTier1Enabled === true`;
 *    otherwise stays `PENDING` for Week 1 solo beta safety.
 */
export function evaluateRiskGate(input: RiskGateInput): RiskGateDecision {
  const scanText = normalizeForScan(input.headlineAndFactsText);
  const categoryUpper = input.category.trim().toUpperCase();

  const tragedyHits = findPatternHits(scanText, TRAGEDY_PATTERNS);
  const allTragedySignals = Array.from(
    new Set([...input.tragedySignals.map((s) => s.trim()).filter(Boolean), ...tragedyHits]),
  );
  const tragedyDetected = categoryUpper === "CRISIS" || allTragedySignals.length > 0;

  const legalHits = findPatternHits(scanText, LEGAL_OR_CRIMINAL_PATTERNS);
  const communalOrPoliticalHits = findPatternHits(scanText, COMMUNAL_OR_POLITICAL_PATTERNS);
  const centralBankHits = findPatternHits(scanText, CENTRAL_BANK_PATTERNS);
  const isCorroborated = input.articleCount >= 2 || input.isOfficialPressRelease;

  const tier3Reasons: string[] = [];
  if (!input.auditPassed) {
    tier3Reasons.push("PASS_AB_AUDIT_FAILED");
  }
  if (input.fidelityScore < MIN_TIER_1_FIDELITY_SCORE) {
    tier3Reasons.push(`LOW_FIDELITY_SCORE:${input.fidelityScore.toFixed(4)}`);
  }
  if (input.defamationOrLegalRiskFlags.length > 0) {
    tier3Reasons.push("DEFAMATION_OR_LEGAL_RISK_FLAG");
  }
  if (legalHits.length > 0) {
    tier3Reasons.push(`CRIMINAL_OR_COURT_SENSITIVITY:${legalHits[0] ?? ""}`);
  }
  if (communalOrPoliticalHits.length > 0) {
    tier3Reasons.push(`COMMUNAL_OR_POLITICAL_SENSITIVITY:${communalOrPoliticalHits[0] ?? ""}`);
  }
  if (!isCorroborated && centralBankHits.length > 0) {
    tier3Reasons.push("UNCORROBORATED_CENTRAL_BANK_CLAIM");
  }
  if (tragedyDetected) {
    tier3Reasons.push("TRAGEDY_OVERRIDE_DETECTED");
  }
  if (input.safetyConfidence < MIN_SPONSOR_SAFETY_CONFIDENCE) {
    tier3Reasons.push(`SAFETY_CONFIDENCE_BELOW_0_90:${input.safetyConfidence.toFixed(3)}`);
  }

  // Law #5: Unconditional default-closed sponsor safety lock.
  const sponsorSafe =
    !tragedyDetected &&
    input.llmSponsorSafe &&
    input.safetyConfidence >= MIN_SPONSOR_SAFETY_CONFIDENCE;

  if (tier3Reasons.length > 0) {
    return {
      riskTier: "TIER_3_MANDATORY_HITL",
      approvalStatus: "PENDING",
      sponsorSafe,
      tragedyDetected,
      requiresImmediateTelegramAlert: true,
      detectedTragedySignals: allTragedySignals,
      reasons: tier3Reasons,
    };
  }

  const tier2Reasons: string[] = [];
  if (!isCorroborated) {
    tier2Reasons.push("SINGLE_SOURCE_UNCORROBORATED");
  }
  if (
    input.safetyConfidence >= MIN_SPONSOR_SAFETY_CONFIDENCE &&
    input.safetyConfidence < MIN_TIER_1_SAFETY_CONFIDENCE
  ) {
    tier2Reasons.push(`SAFETY_CONFIDENCE_BAND_0_90_TO_0_95:${input.safetyConfidence.toFixed(3)}`);
  }
  if (input.isFirstFlightPost) {
    tier2Reasons.push("FIRST_FLIGHT_PR_VISUAL_SIGNOFF");
  }
  if (!TIER_1_AUTO_ELIGIBLE_CATEGORIES.has(categoryUpper)) {
    tier2Reasons.push(`NON_TIER1_CATEGORY:${categoryUpper}`);
  }

  if (tier2Reasons.length > 0) {
    return {
      riskTier: "TIER_2_SOFT_REVIEW",
      approvalStatus: "PENDING",
      sponsorSafe,
      tragedyDetected: false,
      requiresImmediateTelegramAlert: false,
      detectedTragedySignals: [],
      reasons: tier2Reasons,
    };
  }

  // TIER_1_AUTO: solo beta safety default routes to PENDING unless brand explicitly opts in.
  const autoApproved = input.autoPublishTier1Enabled === true;
  return {
    riskTier: "TIER_1_AUTO",
    approvalStatus: autoApproved ? "AUTO_APPROVED" : "PENDING",
    sponsorSafe,
    tragedyDetected: false,
    requiresImmediateTelegramAlert: false,
    detectedTragedySignals: [],
    reasons: [autoApproved ? "TIER_1_AUTO_APPROVED" : "TIER_1_BETA_SAFETY_HOLD_PENDING"],
  };
}
