import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import type { CredentialProfileRecord, Platform, SupportedPlatform } from "@/lib/types";
import { decryptCredentialSecret } from "@/lib/credentials";
import { env } from "@/lib/env";
import "@/worker/src/load-env";
import { classifyProbeFailure, classifyWorkerFailure } from "@/worker/src/classify";
import {
  extractVideoToLocal,
  type ExtractVideoError,
} from "@/worker/src/extract-video";
import { getPlatformStrategy, type PlatformFailureContext } from "@/worker/src/platforms";
import { materializeCookieFile } from "@/worker/src/session-files";
import { uploadVideoAsset } from "@/lib/storage/provider";

export type QueueRow = {
  id: string;
  owner_user_id: string;
  platform: Platform;
  source_url: string;
  normalized_url: string;
  source_fingerprint: string;
  credential_profile_id: string | null;
  status: string;
};

type QueryablePool = Pick<Pool, "query">;

type WorkerProcessorDependencies = {
  extractVideoToLocal: typeof extractVideoToLocal;
  uploadVideoAsset: typeof uploadVideoAsset;
  getCredentialProfileById: (
    pool: QueryablePool,
    ownerUserId: string,
    credentialProfileId: string,
  ) => Promise<CredentialProfileRecord | null>;
  decryptCredentialSecret: typeof decryptCredentialSecret;
  materializeCookieFile: typeof materializeCookieFile;
};

