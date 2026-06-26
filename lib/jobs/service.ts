import {
  detectPlatform,
  buildSourceFingerprint,
  extractSourceUrl,
} from "@/lib/platforms";
import type { CreateJobInput, CreateJobResult } from "@/lib/types";
import type { JobRepository, RepositoryContext } from "@/lib/jobs/repository";

const LEGAL_CONSENT_ERROR = "必须确认你拥有合法下载或保存权限";
const UNSUPPORTED_PLATFORM_ERROR = "当前链接不在支持的平台范围内";
const DAILY_QUOTA_ERROR = "已达到今日任务数上限";
const STORAGE_QUOTA_ERROR = "已达到存储容量上限";
const CREDENTIAL_PLATFORM_MISMATCH_ERROR = "所选凭据与当前平台不匹配";

export async function createJob(
  input: CreateJobInput,
  repository: JobRepository,
  context: RepositoryContext,
): Promise<CreateJobResult> {
  if (!input.consentConfirmed) {
    throw new Error(LEGAL_CONSENT_ERROR);
  }

  const sourceUrl = extractSourceUrl(input.sourceUrl);
  const detection = detectPlatform(sourceUrl);
  if (detection.platform === "unsupported") {
    throw new Error(UNSUPPORTED_PLATFORM_ERROR);
  }
  const platform = detection.platform;

  const alternateNormalizedUrl = detection.normalizedUrl.endsWith("/")
    ? detection.normalizedUrl.slice(0, -1)
    : `${detection.normalizedUrl}/`;

  const [
    dailyUsage,
    totalStorageUsage,
    capabilityOverride,
    exactAsset,
    alternateAsset,
    resolvedCredentialProfile,
  ] = await Promise.all([
    repository.getDailyUsage(context.user.id, context.now()),
    repository.getTotalStorageUsage(context.user.id),
    repository.getPlatformCapability(platform),
    repository.findAssetByNormalizedUrl(detection.normalizedUrl),
    repository.findAssetByNormalizedUrl(alternateNormalizedUrl),
    input.credentialProfileId
      ? repository.getCredentialProfileById(context.user.id, input.credentialProfileId)
      : repository.getDefaultCredentialProfile(context.user.id, platform),
  ]);

  const existingAsset = exactAsset ?? alternateAsset;

  if (dailyUsage >= context.quota.maxDailyJobs) {
    throw new Error(DAILY_QUOTA_ERROR);
  }

  if (totalStorageUsage >= context.quota.maxStorageBytes) {
    throw new Error(STORAGE_QUOTA_ERROR);
  }

  if (
    input.credentialProfileId &&
    resolvedCredentialProfile &&
    resolvedCredentialProfile.platform !== platform
  ) {
    throw new Error(CREDENTIAL_PLATFORM_MISMATCH_ERROR);
  }

  const capability = capabilityOverride ?? detection.capability;
  const createdAt = context.now().toISOString();
  const resolvedCredentialProfileId = resolvedCredentialProfile?.id ?? null;
  const sourceFingerprint = buildSourceFingerprint(
    platform,
    detection.normalizedUrl,
  );

  if (existingAsset) {
    const reusedJob = await repository.createJob({
      ownerUserId: context.user.id,
      platform,
      platformSupport: capability.status,
      sourceUrl,
      normalizedUrl: detection.normalizedUrl,
      sourceFingerprint,
      credentialProfileId: resolvedCredentialProfileId,
      status: "completed",
      createdAt,
    });

    await repository.appendJobEvent(
      reusedJob.id,
      "asset_reused",
      "Reused an existing stored asset for the same normalized URL.",
      createdAt,
    );

    return {
      job: reusedJob,
      asset: existingAsset,
    };
  }

  const job = await repository.createJob({
      ownerUserId: context.user.id,
      platform,
      platformSupport: capability.status,
    sourceUrl,
    normalizedUrl: detection.normalizedUrl,
    sourceFingerprint,
    credentialProfileId: resolvedCredentialProfileId,
    status: "queued",
    createdAt,
  });

  await repository.appendJobEvent(
    job.id,
    "created",
    `Queued ${platform} extraction job.`,
    createdAt,
  );

  return {
    job,
    asset: null,
  };
}
