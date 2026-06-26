import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, readFile } from "node:fs/promises";
import { basename, delimiter, extname, isAbsolute, join } from "node:path";

export type TranscriptResult =
  | {
      status: "completed";
      text: string;
      filePath: string;
    }
  | {
      status: "skipped";
      text: string;
      reason: string;
    }
  | {
      status: "failed";
      text: string;
      reason: string;
    };

const DEFAULT_TRANSCRIPT_TIMEOUT_MS = 10 * 60_000;
const DEFAULT_WHISPER_MODEL = "base";
const PREFERRED_EXECUTABLE_DIRECTORIES = [
  join(process.cwd(), ".local", "whisper-venv", "bin"),
  "/opt/homebrew/bin",
  "/opt/homebrew/sbin",
  "/usr/local/bin",
];
const LOCAL_WHISPER_PATH = join(process.cwd(), ".local", "whisper-venv", "bin", "whisper");

async function isExecutable(filePath: string) {
  try {
    await access(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function findExecutable(command: string) {
  if (isAbsolute(command) || command.includes("/")) {
    return (await isExecutable(command)) ? command : null;
  }

  const entries = [
    ...new Set([
      ...PREFERRED_EXECUTABLE_DIRECTORIES,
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

function runCommand(
  command: string,
  args: string[],
  timeoutMs = DEFAULT_TRANSCRIPT_TIMEOUT_MS,
) {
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
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("字幕转写超时。"));
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }

      reject(new Error(stderr.trim() || stdout.trim() || `字幕转写失败，退出码 ${code}。`));
    });
  });
}

export async function transcribeVideoToText(params: {
  videoPath: string;
  outputDir: string;
}): Promise<TranscriptResult> {
  const whisperCommand = process.env.WHISPER_PATH
    ? await findExecutable(process.env.WHISPER_PATH)
    : (await findExecutable(LOCAL_WHISPER_PATH)) ?? (await findExecutable("whisper"));

  if (!whisperCommand) {
    return {
      status: "skipped",
      reason: "本机未安装 Whisper。",
      text: "未生成文稿：本机未安装 Whisper。安装后重新提取即可生成字幕文稿。",
    };
  }

  const model = process.env.WHISPER_MODEL || DEFAULT_WHISPER_MODEL;
  const args = [
    params.videoPath,
    "--model",
    model,
    "--task",
    "transcribe",
    "--output_format",
    "txt",
    "--output_dir",
    params.outputDir,
  ];

  if (process.env.WHISPER_LANGUAGE) {
    args.push("--language", process.env.WHISPER_LANGUAGE);
  }

  try {
    await runCommand(whisperCommand, args);
    const inputBaseName = basename(params.videoPath, extname(params.videoPath));
    const transcriptPath = join(params.outputDir, `${inputBaseName}.txt`);
    const text = (await readFile(transcriptPath, "utf8")).trim();

    return {
      status: "completed",
      text: text || "Whisper 未识别到可用语音内容。",
      filePath: transcriptPath,
    };
  } catch (error) {
    return {
      status: "failed",
      reason: error instanceof Error ? error.message : String(error),
      text: "文稿生成失败。视频已提取完成，可以安装或检查 Whisper 后重新提取。",
    };
  }
}
