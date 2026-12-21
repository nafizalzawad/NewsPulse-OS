import {
  requireHttpsMediaUrl,
  type SocialPublishInput,
  type SocialPublishResult,
  type SocialPublisherAdapter,
} from "./types.js";

export const DEFAULT_LINKEDIN_API_BASE = "https://api.linkedin.com";
export const DEFAULT_LINKEDIN_API_VERSION = "202501";

export interface LinkedInPublisherOptions {
  apiBase?: string;
  /** Pinned `LinkedIn-Version` YYYYMM header; defaults to `process.env.LINKEDIN_API_VERSION` or `202501`. */
  linkedInVersion?: string;
  fetchFn?: typeof fetch;
}

interface LinkedInInitializeUploadResponse {
  value?: {
    uploadUrl?: string;
    image?: string;
    document?: string;
  };
  message?: string;
}

export function resolveLinkedInVersion(options: LinkedInPublisherOptions = {}): string {
  const raw = (
    options.linkedInVersion ??
    process.env["LINKEDIN_API_VERSION"] ??
    DEFAULT_LINKEDIN_API_VERSION
  ).trim();
  if (!/^\d{6}$/.test(raw)) {
    throw new Error(`Invalid LinkedIn-Version "${raw}" (expected YYYYMM format, e.g. 202501)`);
  }
  return raw;
}

function buildLinkedInHeaders(
  accessToken: string,
  linkedInVersion: string,
): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    "LinkedIn-Version": linkedInVersion,
    "X-Restli-Protocol-Version": "2.0.0",
    "Content-Type": "application/json",
  };
}

function normalizeOrganizationUrn(rawOrgId: string): string {
  const clean = rawOrgId.trim();
  if (clean.startsWith("urn:li:organization:")) {
    return clean;
  }
  if (!/^\d+$/.test(clean)) {
    throw new Error(`Invalid LinkedIn organization ID: "${rawOrgId}"`);
  }
  return `urn:li:organization:${clean}`;
}

async function fetchR2Binary(
  assetUrl: string,
  expectedKind: "image" | "PDF document",
  fetchFn: typeof fetch,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  const safeUrl = requireHttpsMediaUrl(assetUrl, `LinkedIn ${expectedKind} URL`);
  const res = await fetchFn(safeUrl, { method: "GET" });
  if (!res.ok) {
    throw new Error(`Failed to fetch R2 ${expectedKind} (${res.status}) from ${safeUrl}`);
  }
  const buffer = await res.arrayBuffer();
  const contentType =
    res.headers.get("content-type") ??
    (expectedKind === "PDF document" ? "application/pdf" : "image/jpeg");
  return { bytes: new Uint8Array(buffer), contentType };
}

async function initializeAndUploadMedia(params: {
  apiBase: string;
  endpointPath: "/rest/images?action=initializeUpload" | "/rest/documents?action=initializeUpload";
  assetField: "image" | "document";
  ownerUrn: string;
  accessToken: string;
  linkedInVersion: string;
  sourceAssetUrl: string;
  expectedKind: "image" | "PDF document";
  fetchFn: typeof fetch;
}): Promise<string> {
  const initRes = await params.fetchFn(`${params.apiBase}${params.endpointPath}`, {
    method: "POST",
    headers: buildLinkedInHeaders(params.accessToken, params.linkedInVersion),
    body: JSON.stringify({
      initializeUploadRequest: {
        owner: params.ownerUrn,
      },
    }),
  });

  const initData = (await initRes.json()) as LinkedInInitializeUploadResponse;
  const uploadUrl = initData.value?.uploadUrl;
  const mediaUrn = initData.value?.[params.assetField];

  if (!initRes.ok || !uploadUrl || !mediaUrn) {
    throw new Error(
      `LinkedIn initializeUpload (${params.assetField}) failed (${initRes.status}): ${initData.message ?? "missing uploadUrl or URN"}`,
    );
  }

  const binary = await fetchR2Binary(params.sourceAssetUrl, params.expectedKind, params.fetchFn);
  const putRes = await params.fetchFn(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": binary.contentType,
    },
    body: Buffer.from(binary.bytes),
  });

  if (!putRes.ok) {
    throw new Error(`LinkedIn binary upload (${params.assetField}) failed (${putRes.status})`);
  }

  return mediaUrn;
}

