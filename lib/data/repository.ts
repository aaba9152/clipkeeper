import type { JobRepository } from "@/lib/jobs/repository";
import { env } from "@/lib/env";
import { createInMemoryRepository } from "@/lib/data/in-memory-repository";
import { createPostgresRepository } from "@/lib/data/postgres-repository";
import { resolveAppMode } from "@/lib/runtime-mode";

let cachedRepository: JobRepository | null = null;

export function getRepository(): JobRepository {
  if (cachedRepository) {
    return cachedRepository;
  }

  const mode = resolveAppMode({
    isDatabaseConfigured: env.isDatabaseConfigured,
    isObjectStorageConfigured: env.isObjectStorageConfigured,
  });

  cachedRepository = mode === "production"
    ? createPostgresRepository(env.DATABASE_URL!)
    : createInMemoryRepository();

  return cachedRepository;
}
