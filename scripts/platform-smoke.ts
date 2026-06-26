import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import "@/worker/src/load-env";
import type { Platform } from "@/lib/types";
import { classifyProbeFailure, classifyWorkerFailure } from "@/worker/src/classify";
import { extractVideoToLocal, type ExtractVideoError } from "@/worker/src/extract-video";
import { getPlatformStrategy } from "@/worker/src/platforms";

type SmokeSample = {
  platform: Platform;
  label: string;
  sourceUrl: string;
  expectation: "success" | "classified_failure";
};

type SmokeResult =
  | {
      platform: Platform;
      label: string;
      outcome: "success";
      filePath: string;
      fileSizeBytes: number;
      title: string;
    }
  | {
      platform: Platform;
      label: string;
      outcome: "classified_failure";
      status: string;
      reasonCode: string;
      message: string;
    };

const smokeSamples: SmokeSample[] = [
  {
    platform: "youtube",
    label: "youtube-public",
    sourceUrl: "https://youtube.com/shorts/uP2FqTUuGGk?si=92kG2w8MAPasYeun",
    expectation: "success",
  },
  {
    platform: "reddit",
    label: "reddit-public",
    sourceUrl: "https://www.reddit.com/video/0le0v2hadi391",
    expectation: "success",
  },
  {
    platform: "douyin",
    label: "douyin-public",
    sourceUrl: "https://v.douyin.com/iF1VU1Cu/",
    expectation: "classified_failure",
  },
  {
    platform: "kuaishou",
    label: "kuaishou-short-share",
    sourceUrl: "https://v.kuaishou.com/aWTsuA",
    expectation: "classified_failure",
  },
  {
    platform: "xiaohongshu",
    label: "xiaohongshu-share",
    sourceUrl: "http://xhslink.com/a/7N4GytOVgen5",
    expectation: "classified_failure",
  },
];

function classifyExtractionFailure(platform: Platform, error: unknown) {
  const strategy = getPlatformStrategy(platform);
  const extractionError = error as ExtractVideoError;
  const stage = extractionError?.stage === "probe" ? "probe" : "worker";
  const stderr =
    typeof extractionError?.stderr === "string"
      ? extractionError.stderr
      : error instanceof Error
        ? error.message
        : "unknown worker failure";
  const stdout = typeof extractionError?.stdout === "string" ? extractionError.stdout : "";

  if (strategy) {
    return strategy.classifyFailure({
      stage,
      stderr,
      stdout,
    });
  }

  return stage === "probe"
    ? classifyProbeFailure({
        platform,
        stderr,
        stdout,
      })
    : classifyWorkerFailure({
        platform,
        stderr,
        stdout,
      });
}

async function runSample(sample: SmokeSample): Promise<SmokeResult> {
  const outputDir = join(process.cwd(), "tmp", "platform-smoke", sample.label);
  await mkdir(outputDir, { recursive: true });

  try {
    const extraction = await extractVideoToLocal({
      platform: sample.platform,
      sourceUrl: sample.sourceUrl,
      outputDir,
    });

    return {
      platform: sample.platform,
      label: sample.label,
      outcome: "success",
      filePath: extraction.filePath,
      fileSizeBytes: extraction.fileSizeBytes,
      title: extraction.title,
    };
  } catch (error) {
    const failure = classifyExtractionFailure(sample.platform, error);
    return {
      platform: sample.platform,
      label: sample.label,
      outcome: "classified_failure",
      status: failure.status,
      reasonCode: failure.reasonCode,
      message: failure.message,
    };
  }
}

async function main() {
  const results: SmokeResult[] = [];

  for (const sample of smokeSamples) {
    results.push(await runSample(sample));
  }

  const summary = results.map((result) => {
    if (result.outcome === "success") {
      return {
        platform: result.platform,
        label: result.label,
        outcome: result.outcome,
        fileSizeBytes: result.fileSizeBytes,
        title: result.title,
        filePath: result.filePath,
      };
    }

    return {
      platform: result.platform,
      label: result.label,
      outcome: result.outcome,
      status: result.status,
      reasonCode: result.reasonCode,
      message: result.message,
    };
  });

  console.log(JSON.stringify(summary, null, 2));

  const failures = results.filter((result, index) => {
    const expectation = smokeSamples[index]?.expectation;
    if (!expectation) {
      return true;
    }

    if (expectation === "success") {
      return result.outcome !== "success";
    }

    return result.outcome !== "classified_failure";
  });

  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
