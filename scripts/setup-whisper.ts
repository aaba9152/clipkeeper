import { spawn } from "node:child_process";
import { access, mkdir, mkdtemp, rm } from "node:fs/promises";
import { constants } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { tmpdir } from "node:os";

const preferredExecutableDirectories = [
  join(process.cwd(), ".local", "whisper-venv", "bin"),
  "/opt/homebrew/bin",
  "/opt/homebrew/sbin",
  "/usr/local/bin",
];

const localWhisperDir = resolve(process.cwd(), ".local", "whisper-venv");
const localPython = join(localWhisperDir, "bin", "python");
const localWhisper = join(localWhisperDir, "bin", "whisper");

function run(command: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      env: {
        ...process.env,
        PATH: [
          ...new Set([
            ...preferredExecutableDirectories,
            ...(process.env.PATH ?? "").split(delimiter).filter(Boolean),
          ]),
        ].join(delimiter),
      },
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${command} ${args.join(" ")} failed with exit code ${code}`));
    });
  });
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
  for (const entry of [
    ...new Set([
      ...preferredExecutableDirectories,
      ...(process.env.PATH ?? "").split(delimiter).filter(Boolean),
    ]),
  ]) {
    const candidate = join(entry, command);
    if (await isExecutable(candidate)) {
      return candidate;
    }
  }

  return null;
}

async function runPython(args: string[]) {
  await run(localPython, args);
}

async function ensureFfmpeg() {
  if (await findCommand("ffmpeg")) {
    return;
  }

  const brew = await findCommand("brew");
  if (!brew) {
    throw new Error("未找到 ffmpeg。请先安装 ffmpeg 后重试。macOS 可用：brew install ffmpeg");
  }

  console.log("正在安装 ffmpeg...");
  await run(brew, ["install", "ffmpeg"]);
}

async function ensureLocalPythonEnv() {
  if (await isExecutable(localPython)) {
    return;
  }

  const python = await findCommand("python3");
  if (!python) {
    throw new Error("未找到 python3。请先安装 Python 3 后重试。");
  }

  console.log("正在创建本地 Python 环境...");
  await mkdir(join(process.cwd(), ".local"), { recursive: true });
  await run(python, ["-m", "venv", localWhisperDir]);
  await runPython(["-m", "pip", "install", "--upgrade", "pip"]);
}

async function ensureWhisper() {
  if (await isExecutable(localWhisper)) {
    console.log("Whisper 已安装，跳过安装。");
    return;
  }

  console.log("正在安装 Whisper 依赖...");
  await runPython(["-m", "pip", "install", "--upgrade", "openai-whisper"]);
}

async function createSilentAudioFile() {
  const workDir = await mkdtemp(join(tmpdir(), "clipkeeper-whisper-"));
  const audioPath = join(workDir, "silence.wav");
  await run("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=16000:cl=mono",
    "-t",
    "1",
    audioPath,
  ]);
  return { workDir, audioPath };
}

async function main() {
  if (process.platform !== "darwin") {
    throw new Error("当前自动安装脚本只支持 macOS。其他系统请按 README 手动安装 Whisper。");
  }

  await ensureFfmpeg();
  await ensureLocalPythonEnv();
  await ensureWhisper();

  const model = process.env.WHISPER_MODEL || "base";
  const { workDir, audioPath } = await createSilentAudioFile();
  try {
    console.log(`正在预下载 Whisper ${model} 模型...`);
    await run(localWhisper, [
      audioPath,
      "--model",
      model,
      "--output_format",
      "txt",
      "--output_dir",
      workDir,
    ]);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }

  console.log(`Whisper 已就绪：${localWhisper}`);
  console.log("现在运行 npm run local 后，提取视频会同时生成文稿。");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
