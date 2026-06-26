import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createCredentialProfileForUser } from "@/lib/app-service";

export const runtime = "nodejs";

const credentialSchema = z.object({
  label: z.string().min(1),
  platform: z.enum([
    "youtube",
    "x",
    "douyin",
    "kuaishou",
    "reddit",
    "instagram",
    "xiaohongshu",
  ]),
  secret: z.string().min(8),
  expiresAt: z.string().datetime().nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未登录" }, { status: 401 });
    }
    const body = credentialSchema.parse(await request.json());
    const profile = await createCredentialProfileForUser(user, {
      label: body.label,
      platform: body.platform,
      secret: body.secret,
      expiresAt: body.expiresAt ?? null,
    });

    return NextResponse.json({ profile });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "凭据保存失败" },
      { status: 400 },
    );
  }
}
