import { randomUUID } from "node:crypto";
import { basename, join, relative, resolve, sep } from "node:path";

import { detectPlatform, extractSourceUrl } from "@/lib/platforms";
import { transcribeVideoToText } from "@/lib/transcription";
import type { CreateJobInput } from "@/lib/types";
import { extractVideoToLocal } from "@/worker/src/extract-video";

const DEFAULT_DEMO_OUTPUT_DIR = resolve(process.cwd(), "tmp", "demo-extracts");

type DemoExtractDependencies = {
  makeId: () => string;
  baseOutputDir: string;
  extractVideo: typeof extractVideoToLocal;
  transcribeVideo: typeof transcribeVideoToText;
};

export type DemoExtractionResponse = {
  extraction: {
    platform: string;
    normalizedUrl: string;
    title: string;
    fileSizeBytes: number;
    fileName: string;
    relativePath: string;
    downloadUrl: string;
    transcript: {
      status: "completed" | "skipped" | "failed";
      text: string;
      reason?: string;
    };
  };
};

const defaultDependencies: DemoExtractDependencies = {
  makeId: randomUUID,
  baseOutputDir: DEFAULT_DEMO_OUTPUT_DIR,
  extractVideo: extractVideoToLocal,
  transcribeVideo: transcribeVideoToText,
};

function normalizeRelativePath(filePath: string) {
  return filePath.split(sep).join("/");
}

export function resolveDemoExtractionFilePath(
  requestedPath: string,
  baseOutputDir = DEFAULT_DEMO_OUTPUT_DIR,
) {
  const resolvedBaseDir = resolve(baseOutputDir);
  const resolvedPath = resolve(resolvedBaseDir, requestedPath);
  const baseWithSeparator = `${resolvedBaseDir}${sep}`;

  if (resolvedPath !== resolvedBaseDir && !resolvedPath.startsWith(baseWithSeparator)) {
    throw new Error("Invalid demo extraction path.");
  }

  return resolvedPath;
}

export async function createDemoExtractionForUser(
  input: CreateJobInput,
  deps: DemoExtractDependencies = defaultDependencies,
): Promise<DemoExtractionResponse> {
  if (!input.consentConfirmed) {
    throw new Error("必须确认你拥有合法下载或保存权限");
  }

  const sourceUrl = extractSourceUrl(input.sourceUrl);
  const detection = detectPlatform(sourceUrl);
  if (detection.platform === "unsupported") {
    throw new Error("当前链接平台暂不支持。");
  }

  const outputDir = join(deps.baseOutputDir, deps.makeId());
  const extraction = await deps.extractVideo({
    platform: detection.platform,
    sourceUrl,
    outputDir,
  });
  const transcript = await deps.transcribeVideo({
    videoPath: extraction.filePath,
    outputDir,
  });
  const relativePath = normalizeRelativePath(relative(deps.baseOutputDir, extraction.filePath));

  return {
    extraction: {
      platform: detection.platform,
      normalizedUrl: detection.normalizedUrl,
      title: extraction.title,
      fileSizeBytes: extraction.fileSizeBytes,
      fileName: basename(extraction.filePath),
      relativePath,
      downloadUrl: `/api/demo-download?path=${encodeURIComponent(relativePath)}`,
      transcript: {
        status: transcript.status,
        text: transcript.text,
        ...("reason" in transcript && transcript.reason
          ? { reason: transcript.reason }
          : {}),
      },
    },
  };
}
