import { afterEach, describe, expect, test, vi } from "vitest";

const originalLoadEnvFile = process.loadEnvFile;
const originalDatabaseUrl = process.env.DATABASE_URL;
const originalBlobToken = process.env.BLOB_READ_WRITE_TOKEN;

afterEach(() => {
  vi.resetModules();

  if (originalDatabaseUrl === undefined) {
    delete process.env.DATABASE_URL;
  } else {
    process.env.DATABASE_URL = originalDatabaseUrl;
  }

  if (originalBlobToken === undefined) {
    delete process.env.BLOB_READ_WRITE_TOKEN;
  } else {
    process.env.BLOB_READ_WRITE_TOKEN = originalBlobToken;
  }

  Object.defineProperty(process, "loadEnvFile", {
    configurable: true,
    writable: true,
    value: originalLoadEnvFile,
  });
});

describe("env bootstrap", () => {
  test("loads local env files before parsing process.env", async () => {
    delete process.env.DATABASE_URL;
    delete process.env.BLOB_READ_WRITE_TOKEN;

    const loadEnvFile = vi.fn((filePath: string) => {
      if (filePath === ".env.local") {
        process.env.DATABASE_URL = "postgres://example.test/video_extractor";
        process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test_token";
      }
    });

    Object.defineProperty(process, "loadEnvFile", {
      configurable: true,
      writable: true,
      value: loadEnvFile,
    });

    const { env } = await import("@/lib/env");

    expect(loadEnvFile).toHaveBeenCalledWith(".env.local");
    expect(env.DATABASE_URL).toBe("postgres://example.test/video_extractor");
    expect(env.BLOB_READ_WRITE_TOKEN).toBe("vercel_blob_rw_test_token");
    expect(env.isDatabaseConfigured).toBe(true);
    expect(env.isBlobConfigured).toBe(true);
  });
});
