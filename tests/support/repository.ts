import type {
  CreateJobParams,
  CredentialProfileRecord,
  DownloadJobRecord,
  JobEventRecord,
  PlatformCapabilityRecord,
  UsageLedgerRecord,
  VideoAssetRecord,
} from "@/lib/types";
import type { JobRepository, RepositoryContext } from "@/lib/jobs/repository";

type Seed = {
  assets?: VideoAssetRecord[];
  jobs?: DownloadJobRecord[];
  events?: JobEventRecord[];
  capabilities?: PlatformCapabilityRecord[];
  credentials?: CredentialProfileRecord[];
  usage?: UsageLedgerRecord[];
};

export function createMockContext(
  overrides: Partial<RepositoryContext> = {},
): RepositoryContext {
  return {
    now: () => new Date("2026-04-14T08:00:00.000Z"),
    requestId: "req_1",
    user: {
      id: "user_1",
      email: "demo@example.com",
      role: "member",
    },
    quota: {
      maxDailyJobs: 10,
      maxStorageBytes: 2_000_000_000,
      maxFileSizeBytes: 750_000_000,
    },
    ...overrides,
  };
}

export function buildInMemoryRepository(seed: Seed = {}): JobRepository {
  const assets = [...(seed.assets ?? [])];
  const jobs = [...(seed.jobs ?? [])];
  const events = [...(seed.events ?? [])];
  const credentials = [...(seed.credentials ?? [])];

  return {
    async getDailyUsage(userId, day) {
      const dayStart = new Date(day);
      dayStart.setUTCHours(0, 0, 0, 0);

      return jobs.filter((job) => {
        return (
          job.ownerUserId === userId &&
          new Date(job.createdAt).getTime() >= dayStart.getTime()
        );
      }).length;
    },

    async getTotalStorageUsage(userId) {
      return assets
        .filter((asset) => asset.ownerUserId === userId)
        .reduce((sum, asset) => sum + asset.fileSizeBytes, 0);
    },

    async getPlatformCapability(platform) {
      const capability =
        seed.capabilities?.find((entry) => entry.platform === platform) ?? null;
      return capability;
    },

    async listPlatformCapabilities() {
      return seed.capabilities ?? [];
    },

    async findAssetByNormalizedUrl(normalizedUrl) {
      return assets.find((asset) => asset.normalizedUrl === normalizedUrl) ?? null;
    },

    async getAssetById(assetId) {
      return assets.find((asset) => asset.id === assetId) ?? null;
    },

    async createJob(params: CreateJobParams) {
      const job: DownloadJobRecord = {
        id: `job_${jobs.length + 1}`,
        ownerUserId: params.ownerUserId,
        platform: params.platform,
        platformSupport: params.platformSupport,
        sourceUrl: params.sourceUrl,
        normalizedUrl: params.normalizedUrl,
        sourceFingerprint: params.sourceFingerprint,
        credentialProfileId: params.credentialProfileId ?? null,
        status: params.status,
        failureReasonCode: null,
        failureMessage: null,
        progressPercent: params.status === "completed" ? 100 : 0,
        createdAt: params.createdAt,
        updatedAt: params.createdAt,
      };

      jobs.push(job);
      return job;
    },

    async getJobById(jobId) {
      return jobs.find((job) => job.id === jobId) ?? null;
    },

    async listRecentJobs(ownerUserId, limit) {
      return jobs
        .filter((job) => job.ownerUserId === ownerUserId)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
        .slice(0, limit);
    },

    async listJobEvents(jobId) {
      return events
        .filter((event) => event.jobId === jobId)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    },

    async appendJobEvent(jobId, type, message, createdAt) {
      events.push({
        id: `event_${events.length + 1}`,
        jobId,
        type,
        message,
        createdAt,
      });
    },

    async listLibrary(ownerUserId) {
      return assets.filter((asset) => asset.ownerUserId === ownerUserId);
    },

    async createCredentialProfile(ownerUserId, input, sealedSecret, createdAt) {
      const profile: CredentialProfileRecord = {
        id: `cred_${credentials.length + 1}`,
        ownerUserId,
        label: input.label,
        platform: input.platform,
        ciphertext: sealedSecret.ciphertext,
        iv: sealedSecret.iv,
        authTag: sealedSecret.authTag,
        expiresAt: input.expiresAt,
        createdAt,
        updatedAt: createdAt,
      };

      credentials.push(profile);
      return profile;
    },

    async listCredentialProfiles(ownerUserId) {
      return credentials.filter((record) => record.ownerUserId === ownerUserId);
    },

    async getCredentialProfileById(ownerUserId, id) {
      return (
        credentials.find(
          (record) => record.ownerUserId === ownerUserId && record.id === id,
        ) ?? null
      );
    },

    async getDefaultCredentialProfile(ownerUserId, platform) {
      return (
        credentials
          .filter(
            (record) =>
              record.ownerUserId === ownerUserId && record.platform === platform,
          )
          .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0] ??
        null
      );
    },

    async createInvite(createdByUserId, params, createdAt) {
      return {
        id: "invite_1",
        code: "DEMO1234",
        createdByUserId,
        email: params.email,
        maxUses: params.maxUses,
        usesCount: 0,
        expiresAt: params.expiresAt,
        createdAt,
      };
    },

    async listInvites() {
      return [];
    },
  };
}
