import { createReadStream } from "node:fs";
import { basename } from "node:path";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { put } from "@vercel/blob";
import type { VideoAssetRecord } from "@/lib/types";
import { env } from "@/lib/env";

export type StorageMode = "blob" | "r2" | "none";

type StorageEnv = Partial<Record<
  | "BLOB_READ_WRITE_TOKEN"
  | "R2_ENDPOINT"
  | "R2_ACCESS_KEY_ID"
  | "R2_SECRET_ACCESS_KEY"
  | "R2_BUCKET_NAME"
  | "R2_PUBLIC_BASE_URL",
  string | undefined
>>;

let r2Client: S3Client | null = null;

export function getStorageMode(storageEnv: StorageEnv = env): StorageMode {
  if (storageEnv.BLOB_READ_WRITE_TOKEN) {
    return "blob";
  }

  if (
    storageEnv.R2_ENDPOINT &&
    storageEnv.R2_ACCESS_KEY_ID &&
    storageEnv.R2_SECRET_ACCESS_KEY &&
    storageEnv.R2_BUCKET_NAME
  ) {
    return "r2";
  }

  return "none";
}

function isAbsoluteUrl(value: string) {
  return /^https?:\/\//i.test(value);
}

function getR2Client() {
  if (getStorageMode(env) !== "r2") {
    return null;
  }

  if (!r2Client) {
    r2Client = new S3Client({
      region: "auto",
      endpoint: env.R2_ENDPOINT,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID!,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }

  return r2Client;
}

export async function uploadVideoAsset(params: {
  filePath: string;
  ownerUserId: string;
  sourceFingerprint: string;
}) {
  const mode = getStorageMode(env);
  const fileName = basename(params.filePath);

  if (mode === "blob") {
    const pathname = `videos/${params.ownerUserId}/${params.sourceFingerprint}-${fileName}`;
    const blob = await put(pathname, createReadStream(params.filePath), {
      access: "public",
      addRandomSuffix: false,
      contentType: "video/mp4",
      token: env.BLOB_READ_WRITE_TOKEN,
    });

    return {
      objectKey: blob.url,
    };
  }

  if (mode === "r2") {
    const { Upload } = await import("@aws-sdk/lib-storage");
    const client = getR2Client();
    if (!client || !env.R2_BUCKET_NAME) {
      throw new Error("R2 is not configured for worker uploads.");
    }

    const objectKey = `videos/${params.ownerUserId}/${fileName}`;
    const upload = new Upload({
      client,
      params: {
        Bucket: env.R2_BUCKET_NAME,
        Key: objectKey,
        Body: createReadStream(params.filePath),
        ContentType: "video/mp4",
      },
    });

    await upload.done();

    return {
      objectKey,
    };
  }

  throw new Error("No object storage backend is configured.");
}

export async function resolveAssetDownloadUrl(
  asset: VideoAssetRecord,
  options: { storageMode?: StorageMode } = {},
) {
  const mode = options.storageMode ?? getStorageMode(env);

  if (mode === "blob" || isAbsoluteUrl(asset.objectKey)) {
    return asset.objectKey;
  }

  if (env.R2_PUBLIC_BASE_URL) {
    return `${env.R2_PUBLIC_BASE_URL.replace(/\/$/, "")}/${asset.objectKey}`;
  }

  const client = getR2Client();
  if (!client || !env.R2_BUCKET_NAME) {
    return null;
  }

  const command = new GetObjectCommand({
    Bucket: env.R2_BUCKET_NAME,
    Key: asset.objectKey,
    ResponseContentDisposition: `attachment; filename="${asset.id}.mp4"`,
  });

  return getSignedUrl(client, command, { expiresIn: 60 * 10 });
}
