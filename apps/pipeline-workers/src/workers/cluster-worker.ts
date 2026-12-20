import type { CostCircuitBreaker } from "../lib/cost-circuit-breaker.js";
import {
  computeRunningMeanCentroid,
  generateArticleEmbedding,
  type EmbeddingDeps,
} from "../lib/embeddings.js";
import {
  extractFactsFromArticle,
  formatCombinedSourceCredit,
  mergeClusterFacts,
  type ExtractedFactsBundle,
  type FactExtractorDeps,
} from "../lib/fact-extractor.js";
import { makeJobId } from "../lib/idempotency.js";
import type { GenerateEditorialPayload } from "../queues/registry.js";

export const DEFAULT_MAX_CLUSTER_DISTANCE = 0.15;
export const DEFAULT_CLUSTER_LOOKBACK_HOURS = 36;
export const DEFAULT_PRIMARY_SOURCE_CREDIBILITY = 0.9;
export const DEFAULT_MIN_CORROBORATION_COUNT = 2;

export interface RawArticleForClustering {
  id: string;
  org_id: string;
  source_id: string;
  canonical_url: string;
  title: string;
  raw_body: string;
  language: "BN" | "EN" | "BILINGUAL";
  source_name: string;
  source_credibility_weight: number;
}

export interface MatchedClusterRecord {
  id: string;
  org_id: string;
  canonical_headline: string;
  category: string;
  centroid_embedding: number[];
  article_count: number;
  merged_facts_jsonb: ExtractedFactsBundle;
  extracted_entities: string[];
  extracted_numbers: string[];
  sponsor_safe: boolean;
  cosine_distance: number;
}

export interface CreateClusterInput {
  org_id: string;
  canonical_headline: string;
  category: string;
  centroid_embedding: number[];
  article_count: 1;
  merged_facts_jsonb: ExtractedFactsBundle;
  extracted_entities: string[];
  extracted_numbers: string[];
  /** Law #5: Always default-closed FALSE until Stage 3/Fact Audit runs. */
  sponsor_safe: false;
  safety_confidence: null;
  risk_tier: "TIER_3_MANDATORY_HITL";
  status: "NEW";
}

export interface UpdateClusterMergeInput {
  cluster_id: string;
  org_id: string;
  centroid_embedding: number[];
  article_count: number;
  merged_facts_jsonb: ExtractedFactsBundle;
  extracted_entities: string[];
  extracted_numbers: string[];
  status: "MERGED";
}

export interface ClusterRepository {
  getRawArticle(articleId: string, orgId: string): Promise<RawArticleForClustering | null>;
  saveArticleEmbedding(articleId: string, orgId: string, embedding: number[]): Promise<void>;
  /** Matches Migration 0002 RPC `match_story_cluster(p_org_id, p_embedding, p_max_distance, p_lookback_hours)`. */
  matchStoryCluster(
    orgId: string,
    embedding: number[],
    maxDistance: number,
    lookbackHours: number,
  ): Promise<MatchedClusterRecord | null>;
  createCluster(input: CreateClusterInput): Promise<{ id: string }>;
  updateClusterMerge(input: UpdateClusterMergeInput): Promise<void>;
  linkClusterArticle(params: {
    cluster_id: string;
    article_id: string;
    org_id: string;
    cosine_distance: number;
  }): Promise<void>;
}

export interface EditorialQueueProducer {
  add(name: string, data: GenerateEditorialPayload, opts: { jobId: string }): Promise<unknown>;
}

export interface ClusterWorkerDeps {
  repo: ClusterRepository;
  editorialQueue: EditorialQueueProducer;
  circuitBreaker: Pick<CostCircuitBreaker, "assertWithinDailyBudget" | "recordSpend">;
  brandIds: readonly string[];
  embeddingDeps?: Omit<EmbeddingDeps, "circuitBreaker">;
  factDeps?: Omit<FactExtractorDeps, "circuitBreaker">;
  maxDistance?: number;
  lookbackHours?: number;
  primarySourceCredibilityThreshold?: number;
  minCorroborationCount?: number;
}

export interface ClusterArticleResult {
  articleId: string;
  clusterId: string;
  action: "CREATED" | "MERGED";
  articleCount: number;
  corroborationCount: number;
  cosineDistance: number;
  combinedSourceCredit: string;
  editorialTriggered: boolean;
  mergedFacts: ExtractedFactsBundle;
}

/**
 * Process a single `raw_articles` row through Stage 2:
 * 1. Generate & persist L2-normalized 768-dim embedding
 * 2. Extract structured facts via fast LLM tier (Zod-validated)
 * 3. Match closest active cluster via `match_story_cluster` (HNSW cosine <= 0.15, 36h window)
 * 4. Merge into existing cluster (running mean centroid) OR create new default-closed cluster
 * 5. Trigger `generate-editorial` ONLY when primary high-credibility source OR article_count >= 2
 */
