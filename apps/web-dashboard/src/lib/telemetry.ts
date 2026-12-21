import { captureErrorEvent, type TelemetrySeverity } from "@newspulse/shared-contracts";

export async function captureDashboardError(params: {
  error: unknown;
  severity?: TelemetrySeverity;
  orgId?: string;
  clusterId?: string;
  tags?: Record<string, string | number | boolean>;
}): Promise<void> {
  await captureErrorEvent({
    service: "@newspulse/web-dashboard",
    error: params.error,
    ...(params.severity !== undefined ? { severity: params.severity } : {}),
    ...(params.orgId !== undefined ? { orgId: params.orgId } : {}),
    ...(params.clusterId !== undefined ? { clusterId: params.clusterId } : {}),
    ...(params.tags !== undefined ? { tags: params.tags } : {}),
  });
}
