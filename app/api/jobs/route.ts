import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createJobForUser } from "@/lib/app-service";
import { createDemoExtractionForUser } from "@/lib/demo-extract";
import { env } from "@/lib/env";
import { getHostedSetupErrorMessage, resolveAppMode } from "@/lib/runtime-mode";

export const runtime = "nodejs";

const createJobSchema = z.object({
  sourceUrl: z.string().min(1),
  consentConfirmed: z.boolean(),
  credentialProfileId: z.string().uuid().nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未登录" }, { status: 401 });
    }
    const body = createJobSchema.parse(await request.json());
    const mode = resolveAppMode({
      isDatabaseConfigured: env.isDatabaseConfigured,
      isObjectStorageConfigured: env.isObjectStorageConfigured,
    });

    if (mode === "setup") {
      return NextResponse.json(
        { error: getHostedSetupErrorMessage() },
        { status: 503 },
      );
    }

    const result =
      mode === "production"
        ? await createJobForUser(user, body)
        : await createDemoExtractionForUser(body);

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "任务创建失败" },
      { status: 400 },
    );
  }
}
