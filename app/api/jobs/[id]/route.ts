import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getJobDetailForUser } from "@/lib/app-service";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  const { id } = await context.params;
  const detail = await getJobDetailForUser(user, id);

  if (!detail) {
    return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  }

  return NextResponse.json(detail);
}
