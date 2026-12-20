import { describe, expect, it, vi } from "vitest";
import {
  EDITORIAL_BUDGETS,
  EDITORIAL_GEMINI_RESPONSE_SCHEMA,
  buildEditorialSystemPrompt,
  collectExpectedSources,
  validateEditorialDraft,
  type EditorialBrandConfig,
  type EditorialPromptClusterInput,
} from "../prompts/editorial-rewriter.js";
import {
  EditorialValidationError,
  formatBstTimestamp,
  processEditorialRewrite,
  runMultiBrandEditorialFanOut,
  type CreateGeneratedPostInput,
  type EditorialLlmRequest,
  type EditorialRepository,
  type FactAuditQueueProducer,
} from "./editorial-worker.js";

const SAMPLE_CLUSTER: EditorialPromptClusterInput = {
  id: "cluster-bb-policy",
  canonical_headline: "বাংলাদেশ ব্যাংক নীতি সুদহার ৫০ বেসিস পয়েন্ট বাড়াল",
  category: "ECONOMY",
  merged_facts_jsonb: {
    canonical_headline: "বাংলাদেশ ব্যাংক নীতি সুদহার ৫০ বেসিস পয়েন্ট বাড়াল",
    category: "ECONOMY",
    key_facts: [
      {
        fact: "বাংলাদেশ ব্যাংক নীতি সুদহার 50 bps বাড়িয়ে 10% করেছে।",
        source_name: "বাংলাদেশ ব্যাংক",
        source_url: "https://bb.org.bd/policy-rate-dec-2026",
      },
      {
        fact: "রপ্তানি তহবিলে ৳১০০ কোটি তারল্য সহায়তা অপরিবর্তিত রয়েছে।",
        source_name: "টিবিএস",
        source_url: "https://tbsnews.net/bb-lifts-policy-rate-50-bps",
      },
    ],
    extracted_entities: ["বাংলাদেশ ব্যাংক", "Bangladesh Bank", "টিবিএস"],
    extracted_numbers: ["50 bps", "10%", "৳১০০ কোটি"],
    sources: [
      { source_name: "বাংলাদেশ ব্যাংক", source_url: "https://bb.org.bd/policy-rate-dec-2026" },
      { source_name: "টিবিএস", source_url: "https://tbsnews.net/bb-lifts-policy-rate-50-bps" },
    ],
    corroboration_count: 2,
  },
};

const BRAND_BN: EditorialBrandConfig = {
  id: "brand-bn",
  name: "বিজনেস পালস বিডি",
  slug: "business-pulse-bd",
  language_mode: "BN",
  editorial_persona_prompt: "Crisp, authoritative Bangla financial briefing voice.",
  token_version: "2.4.0",
};

const BRAND_EN: EditorialBrandConfig = {
  id: "brand-en",
  name: "Dhaka Executive Brief",
  slug: "dhaka-exec-en",
  language_mode: "EN",
  editorial_persona_prompt: "Economist-style concise English executive memo tone.",
  token_version: "1.2.0",
};

const VALID_BN_DRAFT = {
  language: "BN",
  category: "ECONOMY",
  kicker: "মুদ্রানীতি আপডেট",
  headline: "নীতি সুদহার ৫০ বেসিস পয়েন্ট বাড়িয়ে ১০% করল বাংলাদেশ ব্যাংক",
  highlight_token: "১০% রেপো রেট",
  executive_bullets: [
    "কেন্দ্রীয় ব্যাংক নীতি সুদহার 50 bps বাড়িয়ে 10% নির্ধারণ করেছে।",
    "রপ্তানি তহবিলে ৳১০০ কোটি তারল্য সহায়তা অপরিবর্তিত রাখা হয়েছে।",
  ],
  source_credit: "সূত্র: বাংলাদেশ ব্যাংক / টিবিএস",
  published_timestamp_bst: "2026-12-20T22:00:00+06:00",
  carousel_slides: [
    { index: 1, title: "রেপো রেটে ৫০ বিপিএস বৃদ্ধি", body: "নীতি সুদহার এখন 10% এ উন্নীত হয়েছে।" },
    { index: 2, title: "রপ্তানি তহবিলের অবস্থা", body: "৳১০০ কোটি তারল্য সহায়তা অপরিবর্তিত আছে।" },
    {
      index: 3,
      title: "মূল্যস্ফীতি নিয়ন্ত্রণ লক্ষ্য",
      body: "তথ্য অনুযায়ী কেন্দ্রীয় ব্যাংকের সিদ্ধান্ত কার্যকর।",
    },
    { index: 4, title: "সূত্র ও সারসংক্ষেপ", body: "বাংলাদেশ ব্যাংক ও টিবিএসের তথ্যে নিশ্চিত।" },
  ],
  caption_text:
    "বাংলাদেশ ব্যাংক নীতি সুদহার 50 bps বাড়িয়ে 10% করেছে। ৳১০০ কোটি রপ্তানি তহবিল অপরিবর্তিত।",
  hashtags: ["#BangladeshBank", "#অর্থনীতি", "#RepoRate"],
};

