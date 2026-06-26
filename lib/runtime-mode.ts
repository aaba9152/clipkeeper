export type AppMode = "production" | "demo" | "setup";

type ResolveAppModeInput = {
  isDatabaseConfigured: boolean;
  isObjectStorageConfigured?: boolean;
  env?: NodeJS.ProcessEnv;
};

export function isHostedRuntime(env: NodeJS.ProcessEnv = process.env) {
  return Boolean(env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL);
}

export function resolveAppMode({
  isDatabaseConfigured,
  isObjectStorageConfigured = true,
  env = process.env,
}: ResolveAppModeInput): AppMode {
  if (env.CLIPKEEPER_MODE === "local") {
    return "demo";
  }

  if (isDatabaseConfigured && isObjectStorageConfigured) {
    return "production";
  }

  return isHostedRuntime(env) ? "setup" : "demo";
}

export function getHostedSetupErrorMessage() {
  return "当前 Vercel 部署未接入数据库、存储和外部 worker，不能在线直接提取。";
}
