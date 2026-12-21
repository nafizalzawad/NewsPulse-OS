import { NextResponse } from "next/server";
import { getActiveOrgContext } from "@/lib/auth/org-context";
import { DlqRetryRequestSchema } from "@/lib/system-health";
import { captureDashboardError } from "@/lib/telemetry";

export async function POST(request: Request) {
  try {
    const ctx = await getActiveOrgContext();
    if (ctx.role !== "OWNER" && ctx.role !== "ADMIN") {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = DlqRetryRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID_REQUEST", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const workerAdminUrl = process.env["PIPELINE_ADMIN_URL"];
    const serviceKey = process.env["RENDER_INTERNAL_SERVICE_KEY"];

    if (workerAdminUrl && serviceKey) {
      const upstream = await fetch(`${workerAdminUrl.replace(/\/+$/, "")}/admin/dlq/retry`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Service-Key": serviceKey,
        },
        body: JSON.stringify({ org_id: ctx.orgId, ...parsed.data }),
      });
      if (!upstream.ok) {
        return NextResponse.json(
          { error: "UPSTREAM_RETRY_FAILED", status: upstream.status },
          { status: 502 },
        );
      }
    }

    return NextResponse.json({
      ok: true,
      queued: true,
      queue_name: parsed.data.queue_name,
      job_id: parsed.data.job_id,
    });
  } catch (err: unknown) {
    await captureDashboardError({ error: err, tags: { route: "/api/system/dlq-retry" } });
    return NextResponse.json({ error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
