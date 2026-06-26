import { createJob } from "@/lib/jobs/service";
import { getDemoStore } from "@/lib/data/demo-store";
import { createInMemoryRepository } from "@/lib/data/in-memory-repository";
import {
  buildInMemoryRepository,
  createMockContext,
} from "@/tests/support/repository";

describe("createJob", () => {
  test("creates a queued job for a supported public link", async () => {
    const repository = buildInMemoryRepository();
    const context = createMockContext();

    const result = await createJob(
      {
        sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        consentConfirmed: true,
      },
      repository,
      context,
    );

    expect(result.job.status).toBe("queued");
    expect(result.job.platform).toBe("youtube");
    expect(result.asset).toBeNull();
    expect(result.job.normalizedUrl).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  });

  test("reuses an existing asset instead of duplicating download work", async () => {
    const repository = buildInMemoryRepository({
      assets: [
        {
          id: "asset_1",
          ownerUserId: "user_1",
          platform: "reddit",
          sourceUrl: "https://www.reddit.com/r/videos/comments/abc123/demo/",
          normalizedUrl: "https://www.reddit.com/r/videos/comments/abc123/demo/",
          title: "Cached Reddit Clip",
          objectKey: "videos/asset_1.mp4",
          contentType: "video/mp4",
          fileSizeBytes: 1234,
          sourceFingerprint: "reddit:abc123",
          createdAt: "2026-04-14T00:00:00.000Z",
          updatedAt: "2026-04-14T00:00:00.000Z",
        },
      ],
    });
    const context = createMockContext();

    const result = await createJob(
      {
        sourceUrl: "https://www.reddit.com/r/videos/comments/abc123/demo/",
        consentConfirmed: true,
      },
      repository,
      context,
    );

    expect(result.asset?.id).toBe("asset_1");
    expect(result.job.status).toBe("completed");
  });

  test("routes instagram public posts through auth-optional support", async () => {
    const repository = buildInMemoryRepository();
    const context = createMockContext();

    const result = await createJob(
      {
        sourceUrl: "https://www.instagram.com/reel/Cx12345/",
        consentConfirmed: true,
      },
      repository,
      context,
    );

    expect(result.job.platform).toBe("instagram");
    expect(result.job.platformSupport).toBe("supported_auth_optional");
  });

  test("extracts the first URL from a shared-text paste", async () => {
    const repository = buildInMemoryRepository();
    const context = createMockContext();

    const result = await createJob(
      {
        sourceUrl:
          "0.02 GIv:/ k@c.aN 01/28 # 生活服务热点中心 https://v.douyin.com/0e_GX8uBtwM/ 复制此链接，打开Dou音搜索，直接观看视频！",
        consentConfirmed: true,
      },
      repository,
      context,
    );

    expect(result.job.platform).toBe("douyin");
    expect(result.job.sourceUrl).toBe("https://v.douyin.com/0e_GX8uBtwM/");
    expect(result.job.normalizedUrl).toBe("https://v.douyin.com/0e_GX8uBtwM");
  });

  test("rejects requests when the user does not confirm legal consent", async () => {
    const repository = buildInMemoryRepository();
    const context = createMockContext();

    await expect(
      createJob(
        {
          sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          consentConfirmed: false,
        },
        repository,
        context,
      ),
    ).rejects.toThrow("必须确认你拥有合法下载或保存权限");
  });

  test("resolves the default credential profile onto a created job when none is provided", async () => {
    const repository = buildInMemoryRepository({
      credentials: [
        {
          id: "cred_old",
          ownerUserId: "user_1",
          label: "Older YouTube Session",
          platform: "youtube",
          ciphertext: "old",
          iv: "old-iv",
          authTag: "old-tag",
          expiresAt: null,
          createdAt: "2026-04-10T00:00:00.000Z",
          updatedAt: "2026-04-10T00:00:00.000Z",
        },
        {
          id: "cred_other_platform",
          ownerUserId: "user_1",
          label: "Instagram Session",
          platform: "instagram",
          ciphertext: "ig",
          iv: "ig-iv",
          authTag: "ig-tag",
          expiresAt: null,
          createdAt: "2026-04-11T00:00:00.000Z",
          updatedAt: "2026-04-11T00:00:00.000Z",
        },
        {
          id: "cred_latest",
          ownerUserId: "user_1",
          label: "Latest YouTube Session",
          platform: "youtube",
          ciphertext: "latest",
          iv: "latest-iv",
          authTag: "latest-tag",
          expiresAt: null,
          createdAt: "2026-04-12T00:00:00.000Z",
          updatedAt: "2026-04-12T00:00:00.000Z",
        },
        {
          id: "cred_other_user",
          ownerUserId: "user_2",
          label: "Other User Session",
          platform: "youtube",
          ciphertext: "other",
          iv: "other-iv",
          authTag: "other-tag",
          expiresAt: null,
          createdAt: "2026-04-13T00:00:00.000Z",
          updatedAt: "2026-04-13T00:00:00.000Z",
        },
      ],
    });

    const result = await createJob(
      {
        sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        consentConfirmed: true,
      },
      repository,
      createMockContext(),
    );

    expect(result.job.credentialProfileId).toBe("cred_latest");
  });

  test("resolves an explicit credential profile id owner-scoped before persisting the job", async () => {
    const repository = buildInMemoryRepository({
      credentials: [
        {
          id: "cred_owned",
          ownerUserId: "user_1",
          label: "Owned Session",
          platform: "youtube",
          ciphertext: "owned",
          iv: "owned-iv",
          authTag: "owned-tag",
          expiresAt: null,
          createdAt: "2026-04-12T00:00:00.000Z",
          updatedAt: "2026-04-12T00:00:00.000Z",
        },
        {
          id: "cred_other_user",
          ownerUserId: "user_2",
          label: "Other User Session",
          platform: "youtube",
          ciphertext: "other",
          iv: "other-iv",
          authTag: "other-tag",
          expiresAt: null,
          createdAt: "2026-04-13T00:00:00.000Z",
          updatedAt: "2026-04-13T00:00:00.000Z",
        },
      ],
    });

    const explicitResult = await createJob(
      {
        sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        consentConfirmed: true,
        credentialProfileId: "cred_owned",
      },
      repository,
      createMockContext(),
    );

    const foreignResult = await createJob(
      {
        sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=2",
        consentConfirmed: true,
        credentialProfileId: "cred_other_user",
      },
      repository,
      createMockContext(),
    );

    expect(explicitResult.job.credentialProfileId).toBe("cred_owned");
    expect(foreignResult.job.credentialProfileId).toBeNull();
  });

  test("rejects an explicit credential profile when its platform does not match the detected platform", async () => {
    const repository = buildInMemoryRepository({
      credentials: [
        {
          id: "cred_instagram",
          ownerUserId: "user_1",
          label: "Instagram Session",
          platform: "instagram",
          ciphertext: "ig",
          iv: "ig-iv",
          authTag: "ig-tag",
          expiresAt: null,
          createdAt: "2026-04-12T00:00:00.000Z",
          updatedAt: "2026-04-12T00:00:00.000Z",
        },
      ],
    });

    await expect(
      createJob(
        {
          sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          consentConfirmed: true,
          credentialProfileId: "cred_instagram",
        },
        repository,
        createMockContext(),
      ),
    ).rejects.toThrow("所选凭据与当前平台不匹配");
  });
});

