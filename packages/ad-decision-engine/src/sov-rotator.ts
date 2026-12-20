import type { AdFlightCandidate } from "./types.js";

export const SOV_DEFICIT_TOLERANCE = 1e-9;

export interface SovScoreEntry {
  flight_id: string;
  target_share: number;
  actual_share: number;
  deficit: number;
}

export interface SovRotationResult {
  winner: AdFlightCandidate | null;
  winningPriorityTier: 1 | 2 | 3 | null;
  sovScores: SovScoreEntry[];
}

function parseLastServedEpoch(lastServedAt: string | null): number {
  if (lastServedAt === null) {
    return Number.NEGATIVE_INFINITY;
  }
  const ms = Date.parse(lastServedAt);
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

/**
 * Step 5 — Pure Deterministic Priority Tier & 7-Day Rolling Deficit SoV Rotation.
 *
 * 1. Groups candidates by `priority_tier` ascending (`1` = Takeover, `2` = Direct Paid, `3` = House Promo)
 *    and selects ONLY the lowest numeric (highest priority) non-empty tier.
 * 2. Computes `targetShare_i = sov_weight_i / sum(sov_weight_all_competing)`.
 * 3. Computes `actualShare_i` from `rolling7dDeliveryCounts` (fallback: `flight.delivered_last_7d`).
 * 4. Picks the highest `deficit_i = targetShare_i - actualShare_i` (tolerance `1e-9`).
 * 5. Deterministic tie-breaker: never-served (`null`) first, then oldest `last_served_at ASC`,
 *    then `flight.id` lexicographical ascending. ZERO randomness.
 */
export function selectWinningFlightBySoV(
  flights: readonly AdFlightCandidate[],
  rolling7dDeliveryCounts?: Readonly<Record<string, number>> | ReadonlyMap<string, number>,
): SovRotationResult {
  if (flights.length === 0) {
    return { winner: null, winningPriorityTier: null, sovScores: [] };
  }

  let winningTier: 1 | 2 | 3 = 3;
  for (const flight of flights) {
    if (flight.priority_tier < winningTier) {
      winningTier = flight.priority_tier;
    }
  }

  const tierCandidates = flights.filter((f) => f.priority_tier === winningTier);
  const firstCandidate = tierCandidates[0];
  if (!firstCandidate) {
    return { winner: null, winningPriorityTier: null, sovScores: [] };
  }

  if (tierCandidates.length === 1) {
    return {
      winner: firstCandidate,
      winningPriorityTier: winningTier,
      sovScores: [
        {
          flight_id: firstCandidate.id,
          target_share: 1,
          actual_share: 0,
          deficit: 1,
        },
      ],
    };
  }

  const readRollingCount = (flight: AdFlightCandidate): number => {
    if (!rolling7dDeliveryCounts) {
      return Math.max(0, flight.delivered_last_7d);
    }
    if (rolling7dDeliveryCounts instanceof Map) {
      return Math.max(0, rolling7dDeliveryCounts.get(flight.id) ?? 0);
    }
    const record = rolling7dDeliveryCounts as Readonly<Record<string, number>>;
    return Math.max(0, record[flight.id] ?? 0);
  };

  const totalWeight = tierCandidates.reduce((sum, f) => sum + Math.max(0, f.sov_weight), 0);
  const counts = tierCandidates.map((f) => readRollingCount(f));
  const totalDeliveries = counts.reduce((sum, c) => sum + c, 0);

  const scored = tierCandidates.map((flight, idx) => {
    const targetShare =
      totalWeight > 0 ? Math.max(0, flight.sov_weight) / totalWeight : 1 / tierCandidates.length;
    const delivered = counts[idx] ?? 0;
    const actualShare = totalDeliveries === 0 ? 0 : delivered / totalDeliveries;
    const deficit = targetShare - actualShare;
    return {
      flight,
      score: {
        flight_id: flight.id,
        target_share: Number(targetShare.toFixed(6)),
        actual_share: Number(actualShare.toFixed(6)),
        deficit,
      },
    };
  });

  scored.sort((a, b) => {
    const diff = b.score.deficit - a.score.deficit;
    if (Math.abs(diff) > SOV_DEFICIT_TOLERANCE) {
      return diff;
    }

    const aServed = parseLastServedEpoch(a.flight.last_served_at);
    const bServed = parseLastServedEpoch(b.flight.last_served_at);
    if (aServed !== bServed) {
      return aServed - bServed;
    }

    return a.flight.id.localeCompare(b.flight.id);
  });

  const top = scored[0];
  return {
    winner: top?.flight ?? null,
    winningPriorityTier: top ? winningTier : null,
    sovScores: scored.map((item) => ({
      flight_id: item.score.flight_id,
      target_share: item.score.target_share,
      actual_share: item.score.actual_share,
      deficit: Number(item.score.deficit.toFixed(6)),
    })),
  };
}
