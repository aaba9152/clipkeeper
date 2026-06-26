import { describe, expect, test, vi } from "vitest";

import {
  buildYtDlpExtraArgs,
  formatCommandFailure,
  extractVideoToLocal,
  resolveCookiesFromBrowser,
  resolveYtDlpCommand,
} from "@/worker/src/extract-video";
import { kuaishouStrategy } from "@/worker/src/platforms/kuaishou";
import { xiaohongshuStrategy } from "@/worker/src/platforms/xiaohongshu";

describe("extractVideoToLocal", () => {
  test("returns the downloaded file metadata and plan details", async () => {
    const buildPlan = vi.fn(async () => ({
      kind: "direct" as const,
      title: "路边的小野花",
      mediaUrl: "https://v26-web.douyinvod.com/video/test.mp4",
      extension: "mp4" as const,
    }));
    const downloadWithPlan = vi.fn(async () => "/tmp/browser-fallback.mp4");
    const statFile = vi.fn(async () => ({
      size: 524288,
    }));

    const result = await extractVideoToLocal(
      {
        platform: "douyin",
        sourceUrl: "https://v.douyin.com/0e_GX8uBtwM/",
        outputDir: "/tmp/clipkeeper",
      },
      {
        buildPlan,
        downloadWithPlan,
        statFile,
      },
    );

    expect(buildPlan).toHaveBeenCalledWith(
      {
        platform: "douyin",
        sourceUrl: "https://v.douyin.com/0e_GX8uBtwM/",
      },
      expect.objectContaining({
        platform: "douyin",
      }),
    );
    expect(downloadWithPlan).toHaveBeenCalledWith(
      "https://v.douyin.com/0e_GX8uBtwM/",
      "/tmp/clipkeeper",
      {
        kind: "direct",
        title: "路边的小野花",
        mediaUrl: "https://v26-web.douyinvod.com/video/test.mp4",
        extension: "mp4",
      },
      "douyin",
      expect.objectContaining({
        platform: "douyin",
      }),
      undefined,
    );
    expect(result).toEqual({
      filePath: "/tmp/browser-fallback.mp4",
      fileSizeBytes: 524288,
      plan: {
        kind: "direct",
        title: "路边的小野花",
        mediaUrl: "https://v26-web.douyinvod.com/video/test.mp4",
        extension: "mp4",
      },
      title: "路边的小野花",
    });
  });

  test("falls back to the output filename when the plan has no title", async () => {
    const buildPlan = vi.fn(async () => ({
      kind: "yt-dlp" as const,
      title: undefined,
    }));
    const downloadWithPlan = vi.fn(async () => "/tmp/7627081199467352485.mp4");
    const statFile = vi.fn(async () => ({
      size: 4096,
    }));

    const result = await extractVideoToLocal(
      {
        platform: "youtube",
        sourceUrl: "https://www.youtube.com/watch?v=test",
        outputDir: "/tmp/clipkeeper",
      },
      {
        buildPlan,
        downloadWithPlan,
        statFile,
      },
    );

    expect(result.title).toBe("7627081199467352485.mp4");
    expect(result.fileSizeBytes).toBe(4096);
  });

  test("passes credential file paths through the extraction seams", async () => {
    const buildPlan = vi.fn(async () => ({
      kind: "yt-dlp" as const,
      title: "Credential-backed clip",
    }));
    const downloadWithPlan = vi.fn(async () => "/tmp/credential-backed.mp4");
    const statFile = vi.fn(async () => ({
      size: 8192,
    }));

    await extractVideoToLocal(
      {
        platform: "youtube",
        sourceUrl: "https://www.youtube.com/watch?v=test",
        outputDir: "/tmp/clipkeeper",
        credentialFilePath: "/tmp/cookies.txt",
      },
      {
        buildPlan,
        downloadWithPlan,
        statFile,
      },
    );

    expect(buildPlan).toHaveBeenCalledWith(
      {
        platform: "youtube",
        sourceUrl: "https://www.youtube.com/watch?v=test",
        credentialFilePath: "/tmp/cookies.txt",
      },
      expect.objectContaining({
        platform: "youtube",
      }),
    );
    expect(downloadWithPlan).toHaveBeenCalledWith(
      "https://www.youtube.com/watch?v=test",
      "/tmp/clipkeeper",
      {
        kind: "yt-dlp",
        title: "Credential-backed clip",
      },
      "youtube",
      expect.objectContaining({
        platform: "youtube",
      }),
      "/tmp/cookies.txt",
    );
  });

  test("retries suspiciously small douyin direct downloads before returning", async () => {
    const buildPlan = vi
      .fn()
      .mockResolvedValueOnce({
        kind: "direct" as const,
        title: "路边的小野花",
        mediaUrl: "https://v26-web.douyinvod.com/video/placeholder.mp4",
        extension: "mp4" as const,
      })
      .mockResolvedValueOnce({
        kind: "direct" as const,
        title: "路边的小野花",
        mediaUrl: "https://v26-web.douyinvod.com/video/final.mp4",
        extension: "mp4" as const,
      });
    const downloadWithPlan = vi
      .fn()
      .mockResolvedValueOnce("/tmp/browser-fallback.mp4")
      .mockResolvedValueOnce("/tmp/browser-fallback.mp4");
    const statFile = vi
      .fn()
      .mockResolvedValueOnce({
        size: 199164,
      })
      .mockResolvedValueOnce({
        size: 2370617,
      });

    const result = await extractVideoToLocal(
      {
        platform: "douyin",
        sourceUrl: "https://v.douyin.com/0e_GX8uBtwM/",
        outputDir: "/tmp/clipkeeper",
      },
      {
        buildPlan,
        downloadWithPlan,
        statFile,
      },
    );

    expect(buildPlan).toHaveBeenCalledTimes(2);
    expect(downloadWithPlan).toHaveBeenCalledTimes(2);
    expect(statFile).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      filePath: "/tmp/browser-fallback.mp4",
      fileSizeBytes: 2370617,
      plan: {
        kind: "direct",
        title: "路边的小野花",
        mediaUrl: "https://v26-web.douyinvod.com/video/final.mp4",
        extension: "mp4",
      },
      title: "路边的小野花",
    });
  });

  test("uses strategy-normalized kuaishou share links before probing and downloading", async () => {
    const buildPlan = vi.fn(async () => ({
      kind: "yt-dlp" as const,
      title: "快手视频",
    }));
    const downloadWithPlan = vi.fn(async () => "/tmp/kuaishou.mp4");
    const statFile = vi.fn(async () => ({
      size: 3072,
    }));

    const fetchMock = vi.fn(async () =>
      new Response(null, {
        status: 302,
        headers: {
          location: "https://www.kuaishou.com/short-video/3xif8wsomevideo",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      const result = await extractVideoToLocal(
        {
          platform: "kuaishou",
          sourceUrl: "https://v.kuaishou.com/AbCdEf",
          outputDir: "/tmp/clipkeeper",
        },
        {
          buildPlan,
          downloadWithPlan,
          statFile,
        },
        kuaishouStrategy,
      );

      expect(buildPlan).toHaveBeenCalledWith(
        {
          platform: "kuaishou",
          sourceUrl: "https://www.kuaishou.com/short-video/3xif8wsomevideo",
        },
        kuaishouStrategy,
      );
      expect(downloadWithPlan).toHaveBeenCalledWith(
        "https://www.kuaishou.com/short-video/3xif8wsomevideo",
        "/tmp/clipkeeper",
        {
          kind: "yt-dlp",
          title: "快手视频",
        },
        "kuaishou",
        kuaishouStrategy,
        undefined,
      );
      expect(result.title).toBe("快手视频");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("uses the registered platform strategy when the caller does not pass one", async () => {
    const buildPlan = vi.fn(async (_job, receivedStrategy) => {
      expect(receivedStrategy).toMatchObject({
        platform: "kuaishou",
      });

      return {
        kind: "yt-dlp" as const,
        title: "快手视频",
      };
    });
    const downloadWithPlan = vi.fn(async () => "/tmp/kuaishou-auto.mp4");
    const statFile = vi.fn(async () => ({
      size: 5120,
    }));

    const fetchMock = vi.fn(async () =>
      new Response(null, {
        status: 302,
        headers: {
          location: "https://www.kuaishou.com/short-video/3xautoresolved",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      const result = await extractVideoToLocal(
        {
          platform: "kuaishou",
          sourceUrl: "https://v.kuaishou.com/AutoResolve",
          outputDir: "/tmp/clipkeeper",
        },
        {
          buildPlan,
          downloadWithPlan,
          statFile,
        },
      );

      expect(buildPlan).toHaveBeenCalledWith(
        {
          platform: "kuaishou",
          sourceUrl: "https://www.kuaishou.com/short-video/3xautoresolved",
        },
        expect.objectContaining({
          platform: "kuaishou",
        }),
      );
      expect(result.title).toBe("快手视频");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("rejects kuaishou short links that resolve to unsupported landing pages", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, {
        status: 302,
        headers: {
          location: "https://www.kuaishou.com/",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(
        extractVideoToLocal(
          {
            platform: "kuaishou",
            sourceUrl: "https://v.kuaishou.com/Unsupported",
            outputDir: "/tmp/clipkeeper",
          },
          {
            buildPlan: vi.fn(),
            downloadWithPlan: vi.fn(),
            statFile: vi.fn(),
          },
        ),
      ).rejects.toMatchObject({
        stage: "probe",
        message: "Kuaishou share link resolved to an unsupported landing page.",
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("resolveYtDlpCommand", () => {
  test("falls back to the python module when the yt-dlp binary is unavailable", async () => {
    const which = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("/usr/bin/python3");

    await expect(
      resolveYtDlpCommand({
        which,
      }),
    ).resolves.toEqual({
      command: "/usr/bin/python3",
      argsPrefix: ["-m", "yt_dlp"],
    });
  });
});

describe("resolveCookiesFromBrowser", () => {
  test("uses the explicit browser override when provided", async () => {
    await expect(
      resolveCookiesFromBrowser({
        env: {
          YT_DLP_COOKIES_FROM_BROWSER: "chrome",
        },
        hasExecutable: vi.fn(),
      }),
    ).resolves.toBe("chrome");
  });
});

describe("buildYtDlpExtraArgs", () => {
  const highQualityArgs = [
    "-f",
    "bestvideo*+bestaudio/best",
    "-S",
    "res,tbr,filesize,fps",
    "--format-sort-force",
    "--merge-output-format",
    "mp4",
    "--remux-video",
    "mp4",
  ];

  test("adds browser cookies and prefers highest resolution and bitrate youtube formats", async () => {
    const resolveBrowser = vi.fn(async () => "chrome");

    await expect(
      buildYtDlpExtraArgs("youtube", {
        resolveCookiesFromBrowser: resolveBrowser,
      }),
    ).resolves.toEqual([
      "--cookies-from-browser",
      "chrome",
      ...highQualityArgs,
    ]);
  });

  test("adds browser cookies for douyin when available", async () => {
    const resolveBrowser = vi.fn(async () => "chrome");

    await expect(
      buildYtDlpExtraArgs("douyin", {
        resolveCookiesFromBrowser: resolveBrowser,
      }),
    ).resolves.toEqual([
      "--cookies-from-browser",
      "chrome",
      ...highQualityArgs,
    ]);
  });

  test("adds browser cookies for instagram and xiaohongshu when available", async () => {
    const resolveBrowser = vi.fn(async () => "chrome");

    await expect(
      buildYtDlpExtraArgs("instagram", {
        resolveCookiesFromBrowser: resolveBrowser,
      }),
    ).resolves.toEqual([
      "--cookies-from-browser",
      "chrome",
      ...highQualityArgs,
    ]);

    await expect(
      buildYtDlpExtraArgs("xiaohongshu", {
        resolveCookiesFromBrowser: resolveBrowser,
      }),
    ).resolves.toEqual([
      "--cookies-from-browser",
      "chrome",
      ...highQualityArgs,
    ]);
  });

  test("adds an explicit cookie file when provided", async () => {
    await expect(
      buildYtDlpExtraArgs("youtube", {}, "/tmp/cookies.txt"),
    ).resolves.toEqual([
      "--cookies",
      "/tmp/cookies.txt",
      ...highQualityArgs,
    ]);
  });

  test("adds high quality format selection to non-youtube platforms too", async () => {
    const resolveBrowser = vi.fn(async () => "chrome");

    await expect(
      buildYtDlpExtraArgs(
        "x",
        {
          resolveCookiesFromBrowser: resolveBrowser,
        },
        "/tmp/x-cookies.txt",
      ),
    ).resolves.toEqual([
      "--cookies",
      "/tmp/x-cookies.txt",
      ...highQualityArgs,
    ]);

    expect(resolveBrowser).not.toHaveBeenCalled();
  });
});

describe("formatCommandFailure", () => {
  test("surfaces a readable youtube connectivity error instead of a bare exit code", () => {
    const error = new Error("Command failed with exit code 1");
    Object.assign(error, {
      stderr:
        "Deprecated Feature: Support for Python version 3.9 has been deprecated.\nERROR: [youtube] abc123: Unable to download API page: [Errno 8] nodename nor servname provided, or not known",
    });

    expect(formatCommandFailure(error)).toBe(
      "当前环境无法连接 YouTube，通常是网络、DNS 或代理问题。",
    );
  });

  test("surfaces a readable youtube anti-bot message", () => {
    const error = new Error("Command failed with exit code 1");
    Object.assign(error, {
      stderr:
        "ERROR: [youtube] abc123: Sign in to confirm you’re not a bot. Use --cookies-from-browser or --cookies for the authentication.",
    });

    expect(formatCommandFailure(error)).toBe(
      "YouTube 需要浏览器登录态。请先在本机浏览器登录 YouTube 后重试。",
    );
  });

  test("surfaces a readable youtube 403 download message", () => {
    const error = new Error("Command failed with exit code 1");
    Object.assign(error, {
      stderr:
        "ERROR: unable to download video data: HTTP Error 403: Forbidden",
    });

    expect(formatCommandFailure(error)).toBe(
      "YouTube 已通过浏览器 cookies 完成验证，但当前下载流仍被 403 拒绝。",
    );
  });

  test("surfaces a readable douyin fresh cookies message", () => {
    const error = new Error("Command failed with exit code 1");
    Object.assign(error, {
      stderr:
        "ERROR: [Douyin] 7647788277201669382: Fresh cookies (not necessarily logged in) are needed",
    });

    expect(formatCommandFailure(error)).toBe(
      "抖音需要新鲜浏览器 cookie。请先用本机 Chrome 打开一次这条抖音链接，再回到这里重试。",
    );
  });

  test("surfaces a readable douyin expired short link message", () => {
    const error = new Error("Command failed with exit code 1");
    Object.assign(error, {
      stderr: "ERROR: Unsupported URL: https://www.douyin.com/",
    });

    expect(formatCommandFailure(error)).toBe(
      "抖音短链没有解析到具体视频，可能链接已失效。请在浏览器里打开原视频，重新复制分享链接后再试。",
    );
  });
});

describe("short-video strategy failure classification", () => {
  test("maps kuaishou share validation redirects to needs_auth", () => {
    expect(
      kuaishouStrategy.classifyFailure({
        stage: "probe",
        stderr: "Kuaishou share link resolved to a login validation page.",
        stdout: "",
      }),
    ).toEqual({
      status: "needs_auth",
      reasonCode: "needs_auth",
      retryable: false,
      message: "快手分享链接当前需要登录或验证后才能继续提取。",
    });
  });

  test("maps kuaishou photo share targets to unsupported content", () => {
    expect(
      kuaishouStrategy.classifyFailure({
        stage: "probe",
        stderr: "Kuaishou share link resolved to unsupported photo content.",
        stdout: "",
      }),
    ).toEqual({
      status: "failed",
      reasonCode: "unsupported_content",
      retryable: false,
      message: "这条快手链接当前不是可提取的视频页面。",
    });
  });

  test("maps kuaishou photo share query targets to unsupported content", () => {
    expect(
      kuaishouStrategy.classifyFailure({
        stage: "probe",
        stderr:
          "ERROR: Unsupported URL: https://www.kuaishou.com/short-video/abc?shareResourceType=PHOTO_OTHER",
        stdout: "",
      }),
    ).toEqual({
      status: "failed",
      reasonCode: "unsupported_content",
      retryable: false,
      message: "这条快手链接当前不是可提取的视频页面。",
    });
  });

  test("maps xiaohongshu unsupported landing pages to unsupported content", () => {
    expect(
      xiaohongshuStrategy.classifyFailure({
        stage: "probe",
        stderr: "Xiaohongshu share link resolved to an unsupported landing page.",
        stdout: "",
      }),
    ).toEqual({
      status: "failed",
      reasonCode: "unsupported_content",
      retryable: false,
      message: "这条小红书链接当前不是可提取的视频页面。",
    });
  });

  test("maps xiaohongshu share validation redirects to needs_auth", () => {
    expect(
      xiaohongshuStrategy.classifyFailure({
        stage: "probe",
        stderr: "Xiaohongshu share link resolved to a login validation page.",
        stdout: "",
      }),
    ).toEqual({
      status: "needs_auth",
      reasonCode: "needs_auth",
      retryable: false,
      message: "小红书分享链接当前需要登录或验证后才能继续提取。",
    });
  });
});