const VALID_EN_DRAFT = {
  language: "EN",
  category: "ECONOMY",
  kicker: "MONETARY POLICY",
  headline: "Bangladesh Bank raises repo rate by 50 bps to 10%",
  highlight_token: "+50 bps",
  executive_bullets: [
    "Policy rate increases by 50 bps to reach 10%.",
    "Export liquidity support of ৳১০০ কোটি remains unchanged.",
  ],
  source_credit: "Source: Bangladesh Bank / TBS",
  published_timestamp_bst: "2026-12-20T22:00:00+06:00",
  caption_text:
    "Bangladesh Bank lifted the policy rate by 50 bps to 10%. Export support holds at ৳১০০ কোটি.",
  hashtags: ["#BangladeshBank", "#MonetaryPolicy"],
};

function makeInMemoryDeps() {
  const savedPosts: CreateGeneratedPostInput[] = [];
  const auditJobs: Array<{ name: string; data: unknown; jobId: string }> = [];
  const brandMap = new Map<string, EditorialBrandConfig>([
    [BRAND_BN.id, BRAND_BN],
    [BRAND_EN.id, BRAND_EN],
  ]);

  const repo: EditorialRepository = {
    async getCluster(id) {
      return id === SAMPLE_CLUSTER.id ? SAMPLE_CLUSTER : null;
    },
    async getBrand(id) {
      return brandMap.get(id) ?? null;
    },
    async createGeneratedPost(input) {
      savedPosts.push(input);
      return { id: `post-${savedPosts.length}` };
    },
  };

  const factAuditQueue: FactAuditQueueProducer = {
    async add(name, data, opts) {
      auditJobs.push({ name, data, jobId: opts.jobId });
      return { id: opts.jobId };
    },
  };

  const circuitBreaker = {
    assertWithinDailyBudget: vi.fn().mockResolvedValue({ allowed: true }),
    recordSpend: vi.fn().mockResolvedValue(0.008),
  };

  return { repo, factAuditQueue, circuitBreaker, savedPosts, auditJobs };
}