async function getCredentialProfileById(
  pool: QueryablePool,
  ownerUserId: string,
  credentialProfileId: string,
): Promise<CredentialProfileRecord | null> {
  const result = await pool.query<Record<string, unknown>>(
    `
      select *
      from credential_profiles
      where owner_user_id = $1
        and id = $2
      limit 1
    `,
    [ownerUserId, credentialProfileId],
  );
  const row = result.rows[0];
  if (!row) {
    return null;
  }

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

function isSupportedPlatform(platform: Platform): platform is SupportedPlatform {
  return platform !== "unsupported";
}

async function claimNextJob(pool: QueryablePool) {
  const result = await pool.query<QueueRow>(
    `
      update download_jobs
      set status = 'probing',
          progress_percent = 5,
          updated_at = now()
      where id = (
        select id
        from download_jobs
        where status = 'queued'
        order by created_at asc
        for update skip locked
        limit 1
      )
      returning *
    `,
  );

  return result.rows[0] ?? null;
}

async function setJobFailure(
  pool: QueryablePool,
  jobId: string,
  status: "failed" | "needs_auth" | "rate_limited",
  reasonCode: string,
  message: string,
) {
  await pool.query(
    `
      update download_jobs
      set status = $2,
          failure_reason_code = $3,
          failure_message = $4,
          updated_at = now()
      where id = $1
    `,
    [jobId, status, reasonCode, message.slice(0, 5000)],
  );
}

async function completeJob(
  pool: QueryablePool,
  jobId: string,
  objectKey: string,
  fileSizeBytes: number,
  title: string,
  normalizedUrl: string,
  sourceUrl: string,
  ownerUserId: string,
  platform: Platform,
  sourceFingerprint: string,
) {
  await pool.query("begin");
  try {
    await pool.query(
      `
        insert into video_assets (
          owner_user_id,
          platform,
          source_url,
          normalized_url,
          title,
          object_key,
          content_type,
          file_size_bytes,
          source_fingerprint
        ) values ($1,$2,$3,$4,$5,$6,'video/mp4',$7,$8)
        on conflict (source_fingerprint) do update
        set object_key = excluded.object_key,
            file_size_bytes = excluded.file_size_bytes,
            updated_at = now()
      `,
      [
        ownerUserId,
        platform,
        sourceUrl,
        normalizedUrl,
        title,
        objectKey,
        fileSizeBytes,
        sourceFingerprint,
      ],
    );

    await pool.query(
      `
        update download_jobs
        set status = 'completed',
            progress_percent = 100,
            updated_at = now()
        where id = $1
      `,
      [jobId],
    );
    await pool.query("commit");
  } catch (error) {
    await pool.query("rollback");
    throw error;
  }
}

function getFailureStage(error: unknown): PlatformFailureContext["stage"] {
  if (
    error instanceof Error &&
    "stage" in error &&
    (error.stage === "probe" || error.stage === "worker")
  ) {
    return error.stage;
  }

  return "worker";
}

function classifyFailure(
  job: QueueRow,
  error: unknown,
  strategy = getPlatformStrategy(job.platform),
) {
  const stderr =
    error instanceof Error && "stderr" in error ? String(error.stderr ?? "") : "";
  const stdout =
    error instanceof Error && "stdout" in error ? String(error.stdout ?? "") : "";
  const failureContext: PlatformFailureContext = {
    stage: getFailureStage(error),
    stderr: stderr || (error instanceof Error ? error.message : "unknown worker failure"),
    stdout,
  };

  if (strategy) {
    return strategy.classifyFailure(failureContext);
  }

  return failureContext.stage === "probe"
    ? classifyProbeFailure({
        platform: job.platform,
        stderr: failureContext.stderr,
        stdout: failureContext.stdout,
      })
    : classifyWorkerFailure({
        platform: job.platform,
        stderr: failureContext.stderr,
        stdout: failureContext.stdout,
      });
}

async function runCredentialCleanup(cleanupCredentialFile: (() => Promise<void>) | null) {
  if (cleanupCredentialFile) {
    await cleanupCredentialFile();
  }
}

export function createJobProcessor(
  deps: Partial<WorkerProcessorDependencies> = {},
) {
  const extractVideo = deps.extractVideoToLocal ?? extractVideoToLocal;
  const uploadAsset = deps.uploadVideoAsset ?? uploadVideoAsset;
  const loadCredentialProfile =
    deps.getCredentialProfileById ?? getCredentialProfileById;
  const decryptSecret =
    deps.decryptCredentialSecret ?? decryptCredentialSecret;
  const createCookieFile =
    deps.materializeCookieFile ?? materializeCookieFile;

  return async function processJob(pool: QueryablePool, job: QueueRow) {
    const strategy = getPlatformStrategy(job.platform);
    let cleanupCredentialFile: (() => Promise<void>) | null = null;

    try {
      const outputDir = join(tmpdir(), "clipkeeper", job.id);
      await pool.query(
        `
          update download_jobs
          set status = 'downloading',
              progress_percent = 35,
              updated_at = now()
          where id = $1
        `,
        [job.id],
      );

      const credentialFilePath = await (async () => {
        if (!job.credential_profile_id || !isSupportedPlatform(job.platform)) {
          return null;
        }

        const credentialProfile = await loadCredentialProfile(
          pool,
          job.owner_user_id,
          job.credential_profile_id,
        );
        if (!credentialProfile) {
          return null;
        }

        const payload = decryptSecret(
          {
            ciphertext: credentialProfile.ciphertext,
            iv: credentialProfile.iv,
            authTag: credentialProfile.authTag,
          },
          env.credentialEncryptionKey,
        );
        const session = await createCookieFile(job.platform, payload);
        cleanupCredentialFile = session.cleanup;
        return session.filePath;
      })();

      const extraction = await extractVideo(
        {
          platform: job.platform,
          sourceUrl: job.source_url,
          outputDir,
          credentialFilePath,
        },
        undefined,
        strategy ?? undefined,
      );
      const filePath = extraction.filePath;
      const storedAsset = await uploadAsset({
        filePath,
        ownerUserId: job.owner_user_id,
        sourceFingerprint: job.source_fingerprint,
      });

      await pool.query(
        `
          update download_jobs
          set status = 'uploading',
              progress_percent = 80,
              updated_at = now()
          where id = $1
        `,
        [job.id],
      );
      await completeJob(
        pool,
        job.id,
        storedAsset.objectKey,
        extraction.fileSizeBytes,
        extraction.title,
        job.normalized_url,
        job.source_url,
        job.owner_user_id,
        job.platform,
        job.source_fingerprint,
      );
    } catch (error) {
      const failure = classifyFailure(job, error, strategy);

      await setJobFailure(
        pool,
        job.id,
        failure.status,
        failure.reasonCode,
        failure.message,
      );
    } finally {
      await runCredentialCleanup(cleanupCredentialFile);
    }
  };
}

export async function startWorker() {
  if (!env.DATABASE_URL) {
    console.error("DATABASE_URL is required for the worker.");
    process.exit(1);
  }

  if (!env.isObjectStorageConfigured) {
    console.error("BLOB_READ_WRITE_TOKEN or R2 configuration is required for the worker.");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: env.DATABASE_URL });
  const processJob = createJobProcessor();
  console.log("ClipKeeper worker started.");

  while (true) {
    const job = await claimNextJob(pool);
    if (!job) {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      continue;
    }

    await processJob(pool, job);
  }
}

function isMainModule() {
  const entryPath = process.argv[1];
  if (!entryPath) {
    return false;
  }

  return pathToFileURL(resolve(entryPath)).href === import.meta.url;
}

if (isMainModule()) {
  startWorker().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
