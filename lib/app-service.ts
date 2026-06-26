import { randomUUID } from "node:crypto";
import { encryptCredentialSecret } from "@/lib/credentials";
import { getRepository } from "@/lib/data/repository";
import { env } from "@/lib/env";
import { createJob } from "@/lib/jobs/service";
import { resolveAppMode } from "@/lib/runtime-mode";
import { resolveAssetDownloadUrl } from "@/lib/storage/provider";
import type {
  CreateCredentialProfileInput,
  CreateJobInput,
  AppUser,
  JobEventRecord,
} from "@/lib/types";

function makeContext(user: AppUser) {
  return {
    now: () => new Date(),
    requestId: randomUUID(),
    user,
    quota: {
      maxDailyJobs: 20,
      maxStorageBytes: 10 * 1024 * 1024 * 1024,
      maxFileSizeBytes: 2 * 1024 * 1024 * 1024,
    },
  };
}

export async function getDashboardData(user: AppUser) {
  const repository = getRepository();
  const [jobs, library, credentials, capabilities, invites] = await Promise.all([
    repository.listRecentJobs(user.id, 8),
    repository.listLibrary(user.id),
    repository.listCredentialProfiles(user.id),
    repository.listPlatformCapabilities(),
    user.role === "admin" ? repository.listInvites(10) : Promise.resolve([]),
  ]);

  return {
    jobs,
    library,
    credentials,
    capabilities,
    invites,
    mode: resolveAppMode({
      isDatabaseConfigured: env.isDatabaseConfigured,
      isObjectStorageConfigured: env.isObjectStorageConfigured,
    }),
  };
}

export async function createJobForUser(user: AppUser, input: CreateJobInput) {
  const repository = getRepository();
  return createJob(input, repository, makeContext(user));
}

export async function getJobForUser(user: AppUser, jobId: string) {
  const repository = getRepository();
  const job = await repository.getJobById(jobId);
  if (!job || job.ownerUserId !== user.id) {
    return null;
  }
  return job;
}

export async function getJobDetailForUser(
  user: AppUser,
  jobId: string,
): Promise<{ job: NonNullable<Awaited<ReturnType<typeof getJobForUser>>>; events: JobEventRecord[] } | null> {
  const repository = getRepository();
  const job = await repository.getJobById(jobId);
  if (!job || job.ownerUserId !== user.id) {
    return null;
  }

  const events = await repository.listJobEvents(jobId);
  return {
    job,
    events,
  };
}

export async function listLibraryForUser(user: AppUser) {
  const repository = getRepository();
  return repository.listLibrary(user.id);
}

export async function createCredentialProfileForUser(
  user: AppUser,
  input: CreateCredentialProfileInput,
) {
  const repository = getRepository();
  const createdAt = new Date().toISOString();
  const sealed = encryptCredentialSecret(input.secret, env.credentialEncryptionKey);

  return repository.createCredentialProfile(user.id, input, sealed, createdAt);
}

export async function listCredentialProfilesForUser(user: AppUser) {
  const repository = getRepository();
  return repository.listCredentialProfiles(user.id);
}

export async function createInviteForUser(
  user: AppUser,
  input: {
    email: string | null;
    maxUses: number;
    expiresAt: string | null;
  },
) {
  const repository = getRepository();
  return repository.createInvite(user.id, input, new Date().toISOString());
}

export async function getAssetDownloadForUser(user: AppUser, assetId: string) {
  const repository = getRepository();
  const asset = await repository.getAssetById(assetId);
  if (!asset || asset.ownerUserId !== user.id) {
    return null;
  }

  const signedUrl = await resolveAssetDownloadUrl(asset);
  return {
    asset,
    signedUrl,
  };
}