describe("Stage 3 Multi-Brand Editorial Persona Rewriter", () => {
  it("exposes strict JSON schema and system prompt without any CSS/hex/style keys", () => {
    const schemaKeys = Object.keys(EDITORIAL_GEMINI_RESPONSE_SCHEMA.properties);
    expect(schemaKeys).not.toContain("style");
    expect(schemaKeys).not.toContain("css");
    expect(schemaKeys).not.toContain("color");
    expect(schemaKeys).not.toContain("fontSize");
    expect(EDITORIAL_GEMINI_RESPONSE_SCHEMA.additionalProperties).toBe(false);

    const sysPrompt = buildEditorialSystemPrompt(BRAND_BN);
    expect(sysPrompt).toContain("50 bps");
    expect(sysPrompt).toContain(`<= ${EDITORIAL_BUDGETS.kickerMaxChars} characters`);
    expect(sysPrompt).toContain(`${EDITORIAL_BUDGETS.headlineMaxWordsBn} words maximum`);
    expect(sysPrompt).toContain("NEVER output HTML tags, CSS rules");
  });

  it("rejects HTML/CSS, hex codes, unknown keys, font directives, emojis, and missing attribution", () => {
    const expectedSources = collectExpectedSources(SAMPLE_CLUSTER.merged_facts_jsonb);

    // HTML & hex code injection
    const cssLeak = validateEditorialDraft(
      { ...VALID_BN_DRAFT, headline: "<span style='color:#ff0000'>নীতি সুদহার বাড়ল</span>" },
      { languageMode: "BN", expectedSources },
    );
    expect(cssLeak.ok).toBe(false);

    // Hex code in caption
    const hexLeak = validateEditorialDraft(
      { ...VALID_BN_DRAFT, caption_text: "ব্যাংকিং আপডেট ব্যাকগ্রাউন্ড #0B0E14 রঙের সাথে।" },
      { languageMode: "BN", expectedSources },
    );
    expect(hexLeak.ok).toBe(false);

    // Extra unknown key rejected by `.strict()`
    const extraKey = validateEditorialDraft(
      { ...VALID_BN_DRAFT, font_color: "#FFFFFF" },
      { languageMode: "BN", expectedSources },
    );
    expect(extraKey.ok).toBe(false);

    // Font directive leakage
    const fontLeak = validateEditorialDraft(
      { ...VALID_BN_DRAFT, kicker: "Hind Siliguri আপডেট" },
      { languageMode: "BN", expectedSources },
    );
    expect(fontLeak.ok).toBe(false);

    // Emoji used as UI icon in kicker / bullets
    const emojiLeak = validateEditorialDraft(
      { ...VALID_BN_DRAFT, kicker: "ব্রেকিং নিউজ" + " \u{1F525}" },
      { languageMode: "BN", expectedSources },
    );
    expect(emojiLeak.ok).toBe(false);

    // Missing source attribution
    const missingSource = validateEditorialDraft(
      { ...VALID_BN_DRAFT, source_credit: "সূত্র: নিজস্ব প্রতিবেদক" },
      { languageMode: "BN", expectedSources },
    );
    expect(missingSource.ok).toBe(false);
    if (!missingSource.ok) {
      expect(missingSource.errors.some((e) => e.includes("source_credit"))).toBe(true);
    }

    // Valid draft passes cleanly
    const valid = validateEditorialDraft(VALID_BN_DRAFT, {
      languageMode: "BN",
      expectedSources,
    });
    expect(valid.ok).toBe(true);
  });

  it("enforces Bangla (<=11 words) and English (<=13 words) headline and studio budgets", () => {
    const expectedBn = collectExpectedSources(SAMPLE_CLUSTER.merged_facts_jsonb);
    const longBnHeadline =
      "বাংলাদেশ ব্যাংক আজকের সভায় নীতি সুদহার পঞ্চাশ বেসিস পয়েন্ট বাড়িয়ে দশ শতাংশ করল দেশের বাজারে";
    const bnRes = validateEditorialDraft(
      { ...VALID_BN_DRAFT, headline: longBnHeadline },
      { languageMode: "BN", expectedSources: expectedBn },
    );
    expect(bnRes.ok).toBe(false);
    if (!bnRes.ok) {
      expect(bnRes.errors.some((e) => e.includes("exceeds max 11 words"))).toBe(true);
    }

    const longEnHeadline =
      "Bangladesh Bank decisively raises its benchmark policy repo rate today by fifty basis points to ten percent";
    const enRes = validateEditorialDraft(
      { ...VALID_EN_DRAFT, headline: longEnHeadline },
      { languageMode: "EN" },
    );
    expect(enRes.ok).toBe(false);
    if (!enRes.ok) {
      expect(enRes.errors.some((e) => e.includes("exceeds max 13 words"))).toBe(true);
    }

    // Kicker, highlight token, executive bullets exact count, carousel slides exact count
    const budgetFail = validateEditorialDraft(
      {
        ...VALID_BN_DRAFT,
        kicker: "অর্থনীতি ও মুদ্রানীতি সংক্রান্ত জরুরি আপডেট রিপোর্ট",
        highlight_token: "১০% রেপো রেট এখন সর্বোচ্চ সীমায়",
        executive_bullets: ["একটি মাত্র বুলেট পয়েন্ট দেওয়া হলো এখানে।"],
        carousel_slides: [
          { index: 1, title: "স্লাইড ১", body: "তথ্য ১" },
          { index: 2, title: "স্লাইড ২", body: "তথ্য ২" },
          { index: 3, title: "স্লাইড ৩", body: "তথ্য ৩" },
          { index: 4, title: "স্লাইড ৪", body: "তথ্য ৪" },
          { index: 5, title: "স্লাইড ৫", body: "তথ্য ৫" },
        ],
      },
      { languageMode: "BN", expectedSources: expectedBn },
    );
    expect(budgetFail.ok).toBe(false);
    if (!budgetFail.ok) {
      expect(budgetFail.errors.some((e) => e.startsWith("kicker:"))).toBe(true);
      expect(budgetFail.errors.some((e) => e.startsWith("highlight_token:"))).toBe(true);
      expect(budgetFail.errors.some((e) => e.startsWith("executive_bullets:"))).toBe(true);
      expect(budgetFail.errors.some((e) => e.startsWith("carousel_slides:"))).toBe(true);
    }
  });

  it("repairs invalid drafts by feeding exact Zod errors back to the LLM (max 2 retries)", async () => {
    const env = makeInMemoryDeps();
    const promptsSeen: EditorialLlmRequest[] = [];

    const generateJsonFn = vi.fn(async (req: EditorialLlmRequest) => {
      promptsSeen.push(req);
      if (req.attempt === 1) {
        return {
          ...VALID_BN_DRAFT,
          headline: "<b>#ff5500 নীতি সুদহার বাড়ল</b>",
          source_credit: "সূত্র: বাংলাদেশ ব্যাংক",
        };
      }
      return VALID_BN_DRAFT;
    });

    const result = await processEditorialRewrite(
      SAMPLE_CLUSTER.id,
      BRAND_BN.id,
      "org-1",
      "corr-repair",
      {
        repo: env.repo,
        factAuditQueue: env.factAuditQueue,
        circuitBreaker: env.circuitBreaker,
        generateJsonFn,
        nowFn: () => new Date("2026-12-20T16:00:00Z"),
      },
    );

    expect(result.attempts).toBe(2);
    expect(result.repaired).toBe(true);
    expect(promptsSeen[1]?.isRepair).toBe(true);
    expect(promptsSeen[1]?.userPrompt).toContain("VALIDATION ERRORS TO FIX:");
    expect(promptsSeen[1]?.userPrompt).toContain("headline:");
    expect(env.savedPosts).toHaveLength(1);
    expect(env.savedPosts[0]?.approval_status).toBe("PENDING");
    expect(env.savedPosts[0]?.risk_tier).toBe("TIER_3_MANDATORY_HITL");
    expect(env.auditJobs).toHaveLength(1);
  });

  it("throws EditorialValidationError after 2 failed retries without saving or enqueueing", async () => {
    const env = makeInMemoryDeps();
    const generateJsonFn = vi.fn(async () => ({
      ...VALID_BN_DRAFT,
      headline: "<div style='color:#00ff00'>bad</div>",
    }));

    await expect(
      processEditorialRewrite(SAMPLE_CLUSTER.id, BRAND_BN.id, "org-1", "corr-fail", {
        repo: env.repo,
        factAuditQueue: env.factAuditQueue,
        circuitBreaker: env.circuitBreaker,
        generateJsonFn,
      }),
    ).rejects.toBeInstanceOf(EditorialValidationError);

    expect(generateJsonFn).toHaveBeenCalledTimes(3); // initial + 2 repair retries
    expect(env.savedPosts).toHaveLength(0);
    expect(env.auditJobs).toHaveLength(0);
  });

  it("fans out one cluster into distinct Bangla and English brand outputs with verbatim numbers", async () => {
    const env = makeInMemoryDeps();
    const generateJsonFn = vi.fn(async (req: EditorialLlmRequest) => {
      return req.systemPrompt.includes("Target language mode: BN")
        ? VALID_BN_DRAFT
        : VALID_EN_DRAFT;
    });

    const results = await runMultiBrandEditorialFanOut(
      SAMPLE_CLUSTER.id,
      [BRAND_BN.id, BRAND_EN.id],
      "org-1",
      "corr-fanout",
      {
        repo: env.repo,
        factAuditQueue: env.factAuditQueue,
        circuitBreaker: env.circuitBreaker,
        generateJsonFn,
        sourceAliases: {
          "বাংলাদেশ ব্যাংক": ["Bangladesh Bank"],
          টিবিএস: ["TBS"],
        },
      },
    );

    expect(results).toHaveLength(2);
    const [bnOut, enOut] = results;
    expect(bnOut?.payload.language).toBe("BN");
    expect(enOut?.payload.language).toBe("EN");
    expect(bnOut?.payload.headline).not.toBe(enOut?.payload.headline);
    expect(bnOut?.payload.caption_text).toContain("50 bps");
    expect(enOut?.payload.caption_text).toContain("50 bps");
    expect(bnOut?.payload.caption_text).toContain("৳১০০ কোটি");
    expect(enOut?.payload.caption_text).toContain("৳১০০ কোটি");
    expect(bnOut?.tokenVersion).toBe("2.4.0");
    expect(enOut?.tokenVersion).toBe("1.2.0");
    expect(env.savedPosts).toHaveLength(2);
    expect(env.auditJobs).toHaveLength(2);
    expect(env.auditJobs[0]?.jobId).not.toBe(env.auditJobs[1]?.jobId);
    expect(formatBstTimestamp(new Date("2026-12-20T16:00:00Z"))).toBe("2026-12-20T22:00:00+06:00");
  });
});
