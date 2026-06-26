import { describe, expect, test, vi } from "vitest";

import { classifyProbeFailure, classifyWorkerFailure } from "@/worker/src/classify";
import { extractVideoToLocal } from "@/worker/src/extract-video";
import { encryptCredentialSecret } from "@/lib/credentials";

describe("worker failure classification", () => {
  test("marks instagram login walls as needs_auth", () => {
    const failure = classifyProbeFailure({
      platform: "instagram",
      stderr:
        "ERROR: [Instagram] abc123: Requested content is not available, rate-limit reached or login required.",
      stdout: "",
    });

    expect(failure.status).toBe("needs_auth");
  });

  test("marks xiaohongshu captcha blocks as captcha_blocked", () => {
    const failure = classifyWorkerFailure({
      platform: "xiaohongshu",
      stderr: "ERROR: verification required by captcha challenge",
      stdout: "",
    });

    expect(failure.reasonCode).toBe("captcha_blocked");
  });

  test("marks unsupported extractors without retry", () => {
    const failure = classifyProbeFailure({
      platform: "unsupported",
      stderr: "ERROR: Unsupported URL: https://example.com/video/123",
      stdout: "",
    });

    expect(failure.retryable).toBe(false);
  });
});

describe("platform strategy extraction", () => {
  test("passes the resolved strategy through to the extraction dependencies", async () => {
    const strategy = {
      platform: "youtube",
      probe: vi.fn(async () => ({
        title: "Strategy-owned title",
      })),
      classifyFailure: vi.fn(),
      getYtDlpExtraArgs: vi.fn(async () => []),
    };
    const buildPlan = vi.fn(async (_job, receivedStrategy) => {
      await receivedStrategy?.probe({
        sourceUrl: "https://www.youtube.com/watch?v=test",
      });

      return {
        kind: "yt-dlp" as const,
        title: "Strategy-owned title",
      };
    });
    const downloadWithPlan = vi.fn(async () => "/tmp/strategy-owned.mp4");
    const statFile = vi.fn(async () => ({
      size: 2048,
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
      strategy as never,
    );

    expect(buildPlan).toHaveBeenCalledWith(
      {
        platform: "youtube",
        sourceUrl: "https://www.youtube.com/watch?v=test",
      },
      strategy,
    );
    expect(strategy.probe).toHaveBeenCalledWith({
      sourceUrl: "https://www.youtube.com/watch?v=test",
    });
    expect(result.title).toBe("Strategy-owned title");
  });
});

describe("worker module integration", () => {
  test("is import-safe and does not auto-start the worker loop", async () => {
    vi.resetModules();
    const poolConstructor = vi.fn(() => ({
      query: vi.fn(),
    }));

    vi.doMock("pg", () => ({
      Pool: poolConstructor,
    }));

    const workerModule = await import("@/worker/src/index");

    expect(workerModule.createJobProcessor).toBeTypeOf("function");
    expect(poolConstructor).not.toHaveBeenCalled();
  });

  test("passes the looked-up strategy into extraction and respects explicit probe-stage failures", async () => {
    vi.resetModules();
    const workerModule = await import("@/worker/src/index");
    const pool = {
      query: vi.fn(async () => ({
        rows: [],
      })),
    };
    const extractVideo = vi.fn(async (_input, _deps, strategy) => {
      expect(strategy).toMatchObject({
        platform: "youtube",
      });
      expect(strategy?.probe).toBeTypeOf("function");
      expect(strategy?.getYtDlpExtraArgs).toBeTypeOf("function");
      expect(strategy?.classifyFailure).toBeTypeOf("function");

      throw Object.assign(new Error("captcha challenge during probe"), {
        stage: "probe",
        stderr: "captcha challenge during probe",
        stdout: "",
      });
    });
    const processJob = workerModule.createJobProcessor({
      extractVideoToLocal: extractVideo,
      uploadVideoAsset: vi.fn(),
    });

    await processJob(pool as never, {
      id: "job-1",
      owner_user_id: "user-1",
      platform: "youtube",
      source_url: "https://www.youtube.com/watch?v=test",
      normalized_url: "https://www.youtube.com/watch?v=test",
      source_fingerprint: "youtube:test",
      status: "queued",
    });

    expect(extractVideo).toHaveBeenCalledOnce();
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining("failure_reason_code"),
      ["job-1", "failed", "probe_failed", "captcha challenge during probe"],
    );
  });

  test("loads, materializes, forwards, and cleans up a credential file for queued jobs", async () => {
    vi.resetModules();
    const workerModule = await import("@/worker/src/index");
    const cleanup = vi.fn(async () => undefined);
    const materializeCookieFile = vi.fn(async () => ({
      filePath: "/tmp/job-cred/cookies.txt",
      cleanup,
    }));
    const decryptCredentialSecret = vi.fn(() => "cookie=abc123");
    const getCredentialProfileById = vi.fn(async () => ({
      id: "cred_1",
      ownerUserId: "user-1",
      label: "YouTube",
      platform: "youtube",
      ...encryptCredentialSecret("cookie=abc123", "12345678901234567890123456789012"),
      expiresAt: null,
      createdAt: "2026-04-12T00:00:00.000Z",
      updatedAt: "2026-04-12T00:00:00.000Z",
    }));
    const pool = {
      query: vi.fn(async () => ({
        rows: [],
      })),
    };
    const extractVideo = vi.fn(async (input) => {
      expect(input.credentialFilePath).toBe("/tmp/job-cred/cookies.txt");
      return {
        filePath: "/tmp/strategy-owned.mp4",
        fileSizeBytes: 2048,
        title: "Credential-backed title",
        plan: {
          kind: "yt-dlp" as const,
          title: "Credential-backed title",
        },
      };
    });
    const uploadVideoAsset = vi.fn(async () => ({
      objectKey: "videos/user-1/cred.mp4",
    }));
    const processJob = workerModule.createJobProcessor({
      extractVideoToLocal: extractVideo,
      uploadVideoAsset,
      materializeCookieFile,
      decryptCredentialSecret,
      getCredentialProfileById,
    });

    await processJob(pool as never, {
      id: "job-cred",
      owner_user_id: "user-1",
      platform: "youtube",
      source_url: "https://www.youtube.com/watch?v=test",
      normalized_url: "https://www.youtube.com/watch?v=test",
      source_fingerprint: "youtube:test",
      credential_profile_id: "cred_1",
      status: "queued",
    });

    expect(getCredentialProfileById).toHaveBeenCalledWith(pool, "user-1", "cred_1");
    expect(decryptCredentialSecret).toHaveBeenCalledWith(
      expect.objectContaining({
        ciphertext: expect.any(String),
        iv: expect.any(String),
        authTag: expect.any(String),
      }),
      "12345678901234567890123456789012",
    );
    expect(materializeCookieFile).toHaveBeenCalledWith("youtube", "cookie=abc123");
    expect(cleanup).toHaveBeenCalledOnce();
  });
});
