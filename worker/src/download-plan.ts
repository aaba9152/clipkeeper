import { preferDouyinNoWatermarkUrl } from "@/worker/src/douyin-media-url";

export type YtDlpProbeResult = {
  title?: string;
};

export type DirectDownloadProbeResult = {
  title: string;
  mediaUrl: string;
  extension: "mp4";
};

export type DouyinVideoCandidate = {
  currentSrc?: string | null;
  videoSrc?: string | null;
  area?: number;
  isVisible?: boolean;
};

export type DownloadPlan =
  | {
      kind: "yt-dlp";
      title?: string;
    }
  | ({
      kind: "direct";
    } & DirectDownloadProbeResult);

export type DownloadPlanJob = {
  platform: string;
  sourceUrl: string;
  credentialFilePath?: string | null;
};

export type DownloadPlanDependencies = {
  probeWithYtDlp: (
    sourceUrl: string,
    credentialFilePath?: string | null,
  ) => Promise<YtDlpProbeResult>;
  probeWithDouyinBrowser: (sourceUrl: string) => Promise<DirectDownloadProbeResult>;
};

export type DouyinBrowserSnapshot = {
  title?: string | null;
  currentSrc?: string | null;
  videoSrc?: string | null;
  text?: string;
  videoCandidates?: DouyinVideoCandidate[];
  resourceUrls?: string[];
};

function isLikelyDouyinPlaceholderMediaUrl(mediaUrl: string) {
  try {
    const url = new URL(mediaUrl);
    return (
      url.hostname.includes("douyinstatic.com") &&
      url.pathname.includes("/obj/douyin-pc-web/uuu_")
    );
  } catch {
    return false;
  }
}

function isBlobMediaUrl(mediaUrl: string) {
  return mediaUrl.startsWith("blob:");
}

function isLikelyReadyDouyinMediaUrl(mediaUrl: string) {
  return /(\.mp4(?:\?|$)|douyinvod|bytevod|playwm|\/play(?:\/|\?|$)|tos-cn-v-2774)/i.test(
    mediaUrl,
  );
}

function isLikelyReadyDouyinLoadingUrl(mediaUrl: string) {
  return /(douyinvod|bytevod|playwm|\/play(?:\/|\?|$)|tos-cn-v-2774)/i.test(mediaUrl);
}

function selectBestDouyinResourceUrl(snapshot: DouyinBrowserSnapshot) {
  const candidates = (snapshot.resourceUrls ?? []).filter(
    (resourceUrl) =>
      resourceUrl.startsWith("https://") &&
      !isLikelyDouyinPlaceholderMediaUrl(resourceUrl) &&
      isLikelyReadyDouyinMediaUrl(resourceUrl),
  );

  return preferDouyinNoWatermarkUrl(candidates);
}

function isDouyinLoadingSnapshot(snapshot: DouyinBrowserSnapshot) {
  const title = snapshot.title?.trim() ?? "";
  if (!title || title === "抖音视频") {
    return true;
  }

  return snapshot.text?.includes("视频数据加载中") ?? false;
}

function selectBestDouyinMediaUrl(snapshot: DouyinBrowserSnapshot) {
  const candidates = [...(snapshot.videoCandidates ?? [])].sort((left, right) => {
    const leftVisible = left.isVisible ? 1 : 0;
    const rightVisible = right.isVisible ? 1 : 0;
    const leftArea = left.area ?? 0;
    const rightArea = right.area ?? 0;

    if (rightVisible !== leftVisible) {
      return rightVisible - leftVisible;
    }

    return rightArea - leftArea;
  });

  for (const candidate of candidates) {
    const mediaUrl = candidate.currentSrc || candidate.videoSrc;
    if (
      mediaUrl &&
      !isLikelyDouyinPlaceholderMediaUrl(mediaUrl) &&
      !isBlobMediaUrl(mediaUrl)
    ) {
      return preferDouyinNoWatermarkUrl([mediaUrl]);
    }
  }

  const fallbackMediaUrl = snapshot.currentSrc || snapshot.videoSrc;
  if (
    fallbackMediaUrl &&
    !isLikelyDouyinPlaceholderMediaUrl(fallbackMediaUrl) &&
    !isBlobMediaUrl(fallbackMediaUrl)
  ) {
    return preferDouyinNoWatermarkUrl([fallbackMediaUrl]);
  }

  return null;
}

export async function buildDownloadPlan(
  job: DownloadPlanJob,
  deps: DownloadPlanDependencies,
): Promise<DownloadPlan> {
  const probe = await deps.probeWithYtDlp(
    job.sourceUrl,
    job.credentialFilePath,
  );
  return {
    kind: "yt-dlp",
    title: probe.title,
  };
}

export function parseDouyinBrowserResult(
  snapshot: DouyinBrowserSnapshot,
): DirectDownloadProbeResult {
  const resourceUrl = selectBestDouyinResourceUrl(snapshot);
  const mediaUrl = resourceUrl ?? selectBestDouyinMediaUrl(snapshot);
  if (
    !mediaUrl ||
    isLikelyDouyinPlaceholderMediaUrl(mediaUrl) ||
    isBlobMediaUrl(mediaUrl)
  ) {
    throw new Error("Douyin browser fallback did not expose a playable video URL.");
  }

  if (
    isDouyinLoadingSnapshot(snapshot) &&
    !resourceUrl &&
    !isLikelyReadyDouyinLoadingUrl(mediaUrl)
  ) {
    throw new Error("Douyin browser fallback did not expose a playable video URL.");
  }

  return {
    title: snapshot.title?.trim() || "抖音视频",
    mediaUrl,
    extension: "mp4",
  };
}
