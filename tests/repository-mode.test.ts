import { afterEach, describe, expect, test, vi } from "vitest";

afterEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
});

describe("repository mode", () => {
  test("uses the in-memory repository when local mode is forced", async () => {
    vi.stubEnv("CLIPKEEPER_MODE", "local");
    vi.stubEnv("DATABASE_URL", "postgres://example.test/clipkeeper");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_test_token");

    const postgresFactory = vi.fn();
    vi.doMock("@/lib/data/postgres-repository", () => ({
      createPostgresRepository: postgresFactory,
    }));

    const { getRepository } = await import("@/lib/data/repository");
    const repository = getRepository();

    expect(postgresFactory).not.toHaveBeenCalled();
    await expect(repository.listLibrary("demo-user")).resolves.toEqual(
      expect.any(Array),
    );
  });
});
