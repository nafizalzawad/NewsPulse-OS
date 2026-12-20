import { NewsroomWorkspace } from "@/components/newsroom/newsroom-workspace";
import { getActiveOrgContext } from "@/lib/auth/org-context";
import { fetchNewsroomPosts } from "@/lib/newsroom/queries";

export const dynamic = "force-dynamic";

export default async function NewsroomHubPage() {
  const ctx = await getActiveOrgContext();
  const initialPosts = await fetchNewsroomPosts(ctx.orgId, ctx.activeBrandId);

  return <NewsroomWorkspace orgId={ctx.orgId} initialPosts={initialPosts} />;
}
