import type { CostCircuitBreaker } from "./cost-circuit-breaker.js";

/** Matches Migration 0002 `vector(768)` HNSW cosine index standard. */
export const EMBEDDING_DIMENSION = 768;
export const EMBEDDING_BODY_CHAR_LIMIT = 1200;
export const DEFAULT_EMBEDDING_MODEL = "text-embedding-004";
export const DEFAULT_EMBEDDING_COST_PER_1K_CHARS_USD = 0.000025;

export interface EmbeddingDeps {
  circuitBreaker: Pick<CostCircuitBreaker, "assertWithinDailyBudget" | "recordSpend">;
  apiKey?: string;
  model?: string;
  fetchFn?: typeof fetch;
  costPer1kCharsUsd?: number;
  embedFn?: (text: string) => Promise<number[]>;
}

/**
 * Build deterministic embedding input: `title + "\n" + first 1,200 chars of clean body` (NFC).
 */
export function buildEmbeddingInput(title: string, cleanBody: string): string {
  const normTitle = title.normalize("NFC").trim();
  const normBody = cleanBody.normalize("NFC").trim().slice(0, EMBEDDING_BODY_CHAR_LIMIT);
  return normBody.length > 0 ? `${normTitle}\n${normBody}` : normTitle;
}

/**
 * L2-normalize a 768-dim vector so dot product equals cosine similarity.
 */
export function l2Normalize(vector: readonly number[]): number[] {
  if (vector.length !== EMBEDDING_DIMENSION) {
    throw new RangeError(
      `Expected ${EMBEDDING_DIMENSION}-dim embedding vector, got ${vector.length}`,
    );
  }
  let sumSq = 0;
  for (const val of vector) {
    if (!Number.isFinite(val)) {
      throw new RangeError("Embedding vector contains non-finite value");
    }
    sumSq += val * val;
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0) {
    throw new RangeError("Cannot L2-normalize a zero-norm embedding vector");
  }
  return vector.map((val) => val / norm);
}

/**
 * Cosine distance (`1 - cosine_similarity`, range `[0, 2]`) matching pgvector `<=>`.
 */
export function cosineDistance(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || a.length !== EMBEDDING_DIMENSION) {
    throw new RangeError(`Vectors must both have length ${EMBEDDING_DIMENSION}`);
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 1;
  const similarity = Math.max(-1, Math.min(1, dot / denom));
  return 1 - similarity;
}

/**
 * Recompute running mean centroid embedding and re-normalize to unit L2 length.
 */
export function computeRunningMeanCentroid(
  prevCentroid: readonly number[],
  prevCount: number,
  nextEmbedding: readonly number[],
): number[] {
  if (prevCentroid.length !== EMBEDDING_DIMENSION || nextEmbedding.length !== EMBEDDING_DIMENSION) {
    throw new RangeError(`Centroids must have length ${EMBEDDING_DIMENSION}`);
  }
  if (prevCount < 1) {
    return l2Normalize(nextEmbedding);
  }
  const total = prevCount + 1;
  const mean: number[] = [];
  for (let i = 0; i < EMBEDDING_DIMENSION; i += 1) {
    const p = prevCentroid[i] ?? 0;
    const n = nextEmbedding[i] ?? 0;
    mean.push((p * prevCount + n) / total);
  }
  return l2Normalize(mean);
}

/**
 * Generate an L2-normalized 768-dim embedding over `title + "\n" + first 1,200 chars`
 * while checking & recording daily `embeddings` spend in `CostCircuitBreaker`.
 */
export async function generateArticleEmbedding(
  title: string,
  cleanBody: string,
  orgId: string,
  deps: EmbeddingDeps,
): Promise<number[]> {
  const inputText = buildEmbeddingInput(title, cleanBody);
  const costPer1k = deps.costPer1kCharsUsd ?? DEFAULT_EMBEDDING_COST_PER_1K_CHARS_USD;
  const estimatedCostUsd = Number(((inputText.length / 1000) * costPer1k).toFixed(8));

  await deps.circuitBreaker.assertWithinDailyBudget(orgId, "embeddings", estimatedCostUsd);

  let rawVector: number[];
  if (deps.embedFn) {
    rawVector = await deps.embedFn(inputText);
  } else {
    const apiKey = deps.apiKey ?? process.env["GEMINI_API_KEY"] ?? "";
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured for embedding generation");
    }
    const model = deps.model ?? process.env["EMBEDDING_MODEL"] ?? DEFAULT_EMBEDDING_MODEL;
    const fetchFn = deps.fetchFn ?? fetch;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:embedContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetchFn(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: `models/${model}`,
        content: { parts: [{ text: inputText }] },
        outputDimensionality: EMBEDDING_DIMENSION,
      }),
    });
    if (!res.ok) {
      throw new Error(`Gemini embedding request failed (${res.status})`);
    }
    const json = (await res.json()) as { embedding?: { values?: number[] } };
    if (!json.embedding?.values) {
      throw new Error("Gemini embedding response missing embedding.values");
    }
    rawVector = json.embedding.values;
  }

  await deps.circuitBreaker.recordSpend(orgId, "embeddings", estimatedCostUsd);
  return l2Normalize(rawVector);
}
