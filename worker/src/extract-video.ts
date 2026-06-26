import { createWriteStream } from "node:fs";
import { constants } from "node:fs";
import { access, mkdir, readdir, stat } from "node:fs/promises";
import { basename, delimiter, isAbsolute, join } from "node:path";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import type { Platform } from "@/lib/types";
import { extractDouyinMediaWithBrowser } from "@/worker/src/douyin-browser";
import { buildDownloadPlan, type DownloadPlan } from "@/worker/src/download-plan";
import type {
  PlatformFailureStage,
  PlatformStrategy,
} from "@/worker/src/platforms/base";

type ExtractVideoInput = {
  platform: Platform;
  sourceUrl: string;
  outputDir: string;
  credentialFilePath?: string | null;
};

type FileStat = {
  size: number;
};

type ExtractVideoDependencies = {
  buildPlan: (
    job: Pick<ExtractVideoInput, "platform" | "sourceUrl" | "credentialFilePath">,
    strategy?: PlatformStrategy,
  ) => Promise<DownloadPlan>;
  downloadWithPlan: (
    sourceUrl: string,
    outputDir: string,
    plan: DownloadPlan,
    platform: string,
    strategy?: PlatformStrategy,
    credentialFilePath?: string | null,
  ) => Promise<string>;
  statFile: (filePath: string) => Promise<FileStat>;
};

export type ExtractVideoResult = {
  filePath: string;
  fileSizeBytes: number;
  title: string;
  plan: DownloadPlan;
};

export type ExtractVideoError = Error & {
  stage?: PlatformFailureStage;
  stderr?: string;
  stdout?: string;
  cause?: unknown;
};

type YtDlpCommand = {
  command: string;
  argsPrefix: string[];
};

type ResolveYtDlpDependencies = {
  env?: NodeJS.ProcessEnv;
  which?: (command: string) => Promise<string | null>;
};

type ResolveCookiesFromBrowserDependencies = {
  env?: NodeJS.ProcessEnv;
  hasExecutable?: (path: string) => Promise<boolean>;
};

type BuildYtDlpExtraArgsDependencies = {
  resolveCookiesFromBrowser?: (
    deps?: ResolveCookiesFromBrowserDependencies,
  ) => Promise<string | null>;
};

const DOUYIN_DIRECT_PLACEHOLDER_MAX_BYTES = 256 * 1024;
const MAX_DOUYIN_DIRECT_DOWNLOAD_ATTEMPTS = 3;
const PREFERRED_EXECUTABLE_DIRECTORIES = ["/opt/homebrew/bin", "/opt/homebrew/sbin", "/usr/local/bin"];
const DIRECT_DOWNLOAD_TIMEOUT_MS = 60_000;

