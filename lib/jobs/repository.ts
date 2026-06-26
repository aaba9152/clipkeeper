import type {
  CredentialSecretEnvelope,
  CreateCredentialProfileInput,
  CreateJobParams,
  DownloadJobRecord,
  InviteRecord,
  JobEventRecord,
  LibraryItem,
  Platform,
  PlatformCapabilityRecord,
  SupportedPlatform,
  VideoAssetRecord,
  AppUser,
  QuotaPolicy,
  CredentialProfileRecord,
} from "@/lib/types";

export type RepositoryContext = {
  now: () => Date;
  requestId: string;
  user: AppUser;
  quota: QuotaPolicy;
};

export interface JobRepository {
  getDailyUsage(userId: string, day: Date): Promise<number>;
  getTotalStorageUsage(userId: string): Promise<number>;
  getPlatformCapability(platform: Platform): Promise<PlatformCapabilityRecord | null>;
  listPlatformCapabilities(): Promise<PlatformCapabilityRecord[]>;
  findAssetByNormalizedUrl(normalizedUrl: string): Promise<VideoAssetRecord | null>;
  getAssetById(assetId: string): Promise<VideoAssetRecord | null>;
  createJob(params: CreateJobParams): Promise<DownloadJobRecord>;
  getJobById(jobId: string): Promise<DownloadJobRecord | null>;
  listRecentJobs(ownerUserId: string, limit: number): Promise<DownloadJobRecord[]>;
  listJobEvents(jobId: string): Promise<JobEventRecord[]>;
  appendJobEvent(
    jobId: string,
    type: "created" | "status_changed" | "error" | "asset_reused",
    message: string,
    createdAt: string,
  ): Promise<void>;
  listLibrary(ownerUserId: string): Promise<LibraryItem[]>;
  createCredentialProfile(
    ownerUserId: string,
    input: CreateCredentialProfileInput,
    sealedSecret: CredentialSecretEnvelope,
    createdAt: string,
  ): Promise<CredentialProfileRecord>;
  listCredentialProfiles(ownerUserId: string): Promise<CredentialProfileRecord[]>;
  getCredentialProfileById(
    ownerUserId: string,
    id: string,
  ): Promise<CredentialProfileRecord | null>;
  getDefaultCredentialProfile(
    ownerUserId: string,
    platform: SupportedPlatform,
  ): Promise<CredentialProfileRecord | null>;
  createInvite(
    createdByUserId: string,
    params: {
      email: string | null;
      maxUses: number;
      expiresAt: string | null;
    },
    createdAt: string,
  ): Promise<InviteRecord>;
  listInvites(limit: number): Promise<InviteRecord[]>;
}
