import { beforeEach, describe, expect, test, vi } from "vitest";

const getCurrentUser = vi.fn();
const createJobForUser = vi.fn();
const getJobDetailForUser = vi.fn();
const createDemoExtractionForUser = vi.fn();
const resolveAppMode = vi.fn();
const getHostedSetupErrorMessage = vi.fn(
  () => "当前 Vercel 部署未接入数据库、存储和外部 worker，不能在线直接提取。",
);

vi.mock("@/lib/auth", () => ({
  getCurrentUser,
}));

vi.mock("@/lib/app-service", () => ({
  createJobForUser,
  getJobDetailForUser,
}));

vi.mock("@/lib/demo-extract", () => ({
  createDemoExtractionForUser,
}));

vi.mock("@/lib/runtime-mode", () => ({
  resolveAppMode,
  getHostedSetupErrorMessage,
}));

vi.mock("@/lib/env", () => ({
  env: {
    isDatabaseConfigured: false,
  },
}));

describe("POST /api/jobs", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    getCurrentUser.mockResolvedValue({
      id: "demo-user",
      email: "demo@video-extractor.local",
      role: "member",
    });
  });

  test("returns a configuration error on hosted deployments without a backend", async () => {
    resolveAppMode.mockReturnValue("setup");
    const { POST } = await import("@/app/api/jobs/route");

    const response = await POST(
      new Request("http://localhost:3000/api/jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sourceUrl: "https://v.douyin.com/demo/",
          consentConfirmed: true,
        }),
      }),
    );

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: "当前 Vercel 部署未接入数据库、存储和外部 worker，不能在线直接提取。",
    });
    expect(createDemoExtractionForUser).not.toHaveBeenCalled();
    expect(createJobForUser).not.toHaveBeenCalled();
  });
});

describe("GET /api/jobs/[id]", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    getCurrentUser.mockResolvedValue({
      id: "demo-user",
      email: "demo@video-extractor.local",
      role: "member",
    });
  });

  test("returns both the job and its event history", async () => {
    const job = {
      id: "job_1",
      ownerUserId: "demo-user",
      platform: "douyin",
      platformSupport: "supported_public",
      sourceUrl: "https://v.douyin.com/demo/",
      normalizedUrl: "https://v.douyin.com/demo",
      sourceFingerprint: "douyin:demo",
      credentialProfileId: null,
      status: "downloading",
      failureReasonCode: null,
      failureMessage: null,
      progressPercent: 68,
      createdAt: "2026-04-15T00:00:00.000Z",
      updatedAt: "2026-04-15T00:03:00.000Z",
    };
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
        message: "开始下载",
        createdAt: "2026-04-15T00:02:00.000Z",
      },
    ];
    getJobDetailForUser.mockResolvedValue({
      job,
      events,
    });

    const { GET } = await import("@/app/api/jobs/[id]/route");
    const response = await GET(new Request("http://localhost:3000/api/jobs/job_1"), {
      params: Promise.resolve({ id: "job_1" }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ job, events });
    expect(getJobDetailForUser).toHaveBeenCalledWith(
      expect.objectContaining({ id: "demo-user" }),
      "job_1",
    );
  });
});
