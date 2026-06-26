import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createInviteForUser } from "@/lib/app-service";

export const runtime = "nodejs";

const inviteSchema = z.object({
  email: z.string().email().nullable().optional(),
  maxUses: z.number().int().min(1).max(100),
  expiresAt: z.string().datetime().nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const admin = await getCurrentUser();
    if (!admin) {
      return NextResponse.json({ error: "未登录" }, { status: 401 });
    }
    if (admin.role !== "admin") {
      return NextResponse.json({ error: "没有权限" }, { status: 403 });
    }
    const body = inviteSchema.parse(await request.json());
    const invite = await createInviteForUser(admin, {
      email: body.email ?? null,
      maxUses: body.maxUses,
      expiresAt: body.expiresAt ?? null,
    });

    return NextResponse.json({ invite });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "邀请码创建失败" },
      { status: 400 },
    );
  }
}
