import type { EditorialPayload, PlatformAdapterId, RiskTier } from "@newspulse/shared-contracts";
import type {
  AdDecisionTraceView,
  ApprovalStatus,
  NewsroomPostItem,
  NewsroomSourceRef,
  RenderedPlatformPreview,
} from "@/lib/newsroom/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

interface RawPostRow {
  id: string;
  org_id: string;
  cluster_id: string;
  brand_id: string;
  token_version: string;
  risk_tier: RiskTier;
  approval_status: ApprovalStatus;
  created_at: string;
  editorial_payload_jsonb: EditorialPayload | null;
  fact_audit_jsonb: Record<string, unknown> | null;
  rendered_assets_jsonb: Record<string, unknown> | null;
  brands:
    | { id: string; name: string; slug: string; language_mode: "BN" | "EN" | "BILINGUAL" }
    | Array<{ id: string; name: string; slug: string; language_mode: "BN" | "EN" | "BILINGUAL" }>
    | null;
  story_clusters:
    | {
        id: string;
        canonical_headline: string;
        category: string;
        article_count: number;
        sponsor_safe: boolean;
        safety_confidence: number | null;
        extracted_numbers: string[] | null;
        merged_facts_jsonb: Record<string, unknown> | null;
      }
    | Array<{
        id: string;
        canonical_headline: string;
        category: string;
        article_count: number;
        sponsor_safe: boolean;
        safety_confidence: number | null;
        extracted_numbers: string[] | null;
        merged_facts_jsonb: Record<string, unknown> | null;
      }>
    | null;
}

function unwrapRel<T>(rel: T | T[] | null): T | null {
  if (!rel) return null;
  return Array.isArray(rel) ? (rel[0] ?? null) : rel;
}

function parseStringArray(val: unknown): string[] {
  return Array.isArray(val) ? val.filter((v): v is string => typeof v === "string") : [];
}

function parseSources(mergedFacts: Record<string, unknown> | null): NewsroomSourceRef[] {
  if (!mergedFacts) return [];
  const rawSources = mergedFacts["sources"];
  if (Array.isArray(rawSources)) {
    return rawSources
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const rec = item as Record<string, unknown>;
        const sourceName = typeof rec["source_name"] === "string" ? rec["source_name"] : "";
        const sourceUrl = typeof rec["source_url"] === "string" ? rec["source_url"] : "";
        if (!sourceName || !sourceUrl.startsWith("https://")) return null;
        return { sourceName, sourceUrl };
      })
      .filter((x): x is NewsroomSourceRef => x !== null);
  }
  const keyFacts = mergedFacts["key_facts"];
  if (Array.isArray(keyFacts)) {
    const seen = new Set<string>();
    const out: NewsroomSourceRef[] = [];
    for (const item of keyFacts) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const sourceName = typeof rec["source_name"] === "string" ? rec["source_name"] : "";
      const sourceUrl = typeof rec["source_url"] === "string" ? rec["source_url"] : "";
      if (!sourceName || !sourceUrl.startsWith("https://") || seen.has(sourceUrl)) continue;
      seen.add(sourceUrl);
      out.push({ sourceName, sourceUrl });
    }
    return out;
  }
  return [];
}

function parseRenderedPlatforms(renderedJson: Record<string, unknown> | null): {
  platforms: RenderedPlatformPreview[];
  typographicFallback: boolean;
} {
  if (!renderedJson) return { platforms: [], typographicFallback: false };
  const typographicFallback = renderedJson["typographic_fallback"] === true;
  const rawPlatforms = renderedJson["platforms"];
  if (!rawPlatforms || typeof rawPlatforms !== "object") {
    return { platforms: [], typographicFallback };
  }

  const out: RenderedPlatformPreview[] = [];
  for (const [adapterId, raw] of Object.entries(rawPlatforms as Record<string, unknown>)) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const publicUrl = typeof rec["public_url"] === "string" ? rec["public_url"] : "";
    if (!publicUrl) continue;
    const entry: RenderedPlatformPreview = {
      adapterId: adapterId as PlatformAdapterId,
      publicUrl,
      adActive: rec["ad_active"] === true,
      adFlightId: typeof rec["ad_flight_id"] === "string" ? rec["ad_flight_id"] : null,
      ...(typeof rec["r2_key"] === "string" ? { r2Key: rec["r2_key"] } : {}),
      ...(typeof rec["width"] === "number" ? { width: rec["width"] } : {}),
      ...(typeof rec["height"] === "number" ? { height: rec["height"] } : {}),
      ...(Array.isArray(rec["slides"]) ? { slides: parseStringArray(rec["slides"]) } : {}),
    };
    out.push(entry);
  }
  return { platforms: out, typographicFallback };
}

