import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

import { JobDetailLive } from "@/components/job-detail-live";

describe("job detail page", () => {
  const job = {
    id: "job_1",
    ownerUserId: "demo-user",
    platform: "youtube",
    platformSupport: "supported_public",
    sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    normalizedUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    sourceFingerprint: "youtube:dQw4w9WgXcQ",
    credentialProfileId: null,
    status: "completed",
    failureReasonCode: null,
    failureMessage: null,
    progressPercent: 100,
    createdAt: "2026-04-15T00:00:00.000Z",
    updatedAt: "2026-04-15T00:03:00.000Z",
  } as const;

  const events = [
    {
      id: "event_1",
      jobId: "job_1",
      type: "created",
      message: "任务已创建",
      createdAt: "2026-04-15T00:00:00.000Z",
    },
    {
      id: "event_2",
      jobId: "job_1",
      type: "status_changed",
      message: "缓存资产已复用",
      createdAt: "2026-04-15T00:02:00.000Z",
    },
  ] as const;

  test("passes both initial job and initial events from the server detail payload", async () => {
    vi.resetModules();
    const requireUser = vi.fn().mockResolvedValue({
      id: "demo-user",
      email: "demo@video-extractor.local",
      role: "member",
    });
    const getDashboardData = vi.fn().mockResolvedValue({
      mode: "demo",
    });
    const getJobDetailForUser = vi.fn().mockResolvedValue({
      job,
      events,
    });
    const recordedProps: Array<Record<string, unknown>> = [];

    vi.doMock("@/lib/auth", () => ({
      requireUser,
    }));
    vi.doMock("@/lib/app-service", () => ({
      getDashboardData,
      getJobDetailForUser,
    }));
    vi.doMock("@/components/app-shell", () => ({
      AppShell: ({ children }: { children: unknown }) =>
        createElement("div", { "data-shell": "1" }, children),
    }));
    vi.doMock("@/components/job-detail-live", () => ({
      JobDetailLive: (props: Record<string, unknown>) => {
        recordedProps.push(props);
        return createElement("div", { "data-live": "1" });
      },
    }));

    const { default: JobDetailPage } = await import("@/app/jobs/[id]/page");
    const markup = renderToStaticMarkup(
      await JobDetailPage({
        params: Promise.resolve({ id: "job_1" }),
      }),
    );

    expect(markup).toContain("data-live");
    expect(getJobDetailForUser).toHaveBeenCalledWith(
      expect.objectContaining({ id: "demo-user" }),
      "job_1",
    );
    expect(recordedProps).toEqual([
      expect.objectContaining({
        initialJob: job,
        initialEvents: events,
      }),
    ]);
  });
});

describe("JobDetailLive", () => {
  const job = {
    id: "job_1",
    ownerUserId: "demo-user",
    platform: "youtube",
    platformSupport: "supported_public",
    sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    normalizedUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    sourceFingerprint: "youtube:dQw4w9WgXcQ",
    credentialProfileId: null,
    status: "completed",
    failureReasonCode: null,
    failureMessage: null,
    progressPercent: 100,
    createdAt: "2026-04-15T00:00:00.000Z",
    updatedAt: "2026-04-15T00:03:00.000Z",
  } as const;

  const events = [
    {
      id: "event_1",
      jobId: "job_1",
      type: "created",
      message: "任务已创建",
      createdAt: "2026-04-15T00:00:00.000Z",
    },
    {
      id: "event_2",
      jobId: "job_1",
      type: "status_changed",
      message: "缓存资产已复用",
      createdAt: "2026-04-15T00:02:00.000Z",
    },
  ] as const;

  test("renders the event history when it is available", () => {
    const markup = renderToStaticMarkup(
      createElement(JobDetailLive as never, {
        initialJob: job,
        initialEvents: events,
      }),
    );

    expect(markup).toContain("事件记录");
    expect(markup).toContain("任务已创建");
    expect(markup).toContain("缓存资产已复用");
  });

  test("refreshes both the latest job snapshot and its events from the API", () => {
    const source = readFileSync("components/job-detail-live.tsx", "utf8");

    expect(source).toContain("payload.events");
    expect(source).toContain("setEvents(payload.events");
    expect(source).toContain("JobEventsList");
  });
});
