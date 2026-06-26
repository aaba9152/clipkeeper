import { classifyProbeFailure, classifyWorkerFailure } from "@/worker/src/classify";
import { buildYtDlpExtraArgs, probeWithYtDlp } from "@/worker/src/extract-video";
import type { PlatformFailureContext, PlatformStrategy } from "@/worker/src/platforms/base";

function classifyInstagramFailure(context: PlatformFailureContext) {
  const combinedLogs = `${context.stderr}\n${context.stdout}`.toLowerCase();
  if (
    combinedLogs.includes("unable to load") ||
    combinedLogs.includes("login required") ||
    combinedLogs.includes("challenge") ||
    combinedLogs.includes("checkpoint") ||
    combinedLogs.includes("not logged in")
  ) {
    return {
      status: "needs_auth" as const,
      reasonCode: "needs_auth" as const,
      retryable: false,
      message: "Instagram 需要可用的登录态。",
    };
  }

  return context.stage === "worker"
    ? classifyWorkerFailure({
        platform: "instagram",
        stderr: context.stderr,
        stdout: context.stdout,
      })
    : classifyProbeFailure({
        platform: "instagram",
        stderr: context.stderr,
        stdout: context.stdout,
      });
}

export const instagramStrategy: PlatformStrategy = {
  platform: "instagram",
  probe: ({ sourceUrl, credentialFilePath }) =>
    probeWithYtDlp("instagram", sourceUrl, credentialFilePath),
  getYtDlpExtraArgs: (credentialFilePath) =>
    buildYtDlpExtraArgs("instagram", {}, credentialFilePath),
  classifyFailure: classifyInstagramFailure,
};
