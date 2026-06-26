import { spawn, spawnSync } from "node:child_process";
import { delimiter, join } from "node:path";

export type WhisperSetupStatus = "idle" | "installing" | "ready" | "failed";

export type WhisperSetupSnapshot = {
  status: WhisperSetupStatus;
  progress: number;
  stage: string;
  message: string;
  logs: string[];
  updatedAt: string;
};

type WhisperSetupState = WhisperSetupSnapshot & {
  child: ReturnType<typeof spawn> | null;
};

const preferredExecutableDirectories = [
  join(process.cwd(), ".local", "whisper-venv", "bin"),
  "/opt/homebrew/bin",
  "/opt/homebrew/sbin",
  "/usr/local/bin",
];
const localWhisperPath = join(process.cwd(), ".local", "whisper-venv", "bin", "whisper");

declare global {
  // eslint-disable-next-line no-var
  var __clipkeeperWhisperSetupState: WhisperSetupState | undefined;
}

function makeInitialState(): WhisperSetupState {
  return {
    status: "idle",
    progress: 0,
    stage: "未安装",
    message: "Whisper 尚未安装。",
    logs: [],
    child: null,
    updatedAt: new Date().toISOString(),
  };
}

function getState() {
  globalThis.__clipkeeperWhisperSetupState ??= makeInitialState();
  return globalThis.__clipkeeperWhisperSetupState;
}

function normalizeState(state: WhisperSetupState): WhisperSetupSnapshot {
  return {
    status: state.status,
    progress: state.progress,
    stage: state.stage,
    message: state.message,
    logs: state.logs.slice(-40),
    updatedAt: state.updatedAt,
  };
}

function touch(state: WhisperSetupState) {
  state.updatedAt = new Date().toISOString();
}

function setState(update: Partial<Omit<WhisperSetupState, "child">>) {
  const state = getState();
  Object.assign(state, update);
  touch(state);
}

function appendLog(line: string) {
  const state = getState();
  const trimmed = line.trim();
  if (!trimmed) {
    return;
  }

  state.logs.push(trimmed);
  state.logs = state.logs.slice(-80);
  touch(state);
}

export function isWhisperAvailable() {
  const result = spawnSync(localWhisperPath, ["--help"], {
    encoding: "utf8",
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

  if (result.status === 0) {
    return true;
  }

  const globalResult = spawnSync("whisper", ["--help"], {
    encoding: "utf8",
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

  return globalResult.status === 0;
}

export function getWhisperSetupStatus(): WhisperSetupSnapshot {
  const state = getState();
  if (state.status !== "installing" && isWhisperAvailable()) {
    setState({
      status: "ready",
      progress: 100,
      stage: "已安装",
      message: "Whisper 已安装，可以生成视频文稿。",
    });
  }

  return normalizeState(getState());
}

export function startWhisperSetup() {
  const state = getState();

  if (state.status === "installing") {
    return normalizeState(state);
  }

  if (isWhisperAvailable()) {
    setState({
      status: "ready",
      progress: 100,
      stage: "已安装",
      message: "Whisper 已安装，可以生成视频文稿。",
      logs: [],
    });
    return normalizeState(getState());
  }

  if (process.platform !== "darwin") {
    setState({
      status: "failed",
      progress: 0,
      stage: "不支持自动安装",
      message: "当前自动安装只支持 macOS。其他系统请按 README 手动安装 Whisper。",
    });
    return normalizeState(getState());
  }

  setState({
    status: "installing",
    progress: 8,
    stage: "准备安装",
    message: "正在启动字幕依赖安装...",
    logs: [],
  });

  const child = spawn("npm", ["run", "setup:whisper"], {
    cwd: process.cwd(),
    stdio: ["ignore", "pipe", "pipe"],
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
  state.child = child;

  child.stdout.on("data", (chunk) => {
    const output = chunk.toString();
    appendLog(output);
    if (output.includes("正在安装 ffmpeg")) {
      setState({ progress: 20, stage: "安装 ffmpeg", message: "正在安装音频处理工具..." });
    } else if (output.includes("正在创建本地 Python 环境")) {
      setState({ progress: 35, stage: "创建本地环境", message: "正在准备字幕运行环境..." });
    } else if (output.includes("正在安装 Whisper 依赖")) {
      setState({ progress: 58, stage: "安装 Whisper", message: "正在下载字幕识别依赖..." });
    } else if (output.includes("正在预下载 Whisper")) {
      setState({ progress: 82, stage: "下载模型", message: "正在预下载语音识别模型..." });
    } else if (output.includes("Whisper 已就绪")) {
      setState({ progress: 96, stage: "收尾", message: "正在完成安装..." });
    }
  });

  child.stderr.on("data", (chunk) => {
    appendLog(chunk.toString());
  });

  child.on("error", (error) => {
    setState({
      status: "failed",
      progress: 0,
      stage: "安装失败",
      message: error.message,
      child: null,
    } as Partial<WhisperSetupState>);
  });

  child.on("close", (code) => {
    const nextState = getState();
    nextState.child = null;

    if (code === 0) {
      setState({
        status: "ready",
        progress: 100,
        stage: "已完成",
        message: "Whisper 已就绪。重新提取视频即可生成文稿。",
      });
      return;
    }

    setState({
      status: "failed",
      progress: nextState.progress,
      stage: "安装失败",
      message: `字幕依赖安装失败，退出码 ${code}。`,
    });
  });

  return normalizeState(getState());
}
