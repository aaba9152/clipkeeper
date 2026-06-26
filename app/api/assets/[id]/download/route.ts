import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAssetDownloadForUser } from "@/lib/app-service";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  const { id } = await context.params;
  const result = await getAssetDownloadForUser(user, id);

  if (!result) {
    return NextResponse.json({ error: "资源不存在" }, { status: 404 });
  }

  if (!result.signedUrl) {
    return NextResponse.json(
      { error: "当前环境未配置对象存储下载地址" },
      { status: 409 },
    );
  }

  return NextResponse.json(result);
}
