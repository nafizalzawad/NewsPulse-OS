/**
 * Pure deterministic 6-step PR AdOps decision engine for @newspulse/ad-decision-engine.
 */
export * from "./types.js";
export * from "./tragedy-gate.js";
export * from "./eligibility-filter.js";
export * from "./competitor-firewall.js";
export * from "./sov-rotator.js";
export * from "./db-ad-resolver.js";
export * from "./ad-payload-builder.js";
export * from "./hot-rerender-planner.js";

import { resolveAdForTarget } from "./ad-payload-builder.js";
import type { AdDecisionEngineInput, AdEngineDecision } from "./types.js";

/**
 * Evaluate the full 6-step deterministic PR AdOps pipeline and return the decision union.
 */
export function evaluateAdDecision(input: AdDecisionEngineInput): AdEngineDecision {
  return resolveAdForTarget(input).decision;
}
