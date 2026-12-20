import { describe, expect, it, vi } from "vitest";
import {
  EMBEDDING_BODY_CHAR_LIMIT,
  EMBEDDING_DIMENSION,
  buildEmbeddingInput,
  cosineDistance,
  l2Normalize,
} from "../lib/embeddings.js";
import type { ExtractedFactsBundle } from "../lib/fact-extractor.js";
import {
  processArticleClustering,
  type ClusterRepository,
  type EditorialQueueProducer,
  type MatchedClusterRecord,
  type RawArticleForClustering,
} from "./cluster-worker.js";

function makeBasisVector(primaryAxis: number, angleJitter = 0): number[] {
  const vec = new Array<number>(EMBEDDING_DIMENSION).fill(0);
  vec[primaryAxis] = Math.cos(angleJitter);
  vec[(primaryAxis + 1) % EMBEDDING_DIMENSION] = Math.sin(angleJitter);
  return l2Normalize(vec);
}

function makeInMemoryClusterRepo(articles: RawArticleForClustering[]) {
  const articleMap = new Map(articles.map((a) => [a.id, a]));
  const embeddings = new Map<string, number[]>();
  const clusters = new Map<string, MatchedClusterRecord>();
  const joins: Array<{ cluster_id: string; article_id: string; cosine_distance: number }> = [];

  const repo: ClusterRepository = {
    async getRawArticle(id) {
      return articleMap.get(id) ?? null;
    },
    async saveArticleEmbedding(id, _org, emb) {
      embeddings.set(id, emb);
    },
    async matchStoryCluster(orgId, emb, maxDist) {
      let best: MatchedClusterRecord | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const c of clusters.values()) {
        if (c.org_id !== orgId) continue;
        const d = cosineDistance(c.centroid_embedding, emb);
        if (d <= maxDist && d < bestDist) {
          bestDist = d;
          best = { ...c, cosine_distance: d };
        }
      }
      return best;
    },
    async createCluster(input) {
      const id = `cluster-${clusters.size + 1}`;
      clusters.set(id, {
        id,
        org_id: input.org_id,
        canonical_headline: input.canonical_headline,
        category: input.category,
        centroid_embedding: input.centroid_embedding,
        article_count: input.article_count,
        merged_facts_jsonb: input.merged_facts_jsonb,
        extracted_entities: input.extracted_entities,
        extracted_numbers: input.extracted_numbers,
        sponsor_safe: input.sponsor_safe,
        cosine_distance: 0,
      });
      return { id };
    },
    async updateClusterMerge(input) {
      const existing = clusters.get(input.cluster_id);
      if (!existing) throw new Error("Missing cluster");
      clusters.set(input.cluster_id, {
        ...existing,
        centroid_embedding: input.centroid_embedding,
        article_count: input.article_count,
        merged_facts_jsonb: input.merged_facts_jsonb,
        extracted_entities: input.extracted_entities,
        extracted_numbers: input.extracted_numbers,
      });
    },
    async linkClusterArticle(params) {
      joins.push({
        cluster_id: params.cluster_id,
        article_id: params.article_id,
        cosine_distance: params.cosine_distance,
      });
    },
  };

  return { repo, embeddings, clusters, joins };
}

