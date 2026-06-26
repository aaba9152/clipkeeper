import { afterEach, describe, expect, test, vi } from "vitest";

import {
  buildDownloadPlan,
  parseDouyinBrowserResult,
  type DouyinBrowserSnapshot,
} from "@/worker/src/download-plan";
import { douyinStrategy } from "@/worker/src/platforms/douyin";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("download plan", () => {
  test("delegates douyin fallback planning to the dedicated strategy", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        url: "https://www.douyin.com/",
        text: async () => "<html></html>",
      })),
    );

    const probeWithYtDlp = vi.fn(async () => {
      const error = new Error("probe failed");
      Object.assign(error, {
        stderr: "ERROR: [Douyin] 7627081199467352485: Fresh cookies (not necessarily logged in) are needed",
        stdout: "",
      });
      throw error;
    });
    const probeWithDouyinBrowser = vi.fn(async () => ({
      title: "测试视频",
      mediaUrl: "https://v26-web.douyinvod.com/video/test.mp4",
      extension: "mp4" as const,
    }));

    const plan = await douyinStrategy.buildDownloadPlan?.({
      job: {
        platform: "douyin",
        sourceUrl: "https://www.douyin.com/video/7627081199467352485",
      },
      probeWithYtDlp,
      probeWithDouyinBrowser,
      buildDefaultPlan: (job) =>
        buildDownloadPlan(job, {
          probeWithYtDlp,
          probeWithDouyinBrowser,
        }),
    });

    expect(plan).toEqual({
      kind: "direct",
      title: "测试视频",
      mediaUrl: "https://v26-web.douyinvod.com/video/test.mp4",
      extension: "mp4",
    });
    expect(probeWithDouyinBrowser).toHaveBeenCalledOnce();
  });

  test("surfaces a readable douyin fallback error when fresh-cookie probing also fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        url: "https://www.douyin.com/",
        text: async () => "<html></html>",
      })),
    );

    const probeError = new Error("probe failed");
    Object.assign(probeError, {
      stderr: "ERROR: [Douyin] 7627081199467352485: Fresh cookies (not necessarily logged in) are needed",
      stdout: "",
    });
    const probeWithYtDlp = vi.fn(async () => {
      throw probeError;
    });
    const probeWithDouyinBrowser = vi.fn(async () => {
      throw new Error("Douyin browser fallback timed out before the page exposed a video URL.");
    });

    await expect(
      douyinStrategy.buildDownloadPlan?.({
        job: {
          platform: "douyin",
          sourceUrl: "https://www.douyin.com/video/7627081199467352485",
        },
        probeWithYtDlp,
        probeWithDouyinBrowser,
        buildDefaultPlan: (job) =>
          buildDownloadPlan(job, {
            probeWithYtDlp,
            probeWithDouyinBrowser,
        }),
      }),
    ).rejects.toThrow(
      "抖音页面没有暴露可下载的视频地址。请先用本机 Chrome 打开这条链接，确认能正常播放，再回到这里重试。",
    );
  });

  test("keeps yt-dlp as the default path when the probe succeeds", async () => {
    const probeWithYtDlp = vi.fn(async () => ({
      title: "公开视频",
    }));
    const probeWithDouyinBrowser = vi.fn();

    const plan = await buildDownloadPlan(
      {
        platform: "youtube",
        sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      },
      {
        probeWithYtDlp,
        probeWithDouyinBrowser,
      },
    );

    expect(plan).toEqual({
      kind: "yt-dlp",
      title: "公开视频",
    });
    expect(probeWithDouyinBrowser).not.toHaveBeenCalled();
  });
});

