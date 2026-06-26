import { describe, expect, test, vi } from "vitest";

import {
  createDemoExtractionForUser,
  resolveDemoExtractionFilePath,
} from "@/lib/demo-extract";

describe("createDemoExtractionForUser", () => {
  test("extracts a supported link and returns a download url", async () => {
    const extractVideo = vi.fn(async () => ({
      filePath: "/workspace/tmp/demo-extracts/extract_123/browser-fallback.mp4",
      fileSizeBytes: 2370617,
      title: "抖音示例",
      plan: {
        kind: "direct" as const,
        title: "抖音示例",
        mediaUrl: "https://example.com/video.mp4",
        extension: "mp4" as const,
      },
    }));
    const transcribeVideo = vi.fn(async () => ({
      status: "completed" as const,
      text: "这天气挺好",
      filePath: "/workspace/tmp/demo-extracts/extract_123/browser-fallback.txt",
    }));

    const result = await createDemoExtractionForUser(
      {
        sourceUrl: "https://v.douyin.com/0e_GX8uBtwM/",
        consentConfirmed: true,
      },
      {
        makeId: () => "extract_123",
        baseOutputDir: "/workspace/tmp/demo-extracts",
        extractVideo,
        transcribeVideo,
      },
    );

    expect(extractVideo).toHaveBeenCalledWith({
      outputDir: "/workspace/tmp/demo-extracts/extract_123",
      platform: "douyin",
      sourceUrl: "https://v.douyin.com/0e_GX8uBtwM/",
    });
    expect(transcribeVideo).toHaveBeenCalledWith({
      videoPath: "/workspace/tmp/demo-extracts/extract_123/browser-fallback.mp4",
      outputDir: "/workspace/tmp/demo-extracts/extract_123",
    });
    expect(result).toEqual({
      extraction: {
        downloadUrl: "/api/demo-download?path=extract_123%2Fbrowser-fallback.mp4",
        fileName: "browser-fallback.mp4",
        fileSizeBytes: 2370617,
        normalizedUrl: "https://v.douyin.com/0e_GX8uBtwM",
        platform: "douyin",
        relativePath: "extract_123/browser-fallback.mp4",
        transcript: {
          status: "completed",
          text: "这天气挺好",
        },
        title: "抖音示例",
      },
    });
  });

  test("rejects when legal consent is not confirmed", async () => {
    await expect(
      createDemoExtractionForUser({
        sourceUrl: "https://v.douyin.com/0e_GX8uBtwM/",
        consentConfirmed: false,
      }),
    ).rejects.toThrow("必须确认你拥有合法下载或保存权限");
  });

  test("extracts a playable URL from pasted share text before calling the worker", async () => {
    const extractVideo = vi.fn(async () => ({
      filePath: "/workspace/tmp/demo-extracts/extract_123/browser-fallback.mp4",
      fileSizeBytes: 2370617,
      title: "抖音示例",
      plan: {
        kind: "direct" as const,
        title: "抖音示例",
        mediaUrl: "https://example.com/video.mp4",
        extension: "mp4" as const,
      },
    }));
    const transcribeVideo = vi.fn(async () => ({
      status: "skipped" as const,
      reason: "本机未安装 Whisper。",
      text: "未生成文稿",
    }));

    await createDemoExtractionForUser(
      {
        sourceUrl:
          "0.02 GIv:/ k@c.aN 01/28 # 生活服务热点中心 https://v.douyin.com/0e_GX8uBtwM/ 复制此链接，打开Dou音搜索，直接观看视频！",
        consentConfirmed: true,
      },
      {
        makeId: () => "extract_123",
        baseOutputDir: "/workspace/tmp/demo-extracts",
        extractVideo,
        transcribeVideo,
      },
    );

    expect(extractVideo).toHaveBeenCalledWith({
      outputDir: "/workspace/tmp/demo-extracts/extract_123",
      platform: "douyin",
      sourceUrl: "https://v.douyin.com/0e_GX8uBtwM/",
    });
  });
});

describe("resolveDemoExtractionFilePath", () => {
  test("rejects path traversal outside the demo extraction directory", () => {
    expect(() =>
      resolveDemoExtractionFilePath("../secrets.txt", "/workspace/tmp/demo-extracts"),
    ).toThrow("Invalid demo extraction path.");
  });
});
