import { resolveAdForTarget } from "./ad-payload-builder.js";
import type { AdFlightChangeEvent, AffectedPendingDraft, PendingDraftSnapshot } from "./types.js";

/**
 * Step 6 — Pending Draft Hot-Re-Render Diff Planner.
 *
 * - `EMERGENCY_SPONSOR_KILL`: marks EVERY pending draft referencing the killed `advertiser_id`
 *   for immediate priority-1 BullMQ re-render (`< 5s` strip guarantee), removing all flights
 *   of that advertiser before re-evaluation.
 * - `CREATIVE_KIT_UPDATED`: marks ONLY drafts whose resolved `creative_kit_id` matches AND
 *   whose `previous_creative_kit_version` differs from `event.creative_kit_version`.
 * - Flight mutations (`ACTIVATED`, `PAUSED`, `EXHAUSTED`, `SWAPPED`, `FLIGHT_ACTIVATED`,
 *   `FLIGHT_PAUSED`): re-evaluates deterministically and returns ONLY drafts whose resolved
 *   `flight_id` changed (preventing redundant re-renders).
 */
export function computeAffectedPendingDrafts(
  pendingDrafts: readonly PendingDraftSnapshot[],
  event: AdFlightChangeEvent,
): AffectedPendingDraft[] {
  const affected: AffectedPendingDraft[] = [];

  for (const draft of pendingDrafts) {
    if (event.change_type === "EMERGENCY_SPONSOR_KILL") {
      const refsAdvertiser =
        draft.previous_advertiser_id === event.advertiser_id ||
        draft.input.flights.some(
          (f) => f.id === draft.previous_flight_id && f.advertiser.id === event.advertiser_id,
        );
      if (!refsAdvertiser) continue;

      const sanitizedInput = {
        ...draft.input,
        flights: draft.input.flights.filter((f) => f.advertiser.id !== event.advertiser_id),
      };
      const nextDecision = resolveAdForTarget(sanitizedInput).decision;
      affected.push({
        draft_id: draft.draft_id,
        previous_flight_id: draft.previous_flight_id,
        next_flight_id: nextDecision.active ? nextDecision.flight_id : null,
        next_decision: nextDecision,
        queue_priority: 1,
        reason: `EMERGENCY_SPONSOR_KILL:${event.advertiser_id}`,
      });
      continue;
    }

    const nextDecision = resolveAdForTarget(draft.input).decision;
    const nextFlightId = nextDecision.active ? nextDecision.flight_id : null;

    if (event.change_type === "CREATIVE_KIT_UPDATED") {
      if (!nextDecision.active || nextDecision.creative_kit_id !== event.creative_kit_id) {
        continue;
      }
      if (draft.previous_creative_kit_version === event.creative_kit_version) {
        continue;
      }
      affected.push({
        draft_id: draft.draft_id,
        previous_flight_id: draft.previous_flight_id,
        next_flight_id: nextFlightId,
        next_decision: nextDecision,
        queue_priority: 5,
        reason: `CREATIVE_KIT_UPDATED:${event.creative_kit_id}:v${event.creative_kit_version}`,
      });
      continue;
    }

    if (nextFlightId !== draft.previous_flight_id) {
      affected.push({
        draft_id: draft.draft_id,
        previous_flight_id: draft.previous_flight_id,
        next_flight_id: nextFlightId,
        next_decision: nextDecision,
        queue_priority: 5,
        reason: `${event.change_type}:${event.flight_id}`,
      });
    }
  }

  return affected;
}
