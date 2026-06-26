import { Pool } from "pg";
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

function mapJob(row: Record<string, unknown>): DownloadJobRecord {
  return {
    id: String(row.id),
    ownerUserId: String(row.owner_user_id),
    platform: row.platform as DownloadJobRecord["platform"],
    platformSupport: row.platform_support as DownloadJobRecord["platformSupport"],
    sourceUrl: String(row.source_url),
    normalizedUrl: String(row.normalized_url),
    sourceFingerprint: String(row.source_fingerprint),
    credentialProfileId: row.credential_profile_id ? String(row.credential_profile_id) : null,
    status: row.status as DownloadJobRecord["status"],
    failureReasonCode: row.failure_reason_code ? String(row.failure_reason_code) : null,
    failureMessage: row.failure_message ? String(row.failure_message) : null,
    progressPercent: Number(row.progress_percent),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapAsset(row: Record<string, unknown>): VideoAssetRecord {
  return {
    id: String(row.id),
    ownerUserId: String(row.owner_user_id),
    platform: row.platform as VideoAssetRecord["platform"],
    sourceUrl: String(row.source_url),
    normalizedUrl: String(row.normalized_url),
    title: String(row.title),
    objectKey: String(row.object_key),
    contentType: String(row.content_type),
    fileSizeBytes: Number(row.file_size_bytes),
    sourceFingerprint: String(row.source_fingerprint),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapCredentialProfile(row: Record<string, unknown>): CredentialProfileRecord {
  return {
    id: String(row.id),
    ownerUserId: String(row.owner_user_id),
    label: String(row.label),
    platform: row.platform as CredentialProfileRecord["platform"],
    ciphertext: String(row.ciphertext),
    iv: String(row.iv),
    authTag: String(row.auth_tag),
    expiresAt: row.expires_at ? new Date(String(row.expires_at)).toISOString() : null,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapInvite(row: Record<string, unknown>): InviteRecord {
  return {
    id: String(row.id),
    code: String(row.code),
    createdByUserId: String(row.created_by_user_id),
    email: row.email ? String(row.email) : null,
    maxUses: Number(row.max_uses),
    usesCount: Number(row.uses_count),
    expiresAt: row.expires_at ? new Date(String(row.expires_at)).toISOString() : null,
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

function mapJobEvent(row: Record<string, unknown>): JobEventRecord {
  return {
    id: String(row.id),
    jobId: String(row.job_id),
    type: row.type as JobEventRecord["type"],
    message: String(row.message),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

export function createPostgresRepository(databaseUrl: string): JobRepository {
  const pool = new Pool({ connectionString: databaseUrl });

  return {
    async getDailyUsage(userId, day) {
      const result = await pool.query(
        `
          select count(*)::int as count
          from download_jobs
          where owner_user_id = $1
            and created_at >= date_trunc('day', $2::timestamptz)
        `,
        [userId, day.toISOString()],
      );
      return result.rows[0]?.count ?? 0;
    },

    async getTotalStorageUsage(userId) {
      const result = await pool.query(
        `
          select coalesce(sum(file_size_bytes), 0)::bigint as total
          from video_assets
          where owner_user_id = $1
        `,
        [userId],
      );
      return Number(result.rows[0]?.total ?? 0);
    },

    async getPlatformCapability(platform: Platform) {
      const result = await pool.query(
        `
          select platform, status, notes
          from platform_capabilities
          where platform = $1
        `,
        [platform],
      );
      return (result.rows[0] as PlatformCapabilityRecord | undefined) ?? null;
    },

    async listPlatformCapabilities() {
      const result = await pool.query(
        "select platform, status, notes from platform_capabilities order by platform asc",
      );
      return result.rows as PlatformCapabilityRecord[];
    },

    async findAssetByNormalizedUrl(normalizedUrl) {
      const result = await pool.query(
        `
          select *
          from video_assets
          where normalized_url = $1
          limit 1
        `,
        [normalizedUrl],
      );
      return result.rows[0] ? mapAsset(result.rows[0]) : null;
    },

    async getAssetById(assetId) {
      const result = await pool.query(
        "select * from video_assets where id = $1 limit 1",
        [assetId],
      );
      return result.rows[0] ? mapAsset(result.rows[0]) : null;
    },

    async createJob(params: CreateJobParams) {
      const result = await pool.query(
        `
          insert into download_jobs (
            owner_user_id,
            platform,
            platform_support,
            source_url,
            normalized_url,
            source_fingerprint,
            credential_profile_id,
            status,
            progress_percent,
            created_at,
            updated_at
          ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)
          returning *
        `,
        [
          params.ownerUserId,
          params.platform,
          params.platformSupport,
          params.sourceUrl,
          params.normalizedUrl,
          params.sourceFingerprint,
          params.credentialProfileId ?? null,
          params.status,
          params.status === "completed" ? 100 : 0,
          params.createdAt,
        ],
      );
      return mapJob(result.rows[0]);
    },

    async getJobById(jobId) {
      const result = await pool.query(
        "select * from download_jobs where id = $1 limit 1",
        [jobId],
      );
      return result.rows[0] ? mapJob(result.rows[0]) : null;
    },

    async listRecentJobs(ownerUserId, limit) {
      const result = await pool.query(
        `
          select *
          from download_jobs
          where owner_user_id = $1
          order by created_at desc
          limit $2
        `,
        [ownerUserId, limit],
      );
      return result.rows.map((row) => mapJob(row));
    },

    async listJobEvents(jobId) {
      const result = await pool.query(
        `
          select *
          from job_events
          where job_id = $1
          order by created_at desc, id desc
        `,
        [jobId],
      );
      return result.rows.map((row) => mapJobEvent(row));
    },

    async appendJobEvent(jobId, type, message, createdAt) {
      await pool.query(
        `
          insert into job_events (job_id, type, message, created_at)
          values ($1, $2, $3, $4)
        `,
        [jobId, type, message, createdAt],
      );
    },

    async listLibrary(ownerUserId) {
      const result = await pool.query(
        `
          select *
          from video_assets
          where owner_user_id = $1
          order by created_at desc
        `,
        [ownerUserId],
      );
      return result.rows.map((row) => mapAsset(row));
    },

    async createCredentialProfile(ownerUserId, input, sealedSecret, createdAt) {
      const result = await pool.query(
        `
          insert into credential_profiles (
            owner_user_id,
            label,
            platform,
            ciphertext,
            iv,
            auth_tag,
            expires_at,
            created_at,
            updated_at
          ) values ($1,$2,$3,$4,$5,$6,$7,$8,$8)
          returning *
        `,
        [
          ownerUserId,
          input.label,
          input.platform,
          sealedSecret.ciphertext,
          sealedSecret.iv,
          sealedSecret.authTag,
          input.expiresAt,
          createdAt,
        ],
      );
      return mapCredentialProfile(result.rows[0]);
    },

    async listCredentialProfiles(ownerUserId) {
      const result = await pool.query(
        `
          select *
          from credential_profiles
          where owner_user_id = $1
          order by created_at desc
        `,
        [ownerUserId],
      );
      return result.rows.map((row) => mapCredentialProfile(row));
    },

    async getCredentialProfileById(ownerUserId, id) {
      const result = await pool.query(
        `
          select *
          from credential_profiles
          where owner_user_id = $1
            and id = $2
          limit 1
        `,
        [ownerUserId, id],
      );
      return result.rows[0] ? mapCredentialProfile(result.rows[0]) : null;
    },

    async getDefaultCredentialProfile(ownerUserId, platform) {
      const result = await pool.query(
        `
          select *
          from credential_profiles
          where owner_user_id = $1
            and platform = $2
          order by updated_at desc
          limit 1
        `,
        [ownerUserId, platform],
      );
      return result.rows[0] ? mapCredentialProfile(result.rows[0]) : null;
    },

    async createInvite(createdByUserId, params, createdAt) {
      const result = await pool.query(
        `
          insert into invites (
            code,
            created_by_user_id,
            email,
            max_uses,
            uses_count,
            expires_at,
            created_at
          ) values (
            upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
            $1,
            $2,
            $3,
            0,
            $4,
            $5
          )
          returning *
        `,
        [createdByUserId, params.email, params.maxUses, params.expiresAt, createdAt],
      );
      return mapInvite(result.rows[0]);
    },

    async listInvites(limit) {
      const result = await pool.query(
        `
          select *
          from invites
          order by created_at desc
          limit $1
        `,
        [limit],
      );
      return result.rows.map((row) => mapInvite(row));
    },
  };
}
