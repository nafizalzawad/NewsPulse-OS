import { describe, expect, it } from "vitest";
import {
  EditorialPayloadSchema,
  validateEditorialPayload,
  type EditorialPayload,
} from "./index.js";

function validEditorial(): EditorialPayload {
  return {
    language: "BILINGUAL",
    category: "Economy",
    kicker: "অর্থনীতি আপডেট",
    headline: "বাংলাদেশ ব্যাংকের নতুন নীতিমালায় রপ্তানি প্রবৃদ্ধি ১২% বেড়েছে",
    highlight_token: "১২% বেড়েছে",
    executive_bullets: [
      "রপ্তানি আয় আগের প্রান্তিকের চেয়ে ১২% বৃদ্ধি পেয়েছে",
      "রেমিট্যান্স প্রবাহে স্থিতিশীলতা ফিরে এসেছে",
      "ব্যাংকিং খাতে তারল্য চাপ কমেছে",
    ],
    source_credit: "Bangladesh Bank Press Release",
    published_timestamp_bst: "2026-12-20T16:30:00+06:00",
    carousel_slides: [
      { index: 1, title: "মূল খবর", body: "রপ্তানি খাতে উল্লেখযোগ্য প্রবৃদ্ধি রেকর্ড করা হয়েছে।" },
      { index: 2, title: "মূল তথ্য", body: "গত তিন মাসে বৈদেশিক মুদ্রার রিজার্ভ বেড়েছে।" },
      { index: 3, title: "নীতিমালা", body: "নতুন সার্কুলারে রপ্তানিকারকদের সুবিধা দেওয়া হয়েছে।" },
      { index: 4, title: "প্রভাব", body: "আগামী প্রান্তিকে উৎপাদন আরও বাড়বে বলে আশা করা হচ্ছে।" },
    ],
    caption_text: "বিস্তারিত তথ্য ও বিশ্লেষণ দেখুন আমাদের পরবর্তী স্লাইডে।",
    hashtags: ["#BangladeshEconomy", "#Exports", "#NewsPulse"],
  };
}

describe("EditorialPayloadSchema", () => {
  it("accepts a valid bilingual editorial payload with 4-6 carousel slides", () => {
    const parsed = validateEditorialPayload(validEditorial());
    expect(parsed.language).toBe("BILINGUAL");
    expect(parsed.executive_bullets).toHaveLength(3);
  });

  it("accepts payloads without optional carousel_slides", () => {
    const input = validEditorial();
    delete input.carousel_slides;
    expect(EditorialPayloadSchema.safeParse(input).success).toBe(true);
  });

  it("rejects unknown keys strictly", () => {
    const input = { ...validEditorial(), font_size: 48 };
    expect(EditorialPayloadSchema.safeParse(input).success).toBe(false);

    const slideWithExtra = validEditorial();
    if (slideWithExtra.carousel_slides?.[0]) {
      (slideWithExtra.carousel_slides[0] as Record<string, unknown>)["color"] = "#ffffff";
    }
    expect(EditorialPayloadSchema.safeParse(slideWithExtra).success).toBe(false);
  });

  it("rejects CSS, HTML tags, inline styles, hex colors, and rgb() in editorial strings", () => {
    const maliciousValues = [
      "<script>alert(1)</script> Breaking news",
      "<span class='hl'>Headline</span>",
      "Big news color: #E11D48 today",
      "Headline with #fff highlight",
      "Headline style='font-size:40px'",
      "Headline rgba(255, 0, 0, 0.5)",
      "Headline background-color: black",
      "Headline { font-weight: 700; }",
    ];

    for (const bad of maliciousValues) {
      const input = validEditorial();
      input.headline = bad;
      expect(EditorialPayloadSchema.safeParse(input).success, `Should reject: ${bad}`).toBe(false);
    }

    const badBullet = validEditorial();
    badBullet.executive_bullets = ["Valid bullet", "Injected #123456 bullet"];
    expect(EditorialPayloadSchema.safeParse(badBullet).success).toBe(false);

    const badCaption = validEditorial();
    badCaption.caption_text = "Click <b>here</b> now";
    expect(EditorialPayloadSchema.safeParse(badCaption).success).toBe(false);

    const badSlide = validEditorial();
    if (badSlide.carousel_slides?.[0]) {
      badSlide.carousel_slides[0].body = "Contains rgb(10, 20, 30)";
    }
    expect(EditorialPayloadSchema.safeParse(badSlide).success).toBe(false);
  });

  it("rejects more than 3 executive_bullets", () => {
    const input = validEditorial();
    input.executive_bullets.push("Fourth bullet should fail");
    expect(EditorialPayloadSchema.safeParse(input).success).toBe(false);
  });

  it("rejects carousel_slides outside 4..6 slides", () => {
    const tooFew = validEditorial();
    tooFew.carousel_slides = tooFew.carousel_slides?.slice(0, 3);
    expect(EditorialPayloadSchema.safeParse(tooFew).success).toBe(false);

    const tooMany = validEditorial();
    tooMany.carousel_slides = [
      ...(tooMany.carousel_slides ?? []),
      { index: 5, title: "Slide 5", body: "Content five." },
      { index: 6, title: "Slide 6", body: "Content six." },
      { index: 7, title: "Slide 7", body: "Content seven." },
    ];
    expect(EditorialPayloadSchema.safeParse(tooMany).success).toBe(false);
  });

  it("rejects non-BST timestamps", () => {
    const input = validEditorial();
    input.published_timestamp_bst = "2026-12-20T10:30:00Z";
    expect(EditorialPayloadSchema.safeParse(input).success).toBe(false);
  });

  it("rejects malformed hashtags without leading #", () => {
    const input = validEditorial();
    input.hashtags = ["missingHash"];
    expect(EditorialPayloadSchema.safeParse(input).success).toBe(false);
  });
});