export async function processArticleClustering(
  articleId: string,
  orgId: string,
  correlationId: string,
  deps: ClusterWorkerDeps,
): Promise<ClusterArticleResult> {
  const article = await deps.repo.getRawArticle(articleId, orgId);
  if (!article) {
    throw new Error(`raw_article not found: ${articleId} (org=${orgId})`);
  }

  const maxDistance = deps.maxDistance ?? DEFAULT_MAX_CLUSTER_DISTANCE;
  const lookbackHours = deps.lookbackHours ?? DEFAULT_CLUSTER_LOOKBACK_HOURS;
  const primaryThreshold =
    deps.primarySourceCredibilityThreshold ?? DEFAULT_PRIMARY_SOURCE_CREDIBILITY;
  const minCorroboration = deps.minCorroborationCount ?? DEFAULT_MIN_CORROBORATION_COUNT;

  const embedding = await generateArticleEmbedding(article.title, article.raw_body, orgId, {
    circuitBreaker: deps.circuitBreaker,
    ...deps.embeddingDeps,
  });
  await deps.repo.saveArticleEmbedding(article.id, orgId, embedding);

  const extractedFacts = await extractFactsFromArticle(
    {
      title: article.title,
      body_text: article.raw_body,
      source_name: article.source_name,
      source_url: article.canonical_url,
      language: article.language,
    },
    orgId,
    {
      circuitBreaker: deps.circuitBreaker,
      ...deps.factDeps,
    },
  );

  const matched = await deps.repo.matchStoryCluster(orgId, embedding, maxDistance, lookbackHours);

  let clusterId: string;
  let action: "CREATED" | "MERGED";
  let articleCount: number;
  let cosineDist: number;
  let finalFacts: ExtractedFactsBundle;

  if (matched) {
    action = "MERGED";
    clusterId = matched.id;
    cosineDist = matched.cosine_distance;
    articleCount = matched.article_count + 1;
    finalFacts = mergeClusterFacts(matched.merged_facts_jsonb, extractedFacts);
    const updatedCentroid = computeRunningMeanCentroid(
      matched.centroid_embedding,
      matched.article_count,
      embedding,
    );

    await deps.repo.updateClusterMerge({
      cluster_id: clusterId,
      org_id: orgId,
      centroid_embedding: updatedCentroid,
      article_count: articleCount,
      merged_facts_jsonb: finalFacts,
      extracted_entities: finalFacts.extracted_entities,
      extracted_numbers: finalFacts.extracted_numbers,
      status: "MERGED",
    });
    await deps.repo.linkClusterArticle({
      cluster_id: clusterId,
      article_id: article.id,
      org_id: orgId,
      cosine_distance: cosineDist,
    });
  } else {
    action = "CREATED";
    cosineDist = 0;
    articleCount = 1;
    finalFacts = extractedFacts;

    const created = await deps.repo.createCluster({
      org_id: orgId,
      canonical_headline: finalFacts.canonical_headline,
      category: finalFacts.category,
      centroid_embedding: embedding,
      article_count: 1,
      merged_facts_jsonb: finalFacts,
      extracted_entities: finalFacts.extracted_entities,
      extracted_numbers: finalFacts.extracted_numbers,
      sponsor_safe: false,
      safety_confidence: null,
      risk_tier: "TIER_3_MANDATORY_HITL",
      status: "NEW",
    });
    clusterId = created.id;
    await deps.repo.linkClusterArticle({
      cluster_id: clusterId,
      article_id: article.id,
      org_id: orgId,
      cosine_distance: 0,
    });
  }

  const meetsPrimaryGate = article.source_credibility_weight >= primaryThreshold;
  const meetsCorroborationGate = articleCount >= minCorroboration;
  const editorialTriggered = meetsPrimaryGate || meetsCorroborationGate;

  if (editorialTriggered) {
    for (const brandId of deps.brandIds) {
      await deps.editorialQueue.add(
        "generate-editorial",
        {
          org_id: orgId,
          cluster_id: clusterId,
          brand_id: brandId,
          correlation_id: correlationId,
        },
        {
          jobId: makeJobId("editorial", [orgId, clusterId, brandId]),
        },
      );
    }
  }

  const combinedSourceCredit = formatCombinedSourceCredit(finalFacts.sources ?? [], "BN");

  return {
    articleId: article.id,
    clusterId,
    action,
    articleCount,
    corroborationCount: finalFacts.corroboration_count,
    cosineDistance: cosineDist,
    combinedSourceCredit,
    editorialTriggered,
    mergedFacts: finalFacts,
  };
}
