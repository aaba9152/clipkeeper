import { describe, expect, test } from "vitest";

import {
  getHostedSetupErrorMessage,
  isHostedRuntime,
  resolveAppMode,
} from "@/lib/runtime-mode";

describe("runtime mode", () => {
  test("returns production when the database is configured", () => {
    expect(
      resolveAppMode({
        isDatabaseConfigured: true,
        isObjectStorageConfigured: true,
        env: {},
      }),
    ).toBe("production");
  });

  test("returns demo when local mode is forced", () => {
    expect(
      resolveAppMode({
        isDatabaseConfigured: true,
        isObjectStorageConfigured: true,
        env: {
          CLIPKEEPER_MODE: "local",
          VERCEL: "1",
        },
      }),
    ).toBe("demo");
  });

  test("returns demo for local environments without a database", () => {
    expect(
      resolveAppMode({
        isDatabaseConfigured: false,
        isObjectStorageConfigured: false,
        env: {},
      }),
    ).toBe("demo");
  });

  test("returns setup for hosted environments without a database", () => {
    expect(
      resolveAppMode({
        isDatabaseConfigured: false,
        isObjectStorageConfigured: false,
        env: {
          VERCEL: "1",
          VERCEL_ENV: "production",
        },
      }),
    ).toBe("setup");
  });

  test("returns setup when database exists but object storage is still missing", () => {
    expect(
      resolveAppMode({
        isDatabaseConfigured: true,
        isObjectStorageConfigured: false,
        env: {
          VERCEL: "1",
        },
      }),
    ).toBe("setup");
  });

  test("detects hosted runtimes from Vercel markers", () => {
    expect(isHostedRuntime({ VERCEL: "1" })).toBe(true);
    expect(isHostedRuntime({ VERCEL_ENV: "preview" })).toBe(true);
    expect(isHostedRuntime({ VERCEL_URL: "video-extractor-hub.vercel.app" })).toBe(true);
    expect(isHostedRuntime({})).toBe(false);
  });

  test("returns a clear hosted setup message", () => {
    expect(getHostedSetupErrorMessage()).toContain("Vercel");
    expect(getHostedSetupErrorMessage()).toContain("worker");
  });
});
