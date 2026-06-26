import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { basename } from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { resolveDemoExtractionFilePath } from "@/lib/demo-extract";
import { resolveAppMode } from "@/lib/runtime-mode";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const mode = resolveAppMode({
      isDatabaseConfigured: env.isDatabaseConfigured,
      isObjectStorageConfigured: env.isObjectStorageConfigured,
    });

    if (mode !== "demo") {
      return NextResponse.json({ error: "Demo download is disabled." }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const requestedPath = searchParams.get("path");
    if (!requestedPath) {
      return NextResponse.json({ error: "Missing demo extraction path." }, { status: 400 });
    }

    const filePath = resolveDemoExtractionFilePath(requestedPath);
    const fileInfo = await stat(filePath);
    const fileName = basename(filePath);

    return new Response(
      Readable.toWeb(createReadStream(filePath)) as BodyInit,
      {
        headers: {
          "content-type": "video/mp4",
          "content-length": String(fileInfo.size),
          "content-disposition": `attachment; filename="${encodeURIComponent(fileName)}"`,
          "cache-control": "no-store",
        },
      },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Demo download failed." },
      { status: 404 },
    );
  }
}
