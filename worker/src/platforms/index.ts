import type { Platform } from "@/lib/types";
import type {
  PlatformFailureContext,
  PlatformStrategy,
  StrategyPlatform,
} from "@/worker/src/platforms/base";
import { douyinStrategy } from "@/worker/src/platforms/douyin";
import { instagramStrategy } from "@/worker/src/platforms/instagram";
import { kuaishouStrategy } from "@/worker/src/platforms/kuaishou";
import { redditStrategy } from "@/worker/src/platforms/reddit";
import { xStrategy } from "@/worker/src/platforms/x";
import { xiaohongshuStrategy } from "@/worker/src/platforms/xiaohongshu";
import { youtubeStrategy } from "@/worker/src/platforms/youtube";

const strategyRegistry = {
  youtube: youtubeStrategy,
  reddit: redditStrategy,
  x: xStrategy,
  douyin: douyinStrategy,
  kuaishou: kuaishouStrategy,
  xiaohongshu: xiaohongshuStrategy,
  instagram: instagramStrategy,
} satisfies Record<StrategyPlatform, PlatformStrategy>;

function isStrategyPlatform(platform: Platform): platform is StrategyPlatform {
  return platform in strategyRegistry;
}

export function getPlatformStrategy(platform: Platform) {
  if (!isStrategyPlatform(platform)) {
    return null;
  }

  return strategyRegistry[platform];
}

export {
  douyinStrategy,
  instagramStrategy,
  kuaishouStrategy,
  redditStrategy,
  xStrategy,
  xiaohongshuStrategy,
  youtubeStrategy,
};
export type {
  PlatformExecutionContext,
  PlatformFailure,
  PlatformFailureContext,
  PlatformDownloadPlanContext,
  PlatformFailureStage,
  PlatformProbeResult,
  PlatformStrategy,
  StrategyPlatform,
} from "@/worker/src/platforms/base";
