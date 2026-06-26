import { z } from "zod";

export function loadLocalEnvFiles(
  loadEnvFile: (path: string) => void = process.loadEnvFile.bind(process),
) {
  for (const filePath of [".env.local", ".env"]) {
    try {
      loadEnvFile(filePath);
    } catch {
      // Ignore missing files; hosted runtimes inject env directly.
    }
  }
}

loadLocalEnvFiles();

const optionalEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  DATABASE_URL: z.string().min(1).optional(),
  BLOB_READ_WRITE_TOKEN: z.string().min(1).optional(),
  R2_ENDPOINT: z.string().url().optional(),
  R2_ACCESS_KEY_ID: z.string().min(1).optional(),
  R2_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  R2_BUCKET_NAME: z.string().min(1).optional(),
  R2_PUBLIC_BASE_URL: z.string().url().optional(),
  CREDENTIAL_ENCRYPTION_KEY: z.string().length(32).optional(),
});

const parsed = optionalEnvSchema.parse(process.env);

export const env = {
  ...parsed,
  isSupabaseConfigured:
    Boolean(parsed.NEXT_PUBLIC_SUPABASE_URL) &&
    Boolean(parsed.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  isDatabaseConfigured: Boolean(parsed.DATABASE_URL),
  isBlobConfigured: Boolean(parsed.BLOB_READ_WRITE_TOKEN),
  isR2Configured:
    Boolean(parsed.R2_ENDPOINT) &&
    Boolean(parsed.R2_ACCESS_KEY_ID) &&
    Boolean(parsed.R2_SECRET_ACCESS_KEY) &&
    Boolean(parsed.R2_BUCKET_NAME),
  isObjectStorageConfigured:
    Boolean(parsed.BLOB_READ_WRITE_TOKEN) ||
    (Boolean(parsed.R2_ENDPOINT) &&
      Boolean(parsed.R2_ACCESS_KEY_ID) &&
      Boolean(parsed.R2_SECRET_ACCESS_KEY) &&
      Boolean(parsed.R2_BUCKET_NAME)),
  credentialEncryptionKey:
    parsed.CREDENTIAL_ENCRYPTION_KEY ?? "12345678901234567890123456789012",
};