describe("repository daily usage", () => {
  test("test helper repository counts jobs from the provided day boundary", async () => {
    const repository = buildInMemoryRepository({
      jobs: [
        {
          id: "job_prev_day",
          ownerUserId: "user_1",
          platform: "youtube",
          platformSupport: "supported_public",
          sourceUrl: "https://www.youtube.com/watch?v=prev",
          normalizedUrl: "https://www.youtube.com/watch?v=prev",
          sourceFingerprint: "youtube:prev",
          credentialProfileId: null,
          status: "completed",
          failureReasonCode: null,
          failureMessage: null,
          progressPercent: 100,
          createdAt: "2026-04-13T23:59:59.000Z",
          updatedAt: "2026-04-13T23:59:59.000Z",
        },
        {
          id: "job_current_day",
          ownerUserId: "user_1",
          platform: "youtube",
          platformSupport: "supported_public",
          sourceUrl: "https://www.youtube.com/watch?v=current",
          normalizedUrl: "https://www.youtube.com/watch?v=current",
          sourceFingerprint: "youtube:current",
          credentialProfileId: null,
          status: "queued",
          failureReasonCode: null,
          failureMessage: null,
          progressPercent: 0,
          createdAt: "2026-04-14T00:00:00.000Z",
          updatedAt: "2026-04-14T00:00:00.000Z",
        },
      ],
    });

    await expect(
      repository.getDailyUsage("user_1", new Date("2026-04-14T08:00:00.000Z")),
    ).resolves.toBe(1);
  });

  test("production in-memory repository counts jobs from the provided day boundary", async () => {
    const store = getDemoStore();
    const originalJobs = [...store.jobs];
    store.jobs = [
      {
        id: "job_prev_day",
        ownerUserId: "user_1",
        platform: "youtube",
        platformSupport: "supported_public",
        sourceUrl: "https://www.youtube.com/watch?v=prev",
        normalizedUrl: "https://www.youtube.com/watch?v=prev",
        sourceFingerprint: "youtube:prev",
        credentialProfileId: null,
        status: "completed",
        failureReasonCode: null,
        failureMessage: null,
        progressPercent: 100,
        createdAt: "2026-04-13T23:59:59.000Z",
        updatedAt: "2026-04-13T23:59:59.000Z",
      },
      {
        id: "job_current_day",
        ownerUserId: "user_1",
        platform: "youtube",
        platformSupport: "supported_public",
        sourceUrl: "https://www.youtube.com/watch?v=current",
        normalizedUrl: "https://www.youtube.com/watch?v=current",
        sourceFingerprint: "youtube:current",
        credentialProfileId: null,
        status: "queued",
        failureReasonCode: null,
        failureMessage: null,
        progressPercent: 0,
        createdAt: "2026-04-14T00:00:00.000Z",
        updatedAt: "2026-04-14T00:00:00.000Z",
      },
    ];

    try {
      const repository = createInMemoryRepository();

      await expect(
        repository.getDailyUsage("user_1", new Date("2026-04-14T08:00:00.000Z")),
      ).resolves.toBe(1);
    } finally {
      store.jobs = originalJobs;
    }
  });
});