describe("parseDouyinBrowserResult", () => {
  test("prefers the largest visible video candidate over a hidden placeholder", () => {
    expect(
      parseDouyinBrowserResult({
        title: "真实标题 - 抖音",
        currentSrc: null,
        videoSrc: null,
        videoCandidates: [
          {
            currentSrc: "https://cdn.example.com/placeholder.mp4",
            videoSrc: null,
            area: 0,
            isVisible: false,
          },
          {
            currentSrc: "https://cdn.example.com/real-video.mp4",
            videoSrc: null,
            area: 921600,
            isVisible: true,
          },
        ],
      }),
    ).toEqual({
      title: "真实标题 - 抖音",
      mediaUrl: "https://cdn.example.com/real-video.mp4",
      extension: "mp4",
    });
  });

  test("skips visible placeholder candidates and keeps searching for a playable video", () => {
    expect(
      parseDouyinBrowserResult({
        title: "真实标题 - 抖音",
        currentSrc: null,
        videoSrc: null,
        videoCandidates: [
          {
            currentSrc:
              "https://lf-douyin-pc-web.douyinstatic.com/obj/douyin-pc-web/uuu_265.mp4",
            videoSrc: null,
            area: 1920000,
            isVisible: true,
          },
          {
            currentSrc: "https://cdn.example.com/real-video.mp4",
            videoSrc: null,
            area: 921600,
            isVisible: true,
          },
        ],
      }),
    ).toEqual({
      title: "真实标题 - 抖音",
      mediaUrl: "https://cdn.example.com/real-video.mp4",
      extension: "mp4",
    });
  });

  test("prefers currentSrc when the browser finds the final media url", () => {
    expect(
      parseDouyinBrowserResult({
        title: "抖音标题",
        currentSrc: "https://v11-weba.douyinvod.com/path/video.mp4",
        videoSrc: "https://placeholder.invalid/video.mp4",
      }),
    ).toEqual({
      title: "抖音标题",
      mediaUrl: "https://v11-weba.douyinvod.com/path/video.mp4",
      extension: "mp4",
    });
  });

  test("treats the generic loading title as not ready yet", () => {
    const genericLoadingSnapshot: DouyinBrowserSnapshot = {
      title: "抖音视频",
      currentSrc: "https://cdn.example.com/placeholder.mp4",
      videoSrc: null,
      text: "视频数据加载中",
    };

    expect(() => parseDouyinBrowserResult(genericLoadingSnapshot)).toThrow(
      "Douyin browser fallback did not expose a playable video URL.",
    );
  });

  test("rejects known douyin web placeholder videos", () => {
    expect(() =>
      parseDouyinBrowserResult({
        title: "真实标题 - 抖音",
        currentSrc:
          "https://lf-douyin-pc-web.douyinstatic.com/obj/douyin-pc-web/uuu_265.mp4",
        videoSrc: null,
        text: "页面已加载完成",
      }),
    ).toThrow("Douyin browser fallback did not expose a playable video URL.");
  });

  test("prefers a real network media url over a blob currentSrc", () => {
    expect(
      parseDouyinBrowserResult({
        title: "真实标题 - 抖音",
        currentSrc: "blob:https://www.douyin.com/6e0403c3-24ba-464b-b159-0c971399bc67",
        videoSrc: null,
        resourceUrls: [
          "https://aweme.snssdk.com/aweme/v1/playwm/?video_id=abc&ratio=720p",
        ],
      } as DouyinBrowserSnapshot & { resourceUrls: string[] }),
    ).toEqual({
      title: "真实标题 - 抖音",
      mediaUrl: "https://aweme.snssdk.com/aweme/v1/play/?video_id=abc&ratio=720p",
      extension: "mp4",
    });
  });

  test("accepts real douyin resource urls even when the network entry has no mp4 suffix", () => {
    expect(
      parseDouyinBrowserResult({
        title: "真实标题 - 抖音",
        currentSrc: "blob:https://www.douyin.com/demo",
        videoSrc: null,
        resourceUrls: [
          "https://v3-dy-o.zjcdn.bytevod.com/obj/tos-cn-v-2774/oEVBD1hA7cABiIzBfAnE4QfB6A1tCig9NDAA0Q",
        ],
      } as DouyinBrowserSnapshot & { resourceUrls: string[] }),
    ).toEqual({
      title: "真实标题 - 抖音",
      mediaUrl:
        "https://v3-dy-o.zjcdn.bytevod.com/obj/tos-cn-v-2774/oEVBD1hA7cABiIzBfAnE4QfB6A1tCig9NDAA0Q",
      extension: "mp4",
    });
  });

  test("throws when the browser page never exposes a video url", () => {
    expect(() =>
      parseDouyinBrowserResult({
        title: "抖音标题",
        currentSrc: null,
        videoSrc: null,
      }),
    ).toThrow("Douyin browser fallback did not expose a playable video URL.");
  });
});
