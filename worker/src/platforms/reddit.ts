import { classifyProbeFailure, classifyWorkerFailure } from "@/worker/src/classify";
import { buildYtDlpExtraArgs, probeWithYtDlp } from "@/worker/src/extract-video";
import type { PlatformStrategy } from "@/worker/src/platforms/base";

export const redditStrategy: PlatformStrategy = {
  platform: "reddit",
  probe: ({ sourceUrl, credentialFilePath }) =>
    probeWithYtDlp("reddit", sourceUrl, credentialFilePath),
  getYtDlpExtraArgs: (credentialFilePath) =>
    buildYtDlpExtraArgs("reddit", {}, credentialFilePath),
  classifyFailure: ({ stage, ...logs }) =>
    stage === "worker"
      ? classifyWorkerFailure({
          platform: "reddit",
          ...logs,
        })
      : classifyProbeFailure({
          platform: "reddit",
          ...logs,
        }),
};
