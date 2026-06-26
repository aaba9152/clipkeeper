import { describe, expect, test } from "vitest";

import {
  getStorageMode,
  resolveAssetDownloadUrl,
} from "@/lib/storage/provider";

describe("storage provider", () => {
  test("prefers blob when a blob token exists", () => {
    expect(
      getStorageMode({
        BLOB_READ_WRITE_TOKEN: "blob_rw_xxx",
        R2_ENDPOINT: "https://example.com",
        R2_ACCESS_KEY_ID: "key",
        R2_SECRET_ACCESS_KEY: "secret",
        R2_BUCKET_NAME: "bucket",
      }),
    ).toBe("blob");
  });

  test("falls back to r2 when blob is not configured", () => {
    expect(
      getStorageMode({
        R2_ENDPOINT: "https://example.com",
        R2_ACCESS_KEY_ID: "key",
        R2_SECRET_ACCESS_KEY: "secret",
        R2_BUCKET_NAME: "bucket",
      }),
    ).toBe("r2");
  });

  test("returns none when no object storage is configured", () => {
    expect(getStorageMode({})).toBe("none");
  });

  test("returns blob urls directly for downloads", async () => {
    await expect(
      resolveAssetDownloadUrl(
        {
          id: "asset-1",
          ownerUserId: "user-1",
          platform: "youtube",
          sourceUrl: "https://youtube.com/watch?v=abc",
          normalizedUrl: "https://youtube.com/watch?v=abc",
          title: "clip",
          objectKey: "https://store.public.blob.vercel-storage.com/videos/clip.mp4",
          contentType: "video/mp4",
          fileSizeBytes: 1024,
          sourceFingerprint: "fp-1",
          createdAt: "2026-04-16T00:00:00.000Z",
          updatedAt: "2026-04-16T00:00:00.000Z",
        },
        { storageMode: "blob" },
      ),
    ).resolves.toBe("https://store.public.blob.vercel-storage.com/videos/clip.mp4");
  });
});
