import { classifyProbeFailure, classifyWorkerFailure } from "@/worker/src/classify";
import { buildYtDlpExtraArgs, probeWithYtDlp } from "@/worker/src/extract-video";
import type { PlatformStrategy } from "@/worker/src/platforms/base";

export const xStrategy: PlatformStrategy = {
  platform: "x",
  probe: ({ sourceUrl, credentialFilePath }) =>
    probeWithYtDlp("x", sourceUrl, credentialFilePath),
  getYtDlpExtraArgs: (credentialFilePath) =>
    buildYtDlpExtraArgs("x", {}, credentialFilePath),
  classifyFailure: ({ stage, stderr, stdout }) => {
    const log = `${stderr}\n${stdout}`.toLowerCase();

    if (log.includes("no video could be found in this tweet")) {
      return {
        status: "failed",
        reasonCode: "unsupported_content",
        retryable: false,
        message: "这条 X 链接当前没有可提取的视频媒体。",
      };
    }

    return stage === "worker"
      ? classifyWorkerFailure({
          platform: "x",
          stderr,
          stdout,
        })
      : classifyProbeFailure({
          platform: "x",
          stderr,
          stdout,
        });
  },
};
