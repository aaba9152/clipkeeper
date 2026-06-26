import { existsSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type { AppUser, DownloadJobRecord, JobEventRecord } from "@/lib/types";

const getRepository = vi.fn();

vi.mock("@/lib/data/repository", () => ({
  getRepository,
}));

const user: AppUser = {
  id: "user_1",
  email: "demo@example.com",
  role: "member",
};

const job: DownloadJobRecord = {
  id: "job_1",
  ownerUserId: "user_1",
  platform: "youtube",
  platformSupport: "supported_public",
  sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  normalizedUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  sourceFingerprint: "youtube:dQw4w9WgXcQ",
  credentialProfileId: null,
  status: "downloading",
  failureReasonCode: null,
  failureMessage: null,
  progressPercent: 42,
  createdAt: "2026-04-15T00:00:00.000Z",
  updatedAt: "2026-04-15T00:02:00.000Z",
};

const events: JobEventRecord[] = [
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
    message: "开始探测媒体信息",
    createdAt: "2026-04-15T00:01:00.000Z",
  },
];

describe("getJobDetailForUser", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  test("returns the owned job together with its recorded events", async () => {
    const repository = {
      getJobById: vi.fn().mockResolvedValue(job),
      listJobEvents: vi.fn().mockResolvedValue(events),
    };
    getRepository.mockReturnValue(repository);

    const appService = await import("@/lib/app-service");

    expect(appService.getJobDetailForUser).toBeTypeOf("function");
    if (!appService.getJobDetailForUser) {
      return;
    }

    await expect(appService.getJobDetailForUser(user, "job_1")).resolves.toEqual({
      job,
      events,
    });
    expect(repository.listJobEvents).toHaveBeenCalledWith("job_1");
  });
});

describe("JobEventsList", () => {
  test("renders a minimal recorded event timeline", async () => {
    expect(existsSync("components/job-events-list.tsx")).toBe(true);

    const { JobEventsList } = await import("@/components/job-events-list");
    const markup = renderToStaticMarkup(
      createElement(JobEventsList, {
        events,
      }),
    );

    expect(markup).toContain("事件记录");
    expect(markup).toContain("任务已创建");
    expect(markup).toContain("开始探测媒体信息");
  });
});
