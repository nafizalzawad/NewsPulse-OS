export interface PopLedgerRow {
  id: string;
  flightId: string;
  campaignId: string;
  campaignTitle: string;
  contractedValueBdt: number;
  advertiserId: string;
  advertiserName: string;
  brandId: string;
  brandName: string;
  platform: string;
  headline: string;
  renderedAssetR2Url: string;
  livePostUrl: string | null;
  publishedAtBst: string;
  reach24h: number;
  impressions48h: number;
  engagement48h: number;
  verifiedHash: string;
}

export interface PopFilters {
  advertiserId?: string;
  campaignId?: string;
  brandId?: string;
  platform?: string;
  startDateBst?: string;
  endDateBst?: string;
}

export interface PopKpiSummary {
  totalDelivered: number;
  contractedPosts: number;
  fulfillmentPct: number;
  totalReach24h: number;
  totalImpressions48h: number;
  totalEngagements48h: number;
  effectiveCpmBdt: number | null;
  sovAchievedPct: number;
}

export interface PopFilterOptions {
  advertisers: Array<{ id: string; name: string }>;
  campaigns: Array<{ id: string; title: string; advertiserId: string }>;
  brands: Array<{ id: string; name: string }>;
  platforms: string[];
}

export interface PopReportData {
  rows: PopLedgerRow[];
  kpis: PopKpiSummary;
  options: PopFilterOptions;
  totalOrgDeliveries: number;
}
