import { access, mkdir } from "node:fs/promises";
import { constants } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import { spawnSync } from "node:child_process";

type CheckResult = {
  name: string;
  ok: boolean;
  detail: string;
};

const preferredExecutableDirectories = [
  join(process.cwd(), ".local", "whisper-venv", "bin"),
  "/opt/homebrew/bin",
  "/opt/homebrew/sbin",
  "/usr/local/bin",
];
const localWhisperPath = join(process.cwd(), ".local", "whisper-venv", "bin", "whisper");

for (const filePath of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(filePath);
  } catch {
    // Local users do not need an env file unless they override binary paths.
  }
}

async function isExecutable(filePath: string) {
  try {
    await access(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function findCommand(command: string) {
  if (isAbsolute(command) || command.includes("/")) {
    return (await isExecutable(command)) ? command : null;
  }

  const entries = [
    ...new Set([
      ...preferredExecutableDirectories,
      ...(process.env.PATH ?? "").split(delimiter).filter(Boolean),
    ]),
  ];

  for (const entry of entries) {
    const candidate = join(entry, command);
    if (await isExecutable(candidate)) {
      return candidate;
    }
  }

  return null;
}

function getNodeMajorVersion() {
  const major = process.versions.node.split(".")[0];
  return Number.parseInt(major ?? "0", 10);
}

function canRunPythonYtDlp() {
  const result = spawnSync("python3", ["-m", "yt_dlp", "--version"], {
    encoding: "utf8",
  });
  return result.status === 0;
}

function canRunWhisper() {
  const localResult = spawnSync(localWhisperPath, ["--help"], {
    encoding: "utf8",
  });
  if (localResult.status === 0) {
    return true;
  }

  const result = spawnSync("whisper", ["--help"], {
    encoding: "utf8",
  });
  return result.status === 0;
}

async function main() {
  await mkdir("tmp/demo-extracts", { recursive: true });

  const checks: CheckResult[] = [];
  const nodeMajor = getNodeMajorVersion();
  checks.push({
    name: "Node.js",
    ok: nodeMajor >= 20,
    detail: `当前 ${process.versions.node}，建议 20 或更新版本。`,
  });

  const ytDlpPath = process.env.YT_DLP_PATH
    ? await findCommand(process.env.YT_DLP_PATH)
    : await findCommand("yt-dlp");
  const hasPythonYtDlp = ytDlpPath ? false : canRunPythonYtDlp();
  checks.push({
    name: "yt-dlp",
    ok: Boolean(ytDlpPath) || hasPythonYtDlp,
    detail: ytDlpPath
      ? `已找到 ${ytDlpPath}`
      : hasPythonYtDlp
        ? "已找到 python3 -m yt_dlp"
        : "未找到。macOS 可运行：brew install yt-dlp",
  });

  const ffmpegPath = await findCommand("ffmpeg");
  checks.push({
    name: "ffmpeg",
    ok: Boolean(ffmpegPath),
    detail: ffmpegPath ? `已找到 ${ffmpegPath}` : "未找到。macOS 可运行：brew install ffmpeg",
  });

  const browserCandidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Arc.app/Contents/MacOS/Arc",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ];
  const browserPath =
    process.env.HEADLESS_BROWSER_PATH ??
    (await asyncFind(browserCandidates, isExecutable));
  checks.push({
    name: "Chrome/Chromium",
    ok: Boolean(browserPath),
    detail: browserPath
      ? `已找到 ${browserPath}`
      : "未找到。抖音浏览器兜底需要 Chrome/Chromium。",
  });

  checks.push({
    name: "本地模式",
    ok: true,
    detail: process.env.DATABASE_URL
      ? "检测到 DATABASE_URL；npm run local 会强制使用本机直提模式。"
      : "未配置 DATABASE_URL，网页会直接在本机提取并下载。",
  });

  const whisperPath = process.env.WHISPER_PATH
    ? await findCommand(process.env.WHISPER_PATH)
    : (await findCommand(localWhisperPath)) ?? (await findCommand("whisper"));
  checks.push({
    name: "Whisper 字幕",
    ok: true,
    detail: whisperPath || canRunWhisper()
      ? "已找到，提取后会生成视频文稿。"
      : "未找到。视频可正常提取；如需文稿可运行：npm run setup:whisper",
  });

  console.log("\nClipKeeper 本地运行检查\n");
  for (const check of checks) {
    console.log(`${check.ok ? "OK" : "MISSING"} ${check.name}: ${check.detail}`);
  }

  const failed = checks.filter((check) => !check.ok);
  if (failed.length > 0) {
    console.log("\n请先补齐 MISSING 项，再运行 npm run local。");
    process.exitCode = 1;
    return;
  }

  console.log("\n检查通过。现在可以运行：npm run local");
}

async function asyncFind<T>(
  values: T[],
  predicate: (value: T) => Promise<boolean>,
) {
  for (const value of values) {
    if (await predicate(value)) {
      return value;
    }
  }

  return null;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