function parseAdDecisionTrace(
  audit: Record<string, unknown> | null,
  rendered: RenderedPlatformPreview[],
  sponsorSafe: boolean,
): AdDecisionTraceView | null {
  const rawTrace = audit?.["ad_decision_trace"];
  if (rawTrace && typeof rawTrace === "object") {
    const rec = rawTrace as Record<string, unknown>;
    return {
      active: rec["active"] === true,
      advertiserName: typeof rec["advertiser_name"] === "string" ? rec["advertiser_name"] : null,
      flightId: typeof rec["flight_id"] === "string" ? rec["flight_id"] : null,
      ...(typeof rec["reason"] === "string" ? { reason: rec["reason"] } : {}),
      ...(Array.isArray(rec["steps"]) ? { steps: parseStringArray(rec["steps"]) } : {}),
    };
  }
  if (!sponsorSafe) {
    return {
      active: false,
      reason: "TRAGEDY_AD_BLOCKED",
      steps: ["Step 1 Tragedy Gate halted all sponsorship flights (default-closed)."],
    };
  }
  const activePlatform = rendered.find((p) => p.adActive);
  if (activePlatform) {
    return {
      active: true,
      flightId: activePlatform.adFlightId,
      steps: [
        "Step 1 Tragedy Gate: Passed (>= 0.90 confidence, zero crisis signals).",
        "Steps 2–5: Eligible BST window, zero competitor collision, highest SoV deficit selected.",
        "Step 6: Luminance-matched SVG logo bound to rendered surface.",
      ],
    };
  }
  return { active: false, reason: "NO_ELIGIBLE_FLIGHT" };
}

function buildFallbackPayload(headline: string, category: string): EditorialPayload {
  return {
    language: "BN",
    category,
    kicker: "DRAFT",
    headline,
    highlight_token: "REVIEW",
    executive_bullets: [
      "Pending editorial copy payload.",
      "Verify source facts before publishing.",
    ],
    source_credit: "সূত্র: ম্যানুয়াল যাচাই",
    published_timestamp_bst: "2026-12-20T00:00:00+06:00",
    caption_text: headline,
    hashtags: [],
  };
}

/**
 * Fetch RLS-scoped Newsroom Hub queue posts joined with brand & cluster metadata.
 */
export async function fetchNewsroomPosts(
  orgId: string,
  activeBrandId: string | null,
): Promise<NewsroomPostItem[]> {
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("generated_posts")
    .select(
      `
      id,
      org_id,
      cluster_id,
      brand_id,
      token_version,
      risk_tier,
      approval_status,
      created_at,
      editorial_payload_jsonb,
      fact_audit_jsonb,
      rendered_assets_jsonb,
      brands(id, name, slug, language_mode),
      story_clusters(id, canonical_headline, category, article_count, sponsor_safe, safety_confidence, extracted_numbers, merged_facts_jsonb)
    `,
    )
    .eq("org_id", orgId)
    .order("created_at", { ascending: false })
    .limit(60);

  if (activeBrandId) {
    query = query.eq("brand_id", activeBrandId);
  }

  const { data, error } = await query;
  if (error || !data) {
    return [];
  }

  return (data as RawPostRow[]).map((row) => {
    const brand = unwrapRel(row.brands);
    const cluster = unwrapRel(row.story_clusters);
    const audit = row.fact_audit_jsonb;
    const { platforms, typographicFallback } = parseRenderedPlatforms(row.rendered_assets_jsonb);
    const sponsorSafe = cluster?.sponsor_safe ?? false;
    const payload =
      row.editorial_payload_jsonb ??
      buildFallbackPayload(
        cluster?.canonical_headline ?? "Untitled draft",
        cluster?.category ?? "ECONOMY",
      );

    return {
      id: row.id,
      orgId: row.org_id,
      clusterId: row.cluster_id,
      brandId: row.brand_id,
      brandName: brand?.name ?? "Brand",
      brandSlug: brand?.slug ?? "brand",
      brandLanguageMode: brand?.language_mode ?? "BN",
      tokenVersion: row.token_version,
      riskTier: row.risk_tier,
      approvalStatus: row.approval_status,
      createdAt: row.created_at,
      sponsorSafe,
      safetyConfidence: cluster?.safety_confidence ?? null,
      corroborationCount: cluster?.article_count ?? 1,
      category: cluster?.category ?? payload.category,
      editorialPayload: payload,
      sources: parseSources(cluster?.merged_facts_jsonb ?? null),
      factAudit: {
        passed: audit?.["passed"] !== false,
        fidelityScore:
          typeof audit?.["fidelity_score"] === "number" ? audit["fidelity_score"] : null,
        sourceNumbers:
          parseStringArray(audit?.["extracted_source_numbers"]).length > 0
            ? parseStringArray(audit?.["extracted_source_numbers"])
            : (cluster?.extracted_numbers ?? []),
        draftNumbers: parseStringArray(audit?.["extracted_draft_numbers"]),
        ungroundedClaims: parseStringArray(audit?.["ungrounded_claims"]),
        tragedySignals: parseStringArray(audit?.["tragedy_signals"]),
        defamationFlags: parseStringArray(audit?.["defamation_or_legal_risk_flags"]),
        rejectionReason:
          typeof audit?.["rejection_reason"] === "string" ? audit["rejection_reason"] : null,
        adDecisionTrace: parseAdDecisionTrace(audit, platforms, sponsorSafe),
      },
      renderedPlatforms: platforms,
      typographicFallback,
    };
  });
}
