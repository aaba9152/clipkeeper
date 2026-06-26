import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

import { AppShell } from "@/components/app-shell";
import { JobSubmitForm } from "@/components/job-submit-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({
    id: "demo-user",
    email: "demo@video-extractor.local",
    isAdmin: false,
  })),
}));

vi.mock("@/lib/app-service", () => ({
  getDashboardData: vi.fn(async () => ({
    mode: "demo",
    jobs: [],
    library: [
      {
        id: "asset-1",
        ownerUserId: "demo-user",
        platform: "douyin",
        sourceUrl: "https://v.douyin.com/demo",
        normalizedUrl: "https://v.douyin.com/demo",
        title: "路边的小野花 - 抖音",
        objectKey: "demo/flower.mp4",
        contentType: "video/mp4",
        fileSizeBytes: 2370617,
        sourceFingerprint: "demo-fingerprint",
        createdAt: "2026-04-15T00:00:00.000Z",
        updatedAt: "2026-04-15T00:00:00.000Z",
      },
    ],
    credentials: [],
    capabilities: [],
  })),
}));

describe("AppShell", () => {
  test("renders no top bar at all", () => {
    const markup = renderToStaticMarkup(
      createElement(
        AppShell,
        {
          mode: "demo",
          userEmail: "demo@video-extractor.local",
        },
        createElement("div", null, "workspace"),
      ),
    );

    expect(markup).toContain("workspace");
    expect(markup).not.toContain("ClipKeeper");
    expect(markup).not.toContain("Demo");
    expect(markup).not.toContain("demo@video-extractor.local");
    expect(markup).not.toContain("app-topbar");
  });
});

describe("JobSubmitForm", () => {
  test("keeps the intake surface nearly text-free in demo mode", () => {
    const markup = renderToStaticMarkup(
      createElement(JobSubmitForm, { mode: "demo" }),
    );

    expect(markup).toContain("立即提取");
    expect(markup).toContain("视频文稿");
    expect(markup).toContain("安装字幕依赖");
    expect(markup).toContain("安装字幕依赖后，提取视频即可生成文稿。");
    expect(markup).not.toContain("0<!-- -->%");
    expect(markup).not.toContain("粘贴链接");
    expect(markup).not.toContain("分享文案、短链、标准链接都可以");
    expect(markup).not.toContain(">链接<");
  });

  test("shows a hosted setup warning instead of a live extraction action", () => {
    const markup = renderToStaticMarkup(
      createElement(JobSubmitForm, { mode: "setup" }),
    );

    expect(markup).toContain("需配置后端");
    expect(markup).toContain("线上版未接入提取后端");
    expect(markup).toContain("disabled");
  });

  test("renders a delivery-style completion block when extraction is ready", () => {
    const markup = renderToStaticMarkup(
      createElement(JobSubmitForm, {
        mode: "demo",
        initialResult: {
          downloadUrl: "/api/demo-download?path=test.mp4",
          fileName: "browser-fallback.mp4",
          fileSizeBytes: 2370617,
          normalizedUrl: "https://v.douyin.com/demo",
          platform: "douyin",
          relativePath: "demo/browser-fallback.mp4",
          transcript: {
            status: "completed",
            text: "遇到路边的小野花试试这样拍。",
          },
          title: "路边的小野花 - 抖音",
        },
      }),
    );

    expect(markup).toContain("已就绪");
    expect(markup).toContain("继续提取");
    expect(markup).toContain("下载 mp4");
    expect(markup).toContain("视频文稿");
    expect(markup).toContain("遇到路边的小野花试试这样拍。");
    expect(markup).not.toContain("链接已提取完成，可以直接下载或继续提取下一条。");
  });
});

describe("HomePage", () => {
  test("stacks extraction above the media library on one page", async () => {
    const { default: HomePage } = await import("@/app/page");
    const markup = renderToStaticMarkup(await HomePage());

    expect(markup).toContain("媒体库");
    expect(markup).toContain("路边的小野花 - 抖音");
    expect(markup).toContain("立即提取");
    expect(markup).not.toContain("贴链接，下载视频");
    expect(markup).not.toContain("任务队列");
    expect(markup).not.toContain("平台能力");
    expect(markup).not.toContain("系统状态");
    expect(markup).not.toContain("当前是 Demo 模式");
    expect(markup).not.toContain("支持分享文案、短链和标准链接。");
  });
});

describe("Typography", () => {
  test("uses a white OpenAI-style surface with a black primary action", () => {
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

    expect(css).toContain("--bg: #ffffff;");
    expect(css).toContain("background: #0d0d0d;");
    expect(css).toContain("border: 1px solid var(--line);");
    expect(css).not.toContain("#c35423");
    expect(css).not.toContain("#f4ede1");
    expect(css).not.toContain("radial-gradient(circle at top left");
    expect(css).not.toContain("font-size: clamp(2rem, 3.4vw, 2.7rem);");
    expect(css).not.toContain("font-size: clamp(2.2rem, 4vw, 3.4rem);");
  });
});
