"use server";

import { revalidatePath } from "next/cache";
import { getActiveOrgContext } from "@/lib/auth/org-context";
import type { ApprovalStatus } from "@/lib/newsroom/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const EDITORIAL_ROLES = new Set(["OWNER", "ADMIN", "EDITOR"]);

function assertCanEdit(role: string): void {
  if (!EDITORIAL_ROLES.has(role)) {
    throw new Error("Forbidden: role cannot approve, reject, or modify newsroom posts.");
  }
}

export async function approvePostAction(postId: string): Promise<{
  ok: true;
  previousStatus: ApprovalStatus;
}> {
  const ctx = await getActiveOrgContext();
  assertCanEdit(ctx.role);
  const supabase = await createSupabaseServerClient();

  const { data: existing, error: fetchErr } = await supabase
    .from("generated_posts")
    .select("id, approval_status, brand_id")
    .eq("id", postId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchErr || !existing) {
    throw new Error("Post not found in active organization.");
  }

  const { error: updateErr } = await supabase
    .from("generated_posts")
    .update({
      approval_status: "APPROVED",
      approved_by: ctx.userId,
      approved_at: new Date().toISOString(),
    })
    .eq("id", postId)
    .eq("org_id", ctx.orgId);

  if (updateErr) {
    throw new Error(`Failed to approve post: ${updateErr.message}`);
  }

  // Enqueue idempotent publish job marker row (BullMQ worker picks up APPROVED jobs).
  const idempotencyKey = `approve-${ctx.orgId}-${postId}-${existing.brand_id}`;
  await supabase.from("publish_jobs").upsert(
    {
      org_id: ctx.orgId,
      generated_post_id: postId,
      brand_id: existing.brand_id,
      platform: "ig_magazine_4_5_v2",
      idempotency_key: idempotencyKey,
      scheduled_for_bst: new Date().toISOString(),
      status: "QUEUED",
    },
    { onConflict: "idempotency_key", ignoreDuplicates: true },
  );

  revalidatePath("/app", "layout");
  return { ok: true, previousStatus: existing.approval_status as ApprovalStatus };
}

export async function undoApprovePostAction(
  postId: string,
  previousStatus: ApprovalStatus = "PENDING",
): Promise<{ ok: true }> {
  const ctx = await getActiveOrgContext();
  assertCanEdit(ctx.role);
  const supabase = await createSupabaseServerClient();

  const { error } = await supabase
    .from("generated_posts")
    .update({
      approval_status: previousStatus,
      approved_by: null,
      approved_at: null,
    })
    .eq("id", postId)
    .eq("org_id", ctx.orgId);

  if (error) {
    throw new Error(`Failed to undo approval: ${error.message}`);
  }

  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function rejectPostAction(postId: string, reason: string): Promise<{ ok: true }> {
  const ctx = await getActiveOrgContext();
  assertCanEdit(ctx.role);
  const cleanReason = reason.trim().slice(0, 500);
  if (!cleanReason) {
    throw new Error("Rejection reason is required.");
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: fetchErr } = await supabase
    .from("generated_posts")
    .select("fact_audit_jsonb")
    .eq("id", postId)
    .eq("org_id", ctx.orgId)
    .single();

  if (fetchErr || !existing) {
    throw new Error("Post not found in active organization.");
  }

  const mergedAudit = {
    ...((existing.fact_audit_jsonb as Record<string, unknown> | null) ?? {}),
    rejection_reason: cleanReason,
    rejected_by: ctx.userId,
    rejected_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from("generated_posts")
    .update({
      approval_status: "REJECTED",
      fact_audit_jsonb: mergedAudit,
    })
    .eq("id", postId)
    .eq("org_id", ctx.orgId);

  if (error) {
    throw new Error(`Failed to reject post: ${error.message}`);
  }

  revalidatePath("/app", "layout");
  return { ok: true };
}
