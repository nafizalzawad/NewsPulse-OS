export interface AdvertiserRow {
  id: string;
  orgId: string;
  clientName: string;
  industryVertical: string;
  competitorBlockKeywords: string[];
  competitorBlockKeywordsBn: string[];
  activeStatus: boolean;
}

export interface CreativeKitRow {
  id: string;
  advertiserId: string;
  kitName: string;
  version: number;
  logoOnDarkSvgUrl: string;
  logoOnLightSvgUrl: string;
  logoMonoSvgUrl: string;
  brandAccentHex: string;
  surfaceTintHex: string;
  lockupLabelEn: string;
  lockupLabelBn: string;
  wcagVerified: boolean;
  active: boolean;
}

export interface FlightRow {
  id: string;
  campaignId: string;
  campaignTitle: string;
  advertiserId: string;
  advertiserName: string;
  creativeKitId: string;
  inventoryFormat: string;
  priorityTier: 1 | 2 | 3;
  sovWeight: number;
  targetPlatforms: string[];
  startAtBst: string;
  endAtBst: string;
  dailyPostCap: number | null;
  totalPostCap: number | null;
  deliveredPosts: number;
  deliveredLast7d: number;
  status: "SCHEDULED" | "ACTIVE" | "PAUSED" | "EXHAUSTED" | "EXPIRED";
}

export interface AdOpsSnapshot {
  advertisers: AdvertiserRow[];
  creativeKits: CreativeKitRow[];
  flights: FlightRow[];
  total7dDeliveries: number;
}
