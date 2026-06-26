import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listLibraryForUser } from "@/lib/app-service";

export const runtime = "nodejs";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  const assets = await listLibraryForUser(user);
  return NextResponse.json({ assets });
}
