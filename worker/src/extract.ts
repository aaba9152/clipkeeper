import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

import { detectPlatform, extractSourceUrl } from "@/lib/platforms";
import "@/worker/src/load-env";
import { extractVideoToLocal } from "@/worker/src/extract-video";

type CliArgs = {
  sourceUrl: string;
  outputDir: string;
};

function printUsage() {
  console.error("Usage: npm run extract -- <video-url> [--output-dir <directory>]");
}

function parseCliArgs(argv: string[]): CliArgs {
  const args = [...argv];
  const sourceUrl = args.shift();

  if (!sourceUrl) {
    throw new Error("A video URL is required.");
  }

  let outputDir = resolve(process.cwd(), "tmp", "extract-output");

  while (args.length > 0) {
    const flag = args.shift();
    if (flag === "--output-dir") {
      const value = args.shift();
      if (!value) {
        throw new Error("--output-dir requires a directory path.");
      }
      outputDir = resolve(process.cwd(), value);
      continue;
    }

    throw new Error(`Unknown argument: ${flag}`);
  }

  return {
    sourceUrl,
    outputDir,
  };
}

async function main() {
  try {
    const cliArgs = parseCliArgs(process.argv.slice(2));
    const sourceUrl = extractSourceUrl(cliArgs.sourceUrl);
    const detection = detectPlatform(sourceUrl);

    if (detection.platform === "unsupported") {
      throw new Error("This URL host is not in the supported extractor list.");
    }

    await mkdir(cliArgs.outputDir, { recursive: true });

    const extraction = await extractVideoToLocal({
      platform: detection.platform,
      sourceUrl,
      outputDir: cliArgs.outputDir,
    });

    console.log(
      JSON.stringify(
        {
          platform: detection.platform,
          normalizedUrl: detection.normalizedUrl,
          outputDir: cliArgs.outputDir,
          filePath: extraction.filePath,
          fileSizeBytes: extraction.fileSizeBytes,
          title: extraction.title,
          planKind: extraction.plan.kind,
        },
        null,
        2,
      ),
    );
  } catch (error) {
    printUsage();
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

main();
