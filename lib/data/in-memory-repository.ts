import type {
  CreateCredentialProfileInput,
  CreateJobParams,
  CredentialProfileRecord,
  DownloadJobRecord,
  InviteRecord,
  JobEventRecord,
  Platform,
  PlatformCapabilityRecord,
  VideoAssetRecord,
} from "@/lib/types";
import type { JobRepository } from "@/lib/jobs/repository";
import { getDemoStore } from "@/lib/data/demo-store";
import { platformCapabilities } from "@/lib/platforms";

function createId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createInMemoryRepository(): JobRepository {
  const store = getDemoStore();

  return {
    async getDailyUsage(userId, day) {
      const dayStart = new Date(day);
      dayStart.setUTCHours(0, 0, 0, 0);

      return store.jobs.filter((job) => {
        return (
          job.ownerUserId === userId &&
          new Date(job.createdAt).getTime() >= dayStart.getTime()
        );
      }).length;
    },

    async getTotalStorageUsage(userId) {
      return store.assets
        .filter((asset) => asset.ownerUserId === userId)
        .reduce((sum, asset) => sum + asset.fileSizeBytes, 0);
    },

    async getPlatformCapability(platform) {
      return (
        store.platformCapabilities.find((entry) => entry.platform === platform) ??
        (platform !== "unsupported" ? platformCapabilities[platform] : null)
      );
    },

    async listPlatformCapabilities() {
      return [...store.platformCapabilities];
    },

    async findAssetByNormalizedUrl(normalizedUrl) {
      return store.assets.find((asset) => asset.normalizedUrl === normalizedUrl) ?? null;
    },

    async getAssetById(assetId) {
      return store.assets.find((asset) => asset.id === assetId) ?? null;
    },

    async createJob(params: CreateJobParams) {
      const job: DownloadJobRecord = {
        id: createId("job"),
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

      store.jobs.unshift(job);
      return job;
    },

    async getJobById(jobId) {
      return store.jobs.find((job) => job.id === jobId) ?? null;
    },

    async listRecentJobs(ownerUserId, limit) {
      return store.jobs
        .filter((job) => job.ownerUserId === ownerUserId)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
        .slice(0, limit);
    },

    async listJobEvents(jobId) {
      return store.events
        .filter((event) => event.jobId === jobId)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    },

    async appendJobEvent(jobId, type, message, createdAt) {
      const event: JobEventRecord = {
        id: createId("event"),
        jobId,
        type,
        message,
        createdAt,
      };

      store.events.unshift(event);
    },

    async listLibrary(ownerUserId) {
      return store.assets.filter((asset) => asset.ownerUserId === ownerUserId);
    },

    async createCredentialProfile(ownerUserId, input, sealedSecret, createdAt) {
      const record: CredentialProfileRecord = {
        id: createId("cred"),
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
      store.credentials.unshift(record);
      return record;
    },

    async listCredentialProfiles(ownerUserId) {
      return store.credentials.filter((record) => record.ownerUserId === ownerUserId);
    },

    async getCredentialProfileById(ownerUserId, id) {
      return (
        store.credentials.find(
          (record) => record.ownerUserId === ownerUserId && record.id === id,
        ) ?? null
      );
    },

    async getDefaultCredentialProfile(ownerUserId, platform) {
      return (
        store.credentials
          .filter(
            (record) =>
              record.ownerUserId === ownerUserId && record.platform === platform,
          )
          .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0] ??
        null
      );
    },

    async createInvite(createdByUserId, params, createdAt) {
      const invite: InviteRecord = {
        id: createId("invite"),
        code: Math.random().toString(36).slice(2, 10).toUpperCase(),
        createdByUserId,
        email: params.email,
        maxUses: params.maxUses,
        usesCount: 0,
        expiresAt: params.expiresAt,
        createdAt,
      };
      store.invites.unshift(invite);
      return invite;
    },

    async listInvites(limit) {
      return store.invites.slice(0, limit);
    },
  };
}