describe("Stage 2 Semantic Clustering & Multi-Source Fact Merging", () => {
  it("merges 3 bilingual policy-rate articles into ONE cluster and isolates unrelated cricket story", async () => {
    const articles: RawArticleForClustering[] = [
      {
        id: "art-bb",
        org_id: "org-1",
        source_id: "src-bb",
        canonical_url: "https://bb.org.bd/policy-rate-dec-2026",
        title: "বাংলাদেশ ব্যাংক নীতি সুদহার ৫০ বেসিস পয়েন্ট বাড়াল",
        raw_body: "মুদ্রাস্ফীতি নিয়ন্ত্রণে রেপো রেট ১০ শতাংশে উন্নীত করেছে কেন্দ্রীয় ব্যাংক।",
        language: "BN",
        source_name: "বাংলাদেশ ব্যাংক",
        source_credibility_weight: 0.72,
      },
      {
        id: "art-tbs",
        org_id: "org-1",
        source_id: "src-tbs",
        canonical_url: "https://tbsnews.net/bb-lifts-policy-rate-50-bps",
        title: "Bangladesh Bank lifts benchmark repo rate by 50 bps to 10%",
        raw_body: "Central bank raises policy rate to anchor inflation before FY27.",
        language: "EN",
        source_name: "টিবিএস",
        source_credibility_weight: 0.78,
      },
      {
        id: "art-pa",
        org_id: "org-1",
        source_id: "src-pa",
        canonical_url: "https://prothomalo.com/business/repo-rate-hike",
        title: "রেপো রেট বাড়িয়ে ১০ শতাংশ করল কেন্দ্রীয় ব্যাংক",
        raw_body: "রপ্তানি অর্থায়ন সুবিধা অপরিবর্তিত রেখে নতুন সুদহার কার্যকর আজ থেকে।",
        language: "BN",
        source_name: "প্রথম আলো",
        source_credibility_weight: 0.82,
      },
      {
        id: "art-cricket",
        org_id: "org-1",
        source_id: "src-cricket",
        canonical_url: "https://thedailystar.net/sports/bangladesh-test-win",
        title: "Bangladesh clinch dramatic Test victory in Chattogram",
        raw_body: "Bowlers sealed a 7-wicket win on day five against visitors.",
        language: "EN",
        source_name: "দ্য ডেইলি স্টার",
        source_credibility_weight: 0.7,
      },
    ];

    const vectorMap = new Map<string, number[]>([
      ["বাংলাদেশ ব্যাংক নীতি সুদহার ৫০ বেসিস পয়েন্ট বাড়াল", makeBasisVector(0, 0.0)],
      ["Bangladesh Bank lifts benchmark repo rate by 50 bps to 10%", makeBasisVector(0, 0.22)], // cosine dist ~0.024 <= 0.15
      ["রেপো রেট বাড়িয়ে ১০ শতাংশ করল কেন্দ্রীয় ব্যাংক", makeBasisVector(0, 0.3)], // cosine dist ~0.045 <= 0.15
      ["Bangladesh clinch dramatic Test victory in Chattogram", makeBasisVector(42, 0.0)], // orthogonal: cosine dist = 1.0
    ]);

    const factsMap = new Map<string, ExtractedFactsBundle>([
      [
        "https://bb.org.bd/policy-rate-dec-2026",
        {
          canonical_headline: "বাংলাদেশ ব্যাংক নীতি সুদহার ৫০ বেসিস পয়েন্ট বাড়াল",
          category: "ECONOMY",
          key_facts: [
            {
              fact: "বাংলাদেশ ব্যাংক নীতি সুদহার ৫০ বেসিস পয়েন্ট বাড়িয়ে ১০% করেছে।",
              source_name: "বাংলাদেশ ব্যাংক",
              source_url: "https://bb.org.bd/policy-rate-dec-2026",
            },
          ],
          extracted_entities: ["বাংলাদেশ ব্যাংক"],
          extracted_numbers: ["50 bps", "10%"],
          corroboration_count: 1,
        },
      ],
      [
        "https://tbsnews.net/bb-lifts-policy-rate-50-bps",
        {
          canonical_headline: "Bangladesh Bank lifts repo rate by 50 bps",
          category: "ECONOMY",
          key_facts: [
            {
              fact: "Repo rate adjusted upward by 50 bps to curb inflation ahead of FY27.",
              source_name: "টিবিএস",
              source_url: "https://tbsnews.net/bb-lifts-policy-rate-50-bps",
            },
          ],
          extracted_entities: ["Bangladesh Bank", "FY27"],
          extracted_numbers: ["50 bps", "10%"],
          corroboration_count: 1,
        },
      ],
      [
        "https://prothomalo.com/business/repo-rate-hike",
        {
          canonical_headline: "রেপো রেট বাড়িয়ে ১০ শতাংশ করল কেন্দ্রীয় ব্যাংক",
          category: "ECONOMY",
          key_facts: [
            {
              fact: "রপ্তানি অর্থায়ন সুবিধা অপরিবর্তিত রেখে নতুন সুদহার কার্যকর।",
              source_name: "প্রথম আলো",
              source_url: "https://prothomalo.com/business/repo-rate-hike",
            },
          ],
          extracted_entities: ["কেন্দ্রীয় ব্যাংক"],
          extracted_numbers: ["১০%"],
          corroboration_count: 1,
        },
      ],
      [
        "https://thedailystar.net/sports/bangladesh-test-win",
        {
          canonical_headline: "Bangladesh clinch dramatic Test victory in Chattogram",
          category: "CRICKET",
          key_facts: [
            {
              fact: "Bangladesh won by 7 wickets on day five in Chattogram.",
              source_name: "দ্য ডেইলি স্টার",
              source_url: "https://thedailystar.net/sports/bangladesh-test-win",
            },
          ],
          extracted_entities: ["Bangladesh", "Chattogram"],
          extracted_numbers: ["7 wickets"],
          corroboration_count: 1,
        },
      ],
    ]);

    const { repo, clusters, joins } = makeInMemoryClusterRepo(articles);
    const enqueued: Array<{ name: string; data: unknown; jobId: string }> = [];
    const editorialQueue: EditorialQueueProducer = {
      async add(name, data, opts) {
        enqueued.push({ name, data, jobId: opts.jobId });
        return { id: opts.jobId };
      },
    };
    const budgetCheck = vi.fn().mockResolvedValue({ allowed: true });
    const recordSpend = vi.fn().mockResolvedValue(0.001);

    const deps = {
      repo,
      editorialQueue,
      circuitBreaker: { assertWithinDailyBudget: budgetCheck, recordSpend },
      brandIds: ["brand-bp"],
      embeddingDeps: {
        embedFn: async (text: string) => {
          const firstLine = text.split("\n")[0] ?? "";
          return vectorMap.get(firstLine) ?? makeBasisVector(10, 0);
        },
      },
      factDeps: {
        generateJsonFn: async (input: { source_url: string }) => {
          const found = factsMap.get(input.source_url);
          if (!found) throw new Error(`Missing fact fixture for ${input.source_url}`);
          return found;
        },
      },
    };

    const r1 = await processArticleClustering("art-bb", "org-1", "corr-1", deps);
    expect(r1.action).toBe("CREATED");
    expect(r1.editorialTriggered).toBe(false); // single low-credibility source does not prematurely draft

    const r2 = await processArticleClustering("art-tbs", "org-1", "corr-2", deps);
    expect(r2.action).toBe("MERGED");
    expect(r2.clusterId).toBe(r1.clusterId);
    expect(r2.articleCount).toBe(2);
    expect(r2.editorialTriggered).toBe(true); // corroborated >= 2 triggers editorial generation!

    const r3 = await processArticleClustering("art-pa", "org-1", "corr-3", deps);
    expect(r3.action).toBe("MERGED");
    expect(r3.clusterId).toBe(r1.clusterId);
    expect(r3.articleCount).toBe(3);
    expect(r3.corroborationCount).toBe(3);
    expect(r3.combinedSourceCredit).toBe("সূত্র: বাংলাদেশ ব্যাংক / টিবিএস / প্রথম আলো");
    expect(r3.mergedFacts.extracted_entities).toEqual(
      expect.arrayContaining(["বাংলাদেশ ব্যাংক", "Bangladesh Bank", "কেন্দ্রীয় ব্যাংক"]),
    );
    expect(r3.mergedFacts.extracted_numbers).toEqual(
      expect.arrayContaining(["50 bps", "10%", "১০%"]),
    );

    const r4 = await processArticleClustering("art-cricket", "org-1", "corr-4", deps);
    expect(r4.action).toBe("CREATED");
    expect(r4.clusterId).not.toBe(r1.clusterId);
    expect(r4.editorialTriggered).toBe(false);

    // Exactly 2 distinct clusters, both default-closed sponsor_safe = false
    expect(clusters.size).toBe(2);
    for (const c of clusters.values()) {
      expect(c.sponsor_safe).toBe(false);
      const norm = Math.sqrt(c.centroid_embedding.reduce((s, v) => s + v * v, 0));
      expect(norm).toBeCloseTo(1.0, 6);
    }
    expect(joins).toHaveLength(4);
    expect(budgetCheck).toHaveBeenCalledWith("org-1", "embeddings", expect.any(Number));
    expect(budgetCheck).toHaveBeenCalledWith("org-1", "llm_fast", expect.any(Number));
    expect(enqueued.length).toBeGreaterThanOrEqual(2);
  });

  it("triggers editorial immediately for high-credibility primary source and enforces embedding hygiene", async () => {
    const longBody = "ক".repeat(2000);
    const input = buildEmbeddingInput("বাংলাদেশ ব্যাংক বিজ্ঞপ্তি", longBody);
    const [titlePart = "", bodyPart = ""] = input.split("\n");
    expect(titlePart).toBe("বাংলাদেশ ব্যাংক বিজ্ঞপ্তি");
    expect(bodyPart.length).toBe(EMBEDDING_BODY_CHAR_LIMIT);
    expect(() => l2Normalize(new Array<number>(EMBEDDING_DIMENSION).fill(0))).toThrow(RangeError);

    const primaryArticle: RawArticleForClustering = {
      id: "art-primary",
      org_id: "org-1",
      source_id: "src-bb-official",
      canonical_url: "https://bb.org.bd/press/fx-reserve-update",
      title: "Foreign exchange reserves rise to $25.4B",
      raw_body: "Official Bangladesh Bank release confirms gross reserves increased.",
      language: "EN",
      source_name: "Bangladesh Bank",
      source_credibility_weight: 0.95,
    };

    const { repo } = makeInMemoryClusterRepo([primaryArticle]);
    const enqueued: string[] = [];
    const editorialQueue: EditorialQueueProducer = {
      async add(_name, _data, opts) {
        enqueued.push(opts.jobId);
        return { id: opts.jobId };
      },
    };

    const res = await processArticleClustering("art-primary", "org-1", "corr-p", {
      repo,
      editorialQueue,
      circuitBreaker: {
        assertWithinDailyBudget: vi.fn().mockResolvedValue({ allowed: true }),
        recordSpend: vi.fn().mockResolvedValue(0.001),
      },
      brandIds: ["brand-bp"],
      embeddingDeps: { embedFn: async () => makeBasisVector(7, 0) },
      factDeps: {
        generateJsonFn: async () => ({
          canonical_headline: "Foreign exchange reserves rise to $25.4B",
          category: "ECONOMY",
          key_facts: [
            {
              fact: "Gross FX reserves reached $25.4 billion.",
              source_name: "Bangladesh Bank",
              source_url: "https://bb.org.bd/press/fx-reserve-update",
            },
          ],
          extracted_entities: ["Bangladesh Bank"],
          extracted_numbers: ["$25.4B"],
          corroboration_count: 1,
        }),
      },
    });

    expect(res.action).toBe("CREATED");
    expect(res.editorialTriggered).toBe(true);
    expect(enqueued).toHaveLength(1);
  });
});
