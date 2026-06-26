import type { PlatformCapabilityRecord, SupportedPlatform } from "@/lib/types";

export const platformCapabilities: Record<
  SupportedPlatform,
  PlatformCapabilityRecord
> = {
  youtube: {
    platform: "youtube",
    status: "supported_public",
    notes: "Public videos supported. Some videos may require cookies or visitor data.",
  },
  x: {
    platform: "x",
    status: "supported_public",
    notes: "Public posts supported.",
  },
  douyin: {
    platform: "douyin",
    status: "supported_public",
    notes: "Public video pages supported.",
  },
  kuaishou: {
    platform: "kuaishou",
    status: "supported_public",
    notes: "Public short-video pages supported.",
  },
  reddit: {
    platform: "reddit",
    status: "supported_public",
    notes: "Public Reddit-hosted videos supported.",
  },
  instagram: {
    platform: "instagram",
    status: "supported_auth_optional",
    notes: "Public reels supported best-effort. Login walls route to needs_auth.",
  },
  xiaohongshu: {
    platform: "xiaohongshu",
    status: "supported_fragile",
    notes: "Public notes supported best-effort. CAPTCHA or anti-bot may fail fast.",
  },
};

const unsupportedCapability: PlatformCapabilityRecord = {
  platform: "unsupported",
  status: "unsupported",
  notes: "The submitted host is not in the supported extractor list.",
};

function stripTrackingParams(url: URL) {
  for (const key of [...url.searchParams.keys()]) {
    if (
      key.startsWith("utm_") ||
      key === "feature" ||
      key === "si" ||
      key === "share" ||
      key === "spm_id_from"
    ) {
      url.searchParams.delete(key);
    }
  }
}

function normalizeYouTubeUrl(url: URL): URL {
  if (url.hostname === "youtu.be") {
    const videoId = url.pathname.replace("/", "");
    url.hostname = "www.youtube.com";
    url.pathname = "/watch";
    url.search = "";
    url.searchParams.set("v", videoId);
  }
  if (url.hostname === "m.youtube.com") {
    url.hostname = "www.youtube.com";
  }
  return url;
}

function trimTrailingUrlPunctuation(url: string) {
  return url.replace(/[),，。！!】》〉」』]+$/u, "");
}

export function extractSourceUrl(input: string) {
  const trimmed = input.trim();
  if (!trimmed) {
    return trimmed;
  }

  try {
    new URL(trimmed);
    return trimmed;
  } catch {}

  const match = trimmed.match(/https?:\/\/[^\s]+/u);
  if (!match) {
    return trimmed;
  }

  return trimTrailingUrlPunctuation(match[0]);
}

export function normalizeVideoUrl(input: string): string {
  const trimmed = extractSourceUrl(input);
  const url = new URL(trimmed);

  url.hash = "";
  stripTrackingParams(url);
  normalizeYouTubeUrl(url);

  if (url.pathname !== "/") {
    url.pathname = url.pathname.replace(/\/+$/, "");
  }

  return url.toString();
}

export function buildSourceFingerprint(platform: string, normalizedUrl: string) {
  const lastSegment = normalizedUrl.split("/").filter(Boolean).pop() ?? normalizedUrl;
  return `${platform}:${lastSegment}`;
}

export function detectPlatform(sourceUrl: string) {
  let normalizedUrl: string;

  try {
    normalizedUrl = normalizeVideoUrl(sourceUrl);
  } catch {
    return {
      platform: "unsupported" as const,
      normalizedUrl: sourceUrl.trim(),
      capability: unsupportedCapability,
    };
  }

  const url = new URL(normalizedUrl);
  const hostname = url.hostname.replace(/^www\./, "");

  const mapping: Array<[boolean, SupportedPlatform]> = [
    [hostname === "youtube.com" || hostname === "youtu.be", "youtube"],
    [hostname === "x.com" || hostname === "twitter.com", "x"],
    [hostname === "douyin.com" || hostname.endsWith(".douyin.com"), "douyin"],
    [hostname === "kuaishou.com" || hostname.endsWith(".kuaishou.com"), "kuaishou"],
    [hostname === "reddit.com" || hostname.endsWith(".reddit.com"), "reddit"],
    [hostname === "instagram.com" || hostname.endsWith(".instagram.com"), "instagram"],
    [
      hostname === "xiaohongshu.com" ||
        hostname.endsWith(".xiaohongshu.com") ||
        hostname === "xhslink.com",
      "xiaohongshu",
    ],
  ];

  const match = mapping.find(([predicate]) => predicate);
  if (!match) {
    return {
      platform: "unsupported" as const,
      normalizedUrl,
      capability: unsupportedCapability,
    };
  }

  const platform = match[1];

  return {
    platform,
    normalizedUrl,
    capability: platformCapabilities[platform],
  };
}
