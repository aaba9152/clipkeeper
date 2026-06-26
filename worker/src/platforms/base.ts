import type { SupportedPlatform } from "@/lib/types";
import type {
  DownloadPlan,
  DownloadPlanDependencies,
  DownloadPlanJob,
} from "@/worker/src/download-plan";
import type { WorkerFailure } from "@/worker/src/classify";

export type StrategyPlatform = Extract<
  SupportedPlatform,
  "youtube" | "reddit" | "x" | "douyin" | "kuaishou" | "xiaohongshu" | "instagram"
>;

export type PlatformProbeResult = {
  title?: string;
};

export type PlatformFailure = WorkerFailure;

export type PlatformFailureStage = "probe" | "worker";

export type PlatformFailureContext = {
  stage: PlatformFailureStage;
  stderr: string;
  stdout: string;
};

export type PlatformExecutionContext = {
  sourceUrl: string;
  credentialFilePath?: string | null;
};

export type PlatformDownloadPlanContext = DownloadPlanDependencies & {
  job: DownloadPlanJob;
  buildDefaultPlan: (job: DownloadPlanJob) => Promise<DownloadPlan>;
};

export type PlatformStrategy = {
  platform: StrategyPlatform;
  probe: (context: PlatformExecutionContext) => Promise<PlatformProbeResult>;
  normalizeUrl?: (sourceUrl: string) => Promise<string>;
  buildDownloadPlan?: (
    context: PlatformDownloadPlanContext,
  ) => Promise<DownloadPlan>;
  getYtDlpExtraArgs: (credentialFilePath?: string | null) => Promise<string[]>;
  classifyFailure: (context: PlatformFailureContext) => PlatformFailure;
};
