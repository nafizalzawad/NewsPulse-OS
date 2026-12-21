import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { validateAndSanitizeSvg } from "@/lib/ad-ops/svg-validator";
import { getActiveOrgContext } from "@/lib/auth/org-context";

const SvgValidateBodySchema = z
  .object({
    svgContent: z.string().min(10).max(500_000),
    lockupOnDarkHex: z.string().optional(),
    lockupOnLightHex: z.string().optional(),
  })
  .strict();

export async function POST(request: NextRequest) {
  let ctx;
  try {
    ctx = await getActiveOrgContext();
  } catch {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  if (!["OWNER", "ADMIN", "AD_OPS"].includes(ctx.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  let body;
  try {
    body = SvgValidateBodySchema.parse(await request.json());
  } catch (err) {
    return NextResponse.json(
      { error: "INVALID_REQUEST", message: err instanceof Error ? err.message : "Bad input" },
      { status: 400 },
    );
  }

  const result = validateAndSanitizeSvg({
    svgContent: body.svgContent,
    ...(body.lockupOnDarkHex ? { lockupOnDarkHex: body.lockupOnDarkHex } : {}),
    ...(body.lockupOnLightHex ? { lockupOnLightHex: body.lockupOnLightHex } : {}),
  });

  if (result.rejectedSecurity) {
    return NextResponse.json(result, { status: 422 });
  }

  return NextResponse.json(result, { status: result.ok ? 200 : 422 });
}
