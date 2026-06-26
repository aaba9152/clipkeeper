import { classifyProbeFailure, classifyWorkerFailure } from "@/worker/src/classify";
import { extractDouyinMediaFromPage } from "@/worker/src/douyin-page";
import { buildYtDlpExtraArgs, probeWithYtDlp } from "@/worker/src/extract-video";
import type { PlatformStrategy } from "@/worker/src/platforms/base";

function shouldSurfaceOriginalProbeError(error: unknown) {
  const logs =
    error instanceof Error
      ? `${String((error as Error & { stderr?: unknown }).stderr ?? "")}\n${error.message}`
      : String(error);
  const normalizedLogs = logs.toLowerCase();

  return (
    normalizedLogs.includes("login required") ||
    normalizedLogs.includes("sign in") ||
    normalizedLogs.includes("rate-limit") ||
    normalizedLogs.includes("too many requests")
  );
}

function formatDouyinFallbackFailure(probeError: unknown, browserError: unknown) {
  const probeLogs =
    probeError instanceof Error
      ? `${String((probeError as Error & { stderr?: unknown }).stderr ?? "")}\n${probeError.message}`
      : String(probeError);
  const browserMessage = browserError instanceof Error ? browserError.message : String(browserError);

  if (
    probeLogs.includes("Unsupported URL: https://www.douyin.com/") ||
    probeLogs.includes("Unsupported URL: http://www.douyin.com/")
  ) {
    return new Error("抖音短链没有解析到具体视频，可能链接已失效。请在浏览器里打开原视频，重新复制分享链接后再试。");
  }

  if (browserMessage.includes("timed out before the page exposed a video URL")) {
    return new Error("抖音页面没有暴露可下载的视频地址。请先用本机 Chrome 打开这条链接，确认能正常播放，再回到这里重试。");
  }

  return browserError instanceof Error ? browserError : new Error(String(browserError));
}

export const douyinStrategy: PlatformStrategy = {
  platform: "douyin",
  probe: ({ sourceUrl, credentialFilePath }) =>
    probeWithYtDlp("douyin", sourceUrl, credentialFilePath),
  buildDownloadPlan: async ({
    job,
    buildDefaultPlan,
    probeWithDouyinBrowser,
  }) => {
    try {
      return await buildDefaultPlan(job);
    } catch (probeError) {
      try {
        const pageProbe = await extractDouyinMediaFromPage(job.sourceUrl);
        return {
          kind: "direct",
          ...pageProbe,
        };
      } catch {}

      try {
        const directProbe = await probeWithDouyinBrowser(job.sourceUrl);
        return {
          kind: "direct",
          ...directProbe,
        };
      } catch (browserError) {
        if (shouldSurfaceOriginalProbeError(probeError)) {
          throw probeError;
        }

        throw formatDouyinFallbackFailure(probeError, browserError);
      }
    }
  },
  getYtDlpExtraArgs: (credentialFilePath) =>
    buildYtDlpExtraArgs("douyin", {}, credentialFilePath),
  classifyFailure: ({ stage, ...logs }) =>
    stage === "worker"
      ? classifyWorkerFailure({
          platform: "douyin",
          ...logs,
        })
      : classifyProbeFailure({
          platform: "douyin",
          ...logs,
        }),
};
