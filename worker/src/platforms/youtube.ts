import { classifyProbeFailure, classifyWorkerFailure } from "@/worker/src/classify";
import { buildYtDlpExtraArgs, probeWithYtDlp } from "@/worker/src/extract-video";
import type { PlatformStrategy } from "@/worker/src/platforms/base";

export const youtubeStrategy: PlatformStrategy = {
  platform: "youtube",
  probe: ({ sourceUrl, credentialFilePath }) =>
    probeWithYtDlp("youtube", sourceUrl, credentialFilePath),
  getYtDlpExtraArgs: (credentialFilePath) =>
    buildYtDlpExtraArgs("youtube", {}, credentialFilePath),
  classifyFailure: ({ stage, ...logs }) =>
    stage === "worker"
      ? classifyWorkerFailure({
          platform: "youtube",
          ...logs,
        })
      : classifyProbeFailure({
          platform: "youtube",
          ...logs,
        }),
};