async function createLinkedInPost(params: {
  apiBase: string;
  authorUrn: string;
  accessToken: string;
  linkedInVersion: string;
  commentary: string;
  mediaUrn: string;
  mediaTitle: string;
  fetchFn: typeof fetch;
}): Promise<SocialPublishResult> {
  const postRes = await params.fetchFn(`${params.apiBase}/rest/posts`, {
    method: "POST",
    headers: buildLinkedInHeaders(params.accessToken, params.linkedInVersion),
    body: JSON.stringify({
      author: params.authorUrn,
      commentary: params.commentary,
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      content: {
        media: {
          title: params.mediaTitle,
          id: params.mediaUrn,
        },
      },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
  });

  if (!postRes.ok) {
    let errText = "";
    try {
      errText = await postRes.text();
    } catch {
      // Response body unreadable; fall back to status code only.
    }
    throw new Error(
      `LinkedIn POST /rest/posts failed (${postRes.status})${errText ? `: ${errText}` : ""}`,
    );
  }

  const restliId = postRes.headers.get("x-restli-id");
  let postUrn = restliId;
  if (!postUrn) {
    try {
      const body = (await postRes.json()) as { id?: string };
      postUrn = body.id ?? null;
    } catch {
      postUrn = null;
    }
  }
  if (!postUrn) {
    throw new Error("LinkedIn POST /rest/posts response missing x-restli-id header and id field");
  }

  return {
    platform: "LINKEDIN",
    externalPostId: postUrn,
    livePostUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}/`,
    mediaId: params.mediaUrn,
    rateLimitHintMs: null,
  };
}

/**
 * LinkedIn REST Posts API publisher for `urn:li:organization:{orgId}` supporting:
 * - Single Briefing Card (`POST /rest/images?action=initializeUpload` -> R2 binary PUT -> `POST /rest/posts`)
 * - Multi-Page Executive Briefing PDF Carousel (`POST /rest/documents?action=initializeUpload` -> R2 PDF PUT -> `POST /rest/posts`)
 */
export async function publishLinkedInPost(
  params: {
    organizationId: string;
    accessToken: string;
    commentary: string;
    imageUrl?: string;
    pdfDocumentUrl?: string;
    documentTitle?: string;
  },
  options: LinkedInPublisherOptions = {},
): Promise<SocialPublishResult> {
  const apiBase = (options.apiBase ?? DEFAULT_LINKEDIN_API_BASE).replace(/\/+$/, "");
  const linkedInVersion = resolveLinkedInVersion(options);
  const fetchFn = options.fetchFn ?? fetch;
  const ownerUrn = normalizeOrganizationUrn(params.organizationId);

  if (params.pdfDocumentUrl) {
    const documentUrn = await initializeAndUploadMedia({
      apiBase,
      endpointPath: "/rest/documents?action=initializeUpload",
      assetField: "document",
      ownerUrn,
      accessToken: params.accessToken,
      linkedInVersion,
      sourceAssetUrl: params.pdfDocumentUrl,
      expectedKind: "PDF document",
      fetchFn,
    });

    return createLinkedInPost({
      apiBase,
      authorUrn: ownerUrn,
      accessToken: params.accessToken,
      linkedInVersion,
      commentary: params.commentary,
      mediaUrn: documentUrn,
      mediaTitle: (params.documentTitle ?? "Executive Briefing").trim().slice(0, 200),
      fetchFn,
    });
  }

  if (!params.imageUrl) {
    throw new Error("LinkedIn publish requires either pdfDocumentUrl or imageUrl");
  }

  const imageUrn = await initializeAndUploadMedia({
    apiBase,
    endpointPath: "/rest/images?action=initializeUpload",
    assetField: "image",
    ownerUrn,
    accessToken: params.accessToken,
    linkedInVersion,
    sourceAssetUrl: params.imageUrl,
    expectedKind: "image",
    fetchFn,
  });

  return createLinkedInPost({
    apiBase,
    authorUrn: ownerUrn,
    accessToken: params.accessToken,
    linkedInVersion,
    commentary: params.commentary,
    mediaUrn: imageUrn,
    mediaTitle: (params.documentTitle ?? "NewsPulse Briefing").trim().slice(0, 200),
    fetchFn,
  });
}

export function createLinkedInAdapter(
  options: LinkedInPublisherOptions = {},
): SocialPublisherAdapter {
  return {
    platform: "LINKEDIN",
    isEnabled: () => true,
    publish(input: SocialPublishInput): Promise<SocialPublishResult> {
      return publishLinkedInPost(
        {
          organizationId: input.externalAccountId,
          accessToken: input.accessToken,
          commentary: input.caption,
          imageUrl: input.imageUrl,
          ...(input.pdfDocumentUrl !== undefined ? { pdfDocumentUrl: input.pdfDocumentUrl } : {}),
          ...(input.documentTitle !== undefined ? { documentTitle: input.documentTitle } : {}),
        },
        options,
      );
    },
  };
}
