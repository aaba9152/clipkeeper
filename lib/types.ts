export type SupportedPlatform =
  | "youtube"
  | "x"
  | "douyin"
  | "kuaishou"
  | "reddit"
  | "instagram"
  | "xiaohongshu";

export type Platform = SupportedPlatform | "unsupported";

export type PlatformSupportStatus =
  | "supported_public"
  | "supported_auth_optional"
  | "supported_fragile"
  | "unsupported";

export type JobStatus =
  | "queued"
  | "probing"
  | "downloading"
  | "uploading"
  | "completed"
  | "failed"
  | "needs_auth"
  | "rate_limited";

export type UserRole = "member" | "admin";

export type AppUser = {
  id: string;
  email: string;
  role: UserRole;
};

export type QuotaPolicy = {
  maxDailyJobs: number;
  maxStorageBytes: number;
  maxFileSizeBytes: number;
};

export type PlatformCapabilityRecord = {
  platform: Platform;
  status: PlatformSupportStatus;
  notes: string;
};

export type DownloadJobRecord = {
  id: string;
  ownerUserId: string;
  platform: Platform;
  platformSupport: PlatformSupportStatus;
  sourceUrl: string;
  normalizedUrl: string;
  sourceFingerprint: string;
  credentialProfileId: string | null;
  status: JobStatus;
  failureReasonCode: string | null;
  failureMessage: string | null;
  progressPercent: number;
  createdAt: string;
  updatedAt: string;
};

export type VideoAssetRecord = {
  id: string;
  ownerUserId: string;
  platform: Platform;
  sourceUrl: string;
  normalizedUrl: string;
  title: string;
  objectKey: string;
  contentType: string;
  fileSizeBytes: number;
  sourceFingerprint: string;
  createdAt: string;
  updatedAt: string;
};

export type CredentialProfileRecord = {
  id: string;
  ownerUserId: string;
  label: string;
  platform: SupportedPlatform;
  ciphertext: string;
  iv: string;
  authTag: string;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CredentialSecretEnvelope = Pick<
  CredentialProfileRecord,
  "ciphertext" | "iv" | "authTag"
>;

export type UsageLedgerRecord = {
  id: string;
  ownerUserId: string;
  kind: "job_created" | "asset_saved" | "asset_deleted";
  amount: number;
  createdAt: string;
};

export type InviteRecord = {
  id: string;
  code: string;
  createdByUserId: string;
  email: string | null;
  maxUses: number;
  usesCount: number;
  expiresAt: string | null;
  createdAt: string;
};

export type JobEventRecord = {
  id: string;
  jobId: string;
  type: "created" | "status_changed" | "error" | "asset_reused";
  message: string;
  createdAt: string;
};

export type CreateJobInput = {
  sourceUrl: string;
  consentConfirmed: boolean;
  credentialProfileId?: string | null;
};

export type CreateJobParams = {
  ownerUserId: string;
  platform: Platform;
  platformSupport: PlatformSupportStatus;
  sourceUrl: string;
  normalizedUrl: string;
  sourceFingerprint: string;
  credentialProfileId?: string | null;
  status: JobStatus;
  createdAt: string;
};

export type CreateJobResult = {
  job: DownloadJobRecord;
  asset: VideoAssetRecord | null;
};

export type LibraryItem = VideoAssetRecord;

export type CreateCredentialProfileInput = {
  label: string;
  platform: SupportedPlatform;
  secret: string;
  expiresAt: string | null;
};
