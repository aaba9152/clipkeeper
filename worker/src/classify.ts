import type { JobStatus, Platform } from "@/lib/types";

type WorkerFailureInput = {
  platform: Platform;
  stderr: string;
  stdout: string;
};

export type WorkerFailure = {
  status: Extract<JobStatus, "failed" | "needs_auth" | "rate_limited">;
  reasonCode:
    | "needs_auth"
    | "captcha_blocked"
    | "rate_limited"
    | "unsupported"
    | "unsupported_content"
    | "probe_failed";
  retryable: boolean;
  message: string;
};

function buildFailure(
  status: WorkerFailure["status"],
  reasonCode: WorkerFailure["reasonCode"],
  retryable: boolean,
  message: string,
): WorkerFailure {
  return {
    status,
    reasonCode,
    retryable,
    message,
  };
}

function joinLogs(input: WorkerFailureInput) {
  return `${input.stderr}\n${input.stdout}`.toLowerCase();
}

function classifyShortVideoFailure(
  input: WorkerFailureInput,
  log: string,
): WorkerFailure | null {
  if (
    input.platform === "kuaishou" &&
    (log.includes("login validation page") ||
      log.includes("share validation page") ||
      log.includes("requires login validation"))
  ) {
    return buildFailure(
      "needs_auth",
      "needs_auth",
      false,
      "快手分享链接当前需要登录或验证后才能继续提取。",
    );
  }

  if (
    input.platform === "kuaishou" &&
    (log.includes("unsupported photo content") ||
      log.includes("unsupported album content") ||
      log.includes("unsupported landing page") ||
      log.includes("did not resolve to a supported video page") ||
      log.includes("photo_other") ||
      log.includes("not a short-video page"))
  ) {
    return buildFailure(
      "failed",
      "unsupported_content",
      false,
      "这条快手链接当前不是可提取的视频页面。",
    );
  }

  if (
    input.platform === "xiaohongshu" &&
    (log.includes("login validation page") ||
      log.includes("share validation page") ||
      log.includes("requires login validation"))
  ) {
    return buildFailure(
      "needs_auth",
      "needs_auth",
      false,
      "小红书分享链接当前需要登录或验证后才能继续提取。",
    );
  }

  if (
    input.platform === "xiaohongshu" &&
    (log.includes("unsupported photo content") ||
      log.includes("unsupported album content") ||
      log.includes("unsupported landing page") ||
      log.includes("did not resolve to a supported video page"))
  ) {
    return buildFailure(
      "failed",
      "unsupported_content",
      false,
      "这条小红书链接当前不是可提取的视频页面。",
    );
  }

  return null;
}

export function classifyProbeFailure(input: WorkerFailureInput): WorkerFailure {
  const log = joinLogs(input);
  const shortVideoFailure = classifyShortVideoFailure(input, log);
  if (shortVideoFailure) {
    return shortVideoFailure;
  }

  if (log.includes("login required") || log.includes("sign in")) {
    return buildFailure("needs_auth", "needs_auth", false, input.stderr || input.stdout);
  }

  if (log.includes("unsupported url")) {
    return buildFailure("failed", "unsupported", false, input.stderr || input.stdout);
  }

  if (log.includes("rate-limit") || log.includes("too many requests")) {
    return buildFailure("rate_limited", "rate_limited", true, input.stderr || input.stdout);
  }

  return buildFailure("failed", "probe_failed", true, input.stderr || input.stdout);
}

export function classifyWorkerFailure(input: WorkerFailureInput): WorkerFailure {
  const log = joinLogs(input);

  if (log.includes("captcha") || log.includes("verification required")) {
    return buildFailure(
      "failed",
      "captcha_blocked",
      false,
      input.stderr || input.stdout,
    );
  }

  return classifyProbeFailure(input);
}
