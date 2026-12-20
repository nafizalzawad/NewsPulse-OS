import type { EditorialPayload, PlatformAdapterId, RiskTier } from "@newspulse/shared-contracts";

export type ApprovalStatus =
  "PENDING" | "APPROVED" | "REJECTED" | "AUTO_APPROVED" | "PUBLISHED" | "FAILED";

export type NewsroomTab = "pending" | "scheduled" | "rejected";

export interface NewsroomSourceRef {
  sourceName: string;
  sourceUrl: string;
}

export interface RenderedPlatformPreview {
  adapterId: PlatformAdapterId;
  publicUrl: string;
  r2Key?: string;
  width?: number;
  height?: number;
  adActive: boolean;
  adFlightId: string | null;
  slides?: string[];
}

export interface AdDecisionTraceView {
  active: boolean;
  advertiserName?: string | null;
  flightId?: string | null;
  reason?: string;
  blockedCompetitors?: Array<{ advertiserName: string; matchedKeyword: string }>;
  steps?: string[];
}

export interface NewsroomFactAuditView {
  passed: boolean;
  fidelityScore: number | null;
  sourceNumbers: string[];
  draftNumbers: string[];
  ungroundedClaims: string[];
  tragedySignals: string[];
  defamationFlags: string[];
  rejectionReason?: string | null;
  adDecisionTrace?: AdDecisionTraceView | null;
}

export interface NewsroomPostItem {
  id: string;
  orgId: string;
  clusterId: string;
  brandId: string;
  brandName: string;
  brandSlug: string;
  brandLanguageMode: "BN" | "EN" | "BILINGUAL";
  tokenVersion: string;
  riskTier: RiskTier;
  approvalStatus: ApprovalStatus;
  createdAt: string;
  sponsorSafe: boolean;
  safetyConfidence: number | null;
  corroborationCount: number;
  category: string;
  editorialPayload: EditorialPayload;
  sources: NewsroomSourceRef[];
  factAudit: NewsroomFactAuditView;
  renderedPlatforms: RenderedPlatformPreview[];
  typographicFallback: boolean;
}

export interface NumericComparisonRow {
  sourceValue: string | null;
  draftValue: string | null;
  normalized: string;
  matched: boolean;
}