const BROWSER_COOKIE_CANDIDATES = [
  {
    browser: "chrome",
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  },
  {
    browser: "arc",
    executablePath: "/Applications/Arc.app/Contents/MacOS/Arc",
  },
  {
    browser: "brave",
    executablePath: "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  },
  {
    browser: "edge",
    executablePath: "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  },
] as const;

const HIGH_QUALITY_YT_DLP_ARGS = [
  "-f",
  "bestvideo*+bestaudio/best",
  "-S",
  "res,tbr,filesize,fps",
  "--format-sort-force",
  "--merge-output-format",
  "mp4",
  "--remux-video",
  "mp4",
] as const;

const BROWSER_COOKIE_PLATFORMS = new Set([
  "youtube",
  "douyin",
  "instagram",
  "xiaohongshu",
]);

function lastMeaningfulOutputLine(output: string | undefined) {
  if (!output) {
    return null;
  }

  const ignoredPrefixes = [
    "Deprecated Feature:",
  ];

  const line = output
    .split("\n")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .filter((entry) => !ignoredPrefixes.some((prefix) => entry.startsWith(prefix)))
    .pop();

  return line ?? null;
}

export function formatCommandFailure(error: unknown) {
  if (!(error instanceof Error)) {
    return "命令执行失败。";
  }

  const commandError = error as Error & {
    stderr?: unknown;
    stdout?: unknown;
  };
  const stderr = typeof commandError.stderr === "string" ? commandError.stderr : "";
  const stdout = typeof commandError.stdout === "string" ? commandError.stdout : "";
  const combinedOutput = `${stderr}\n${stdout}`;

  if (
    combinedOutput.includes("[youtube]") &&
    (combinedOutput.includes("nodename nor servname provided") ||
      combinedOutput.includes("Temporary failure in name resolution") ||
      combinedOutput.includes("Name or service not known") ||
      combinedOutput.includes("Unable to download API page"))
  ) {
    return "当前环境无法连接 YouTube，通常是网络、DNS 或代理问题。";
  }

  if (
    combinedOutput.includes("[youtube]") &&
    combinedOutput.includes("Sign in to confirm you’re not a bot")
  ) {
    return "YouTube 需要浏览器登录态。请先在本机浏览器登录 YouTube 后重试。";
  }

  if (
    combinedOutput.includes("[Douyin]") &&
    combinedOutput.toLowerCase().includes("fresh cookies")
  ) {
    return "抖音需要新鲜浏览器 cookie。请先用本机 Chrome 打开一次这条抖音链接，再回到这里重试。";
  }

  if (
    combinedOutput.includes("Unsupported URL: https://www.douyin.com/") ||
    combinedOutput.includes("Unsupported URL: http://www.douyin.com/")
  ) {
    return "抖音短链没有解析到具体视频，可能链接已失效。请在浏览器里打开原视频，重新复制分享链接后再试。";
  }

  if (
    combinedOutput.includes("unable to download video data: HTTP Error 403: Forbidden") ||
    combinedOutput.includes("The downloaded file is empty")
  ) {
    return "YouTube 已通过浏览器 cookies 完成验证，但当前下载流仍被 403 拒绝。";
  }

  const finalLine = lastMeaningfulOutputLine(stderr) ?? lastMeaningfulOutputLine(stdout);
  if (finalLine) {
    return finalLine.replace(/^ERROR:\s*/i, "");
  }

  return error.message;
}

async function isExecutable(filePath: string) {
  try {
    await access(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function resolveCookiesFromBrowser(
  deps: ResolveCookiesFromBrowserDependencies = {},
): Promise<string | null> {
  const env = deps.env ?? process.env;
  const configuredBrowser = env.YT_DLP_COOKIES_FROM_BROWSER;

  if (configuredBrowser) {
    return configuredBrowser;
  }

  const hasExecutable = deps.hasExecutable ?? isExecutable;
  for (const candidate of BROWSER_COOKIE_CANDIDATES) {
    if (await hasExecutable(candidate.executablePath)) {
      return candidate.browser;
    }
  }

  return null;
}

export async function buildYtDlpExtraArgs(
  platform: string,
  deps: BuildYtDlpExtraArgsDependencies = {},
  credentialFilePath?: string | null,
) {
  const extraArgs: string[] = [];

  if (credentialFilePath) {
    extraArgs.push("--cookies", credentialFilePath);
  } else if (BROWSER_COOKIE_PLATFORMS.has(platform)) {
    const resolveBrowser =
      deps.resolveCookiesFromBrowser ?? resolveCookiesFromBrowser;
    const cookiesFromBrowser = await resolveBrowser();

    if (cookiesFromBrowser) {
      extraArgs.push("--cookies-from-browser", cookiesFromBrowser);
    }
  }

  extraArgs.push(...HIGH_QUALITY_YT_DLP_ARGS);
  return extraArgs;
}

async function findExecutableInPath(
  command: string,
  env = process.env,
): Promise<string | null> {
  if (command.includes("/") || (process.platform === "win32" && command.includes("\\"))) {
    return (await isExecutable(command)) ? command : null;
  }

  const entries = [
    ...new Set([
      ...PREFERRED_EXECUTABLE_DIRECTORIES,
      ...(env.PATH ?? "").split(delimiter).filter(Boolean),
    ]),
  ];
  const extensions =
    process.platform === "win32"
      ? (env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM")
          .split(";")
          .filter(Boolean)
      : [""];

  for (const entry of entries) {
    for (const extension of extensions) {
      const candidate = join(entry, `${command}${extension}`);
      if (await isExecutable(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

export async function resolveYtDlpCommand(
  deps: ResolveYtDlpDependencies = {},
): Promise<YtDlpCommand> {
  const env = deps.env ?? process.env;
  const which = deps.which ?? ((command: string) => findExecutableInPath(command, env));
  const configuredPath = env.YT_DLP_PATH;

  if (configuredPath) {
    if (isAbsolute(configuredPath) || configuredPath.includes("/")) {
      if (!(await isExecutable(configuredPath))) {
        throw new Error(`YT_DLP_PATH 不可执行: ${configuredPath}`);
      }
      return {
        command: configuredPath,
        argsPrefix: [],
      };
    }

    const resolvedConfiguredPath = await which(configuredPath);
    if (resolvedConfiguredPath) {
      return {
        command: resolvedConfiguredPath,
        argsPrefix: [],
      };
    }

    throw new Error(`YT_DLP_PATH 未找到: ${configuredPath}`);
  }

  const ytDlpBinary = await which("yt-dlp");
  if (ytDlpBinary) {
    return {
      command: ytDlpBinary,
      argsPrefix: [],
    };
  }

  const pythonBinary = await which("python3");
  if (pythonBinary) {
    return {
      command: pythonBinary,
      argsPrefix: ["-m", "yt_dlp"],
    };
  }

  throw new Error("未找到 yt-dlp。请安装 yt-dlp，或在 .env.local 里设置 YT_DLP_PATH。");
}

async function getYtDlpCommand() {
  return resolveYtDlpCommand();
}

function shouldRetryDouyinDirectDownload(
  input: ExtractVideoInput,
  plan: DownloadPlan,
  fileSizeBytes: number,
  attempt: number,
) {
  return (
    input.platform === "douyin" &&
    plan.kind === "direct" &&
    fileSizeBytes <= DOUYIN_DIRECT_PLACEHOLDER_MAX_BYTES &&
    attempt < MAX_DOUYIN_DIRECT_DOWNLOAD_ATTEMPTS
  );
}

function runCommand(command: string, args: string[]) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        PATH: [
          ...new Set([
            ...PREFERRED_EXECUTABLE_DIRECTORIES,
            ...(process.env.PATH ?? "").split(delimiter).filter(Boolean),
          ]),
        ].join(delimiter),
      },
    });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }

      const commandError = new Error(`Command failed with exit code ${code}`);
      Object.assign(commandError, { stdout, stderr });

      const surfacedError = new Error(formatCommandFailure(commandError));
      Object.assign(surfacedError, { stdout, stderr, cause: commandError });
      reject(surfacedError);
    });
  });
}

export async function probeWithYtDlp(
  platform: string,
  sourceUrl: string,
  credentialFilePath?: string | null,
) {
  const ytDlp = await getYtDlpCommand();
  const extraArgs = await buildYtDlpExtraArgs(
    platform,
    {},
    credentialFilePath,
  );
  const probe = await runCommand(ytDlp.command, [
    ...ytDlp.argsPrefix,
    ...extraArgs,
    "--dump-single-json",
    "--no-warnings",
    sourceUrl,
  ]);
  const probePayload = JSON.parse(probe.stdout) as {
    title?: string;
  };

  return {
    title: probePayload.title,
  };
}

function withStage(error: unknown, stage: PlatformFailureStage): ExtractVideoError {
  if (error instanceof Error) {
    const taggedError = error as ExtractVideoError;
    taggedError.stage ??= stage;
    return taggedError;
  }

  const taggedError = new Error(String(error)) as ExtractVideoError;
  taggedError.stage = stage;
  taggedError.cause = error;
  return taggedError;
}

async function createDownloadPlan(
  job: Pick<ExtractVideoInput, "platform" | "sourceUrl" | "credentialFilePath">,
  strategy?: PlatformStrategy,
) {
  const planDependencies = {
    probeWithYtDlp: (sourceUrl: string, credentialFilePath?: string | null) =>
      strategy?.probe({
        sourceUrl,
        credentialFilePath,
      }) ?? probeWithYtDlp(job.platform, sourceUrl, credentialFilePath),
    probeWithDouyinBrowser: extractDouyinMediaWithBrowser,
  };

  if (strategy?.buildDownloadPlan) {
    return strategy.buildDownloadPlan({
      job,
      ...planDependencies,
      buildDefaultPlan: (nextJob) => buildDownloadPlan(nextJob, planDependencies),
    });
  }

  return buildDownloadPlan(job, {
    ...planDependencies,
  });
}

async function downloadDirectSource(mediaUrl: string, outputPath: string, referer: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DIRECT_DOWNLOAD_TIMEOUT_MS);

  try {
    const response = await fetch(mediaUrl, {
      headers: {
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36",
        referer,
        origin: new URL(referer).origin,
      },
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      throw new Error(`Direct media download failed with status ${response.status}.`);
    }

    await pipeline(
      Readable.fromWeb(response.body as never),
      createWriteStream(outputPath),
    );
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Direct media download timed out.");
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function listDownloadCandidates(outputDir: string) {
  const fileNames = await readdir(outputDir);
  const candidates = await Promise.all(
    fileNames.map(async (fileName) => {
      const filePath = join(outputDir, fileName);
      const fileStats = await stat(filePath);
      if (!("isFile" in fileStats) || !fileStats.isFile() || fileName.endsWith(".part")) {
        return null;
      }

      return {
        filePath,
        mtimeMs: fileStats.mtimeMs,
      };
    }),
  );

  return candidates.filter((candidate): candidate is NonNullable<(typeof candidates)[number]> =>
    Boolean(candidate),
  );
}

export async function downloadWithPlan(
  sourceUrl: string,
  outputDir: string,
  plan: DownloadPlan,
  platform = "unknown",
  strategy?: PlatformStrategy,
  credentialFilePath?: string | null,
) {
  await mkdir(outputDir, { recursive: true });

  if (plan.kind === "direct") {
    const directOutputPath = join(outputDir, `browser-fallback.${plan.extension}`);
    await downloadDirectSource(plan.mediaUrl, directOutputPath, sourceUrl);
    return directOutputPath;
  }

  const ytDlp = await getYtDlpCommand();
  const extraArgs = strategy
    ? await strategy.getYtDlpExtraArgs(credentialFilePath)
    : await buildYtDlpExtraArgs(platform, {}, credentialFilePath);
  const existingFiles = new Set(
    (await listDownloadCandidates(outputDir)).map((candidate) => candidate.filePath),
  );
  await runCommand(ytDlp.command, [
    ...ytDlp.argsPrefix,
    ...extraArgs,
    "--no-warnings",
    "--restrict-filenames",
    "-o",
    `${outputDir}/%(id)s.%(ext)s`,
    sourceUrl,
  ]);
  const files = await listDownloadCandidates(outputDir);
  const newlyCreatedFiles = files.filter((candidate) => !existingFiles.has(candidate.filePath));
  const selectedFile = [...(newlyCreatedFiles.length > 0 ? newlyCreatedFiles : files)].sort(
    (left, right) => right.mtimeMs - left.mtimeMs,
  )[0];
  if (!selectedFile) {
    throw new Error("yt-dlp finished without producing a file.");
  }

  return selectedFile.filePath;
}

const defaultDependencies: ExtractVideoDependencies = {
  buildPlan: createDownloadPlan,
  downloadWithPlan,
  statFile: stat,
};

async function resolvePlatformStrategy(
  platform: Platform,
  strategy?: PlatformStrategy,
) {
  if (strategy) {
    return strategy;
  }

  const { getPlatformStrategy } = await import("@/worker/src/platforms");
  return getPlatformStrategy(platform) ?? undefined;
}

export async function extractVideoToLocal(
  input: ExtractVideoInput,
  deps: ExtractVideoDependencies = defaultDependencies,
  strategy?: PlatformStrategy,
): Promise<ExtractVideoResult> {
  const activeStrategy = await resolvePlatformStrategy(input.platform, strategy);
  const resolvedSourceUrl = await (async () => {
    try {
      return activeStrategy?.normalizeUrl
        ? await activeStrategy.normalizeUrl(input.sourceUrl)
        : input.sourceUrl;
    } catch (error) {
      throw withStage(error, "probe");
    }
  })();

  for (let attempt = 1; attempt <= MAX_DOUYIN_DIRECT_DOWNLOAD_ATTEMPTS; attempt += 1) {
    let plan: DownloadPlan;
    const planInput = {
      platform: input.platform,
      sourceUrl: resolvedSourceUrl,
      ...(input.credentialFilePath
        ? { credentialFilePath: input.credentialFilePath }
        : {}),
    };
    try {
      plan = activeStrategy
        ? await deps.buildPlan(planInput, activeStrategy)
        : await deps.buildPlan(planInput);
    } catch (error) {
      throw withStage(error, "probe");
    }

    let filePath: string;
    try {
      if (activeStrategy || input.credentialFilePath) {
        filePath = await deps.downloadWithPlan(
          resolvedSourceUrl,
          input.outputDir,
          plan,
          input.platform,
          activeStrategy,
          input.credentialFilePath,
        );
      } else {
        filePath = await deps.downloadWithPlan(
          resolvedSourceUrl,
          input.outputDir,
          plan,
          input.platform,
        );
      }
    } catch (error) {
      throw withStage(error, "worker");
    }

    let fileInfo: FileStat;
    try {
      fileInfo = await deps.statFile(filePath);
    } catch (error) {
      throw withStage(error, "worker");
    }

    if (shouldRetryDouyinDirectDownload(input, plan, fileInfo.size, attempt)) {
      continue;
    }

    return {
      filePath,
      fileSizeBytes: fileInfo.size,
      plan,
      title: plan.title ?? basename(filePath),
    };
  }

  throw new Error("Douyin direct download exhausted all retry attempts.");
}
