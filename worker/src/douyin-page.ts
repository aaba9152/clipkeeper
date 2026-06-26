import type { DirectDownloadProbeResult } from "@/worker/src/download-plan";
import { preferDouyinNoWatermarkUrl } from "@/worker/src/douyin-media-url";

const REQUEST_TIMEOUT_MS = 15_000;
const DESKTOP_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36";
const MOBILE_USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const MEDIA_URL_PATTERN =
  /https?:\/\/[^"'\\\s<>]+(?:\.mp4(?:\?[^"'\\\s<>]*)?|[^"'\\\s<>]*(?:douyinvod|bytevod|playwm|tos-cn-v-2774|\/play(?:\/|\?))[^"'\\\s<>]*)/gi;
const ITEM_ID_PATTERNS = [
  /\/video\/(\d{8,})/,
  /\/note\/(\d{8,})/,
  /(?:aweme_id|item_id|modal_id|video_id)=["']?(\d{8,})/,
  /"aweme_id"\s*:\s*"(\d{8,})"/,
  /"itemId"\s*:\s*"(\d{8,})"/,
];

type FetchResult = {
  finalUrl: string;
  html: string;
};
type CandidateProbeResult =
  | DirectDownloadProbeResult
  | (FetchResult & {
      mediaUrls: string[];
    });

function decodeHtmlEntities(value: string) {
  return value
    .replace(/\\u002F/g, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&")
    .replace(/%5Cu002F/gi, "/")
    .replace(/%2F/gi, "/");
}

function isLikelyPlayableUrl(value: string) {
  return /(douyinvod|bytevod|playwm|tos-cn-v-2774|\/play(?:\/|\?)|\.mp4(?:\?|$))/i.test(
    value,
  );
}

function cleanMediaUrl(value: string) {
  return decodeHtmlEntities(value)
    .replace(/[\\"]+$/g, "")
    .replace(/,$/, "");
}

function unique<T>(values: T[]) {
  return [...new Set(values)];
}

function extractTitle(html: string) {
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const ogTitleMatch = html.match(/property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  return decodeHtmlEntities(ogTitleMatch?.[1] ?? titleMatch?.[1] ?? "抖音视频")
    .replace(/\s*-\s*抖音\s*$/u, "")
    .trim();
}

function extractItemId(input: string) {
  for (const pattern of ITEM_ID_PATTERNS) {
    const match = input.match(pattern);
    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

function extractMediaUrls(html: string) {
  const decoded = decodeHtmlEntities(html);
  return unique(
    Array.from(decoded.matchAll(MEDIA_URL_PATTERN))
      .map((match) => cleanMediaUrl(match[0]))
      .filter((entry) => entry.startsWith("https://"))
      .filter(isLikelyPlayableUrl),
  );
}

async function fetchText(url: string, userAgent: string): Promise<FetchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      redirect: "follow",
      headers: {
        accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
        "cache-control": "no-cache",
        pragma: "no-cache",
        "user-agent": userAgent,
      },
      signal: controller.signal,
    });

    const html = await response.text();
    return {
      finalUrl: response.url,
      html,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Douyin page probe timed out.");
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function buildCandidateUrls(sourceUrl: string, finalUrl: string, html: string) {
  const itemId = extractItemId(`${sourceUrl}\n${finalUrl}\n${html}`);
  const candidates = [sourceUrl, finalUrl];

  if (itemId) {
    candidates.push(
      `https://www.douyin.com/video/${itemId}`,
      `https://m.douyin.com/share/video/${itemId}`,
    );
  }

  return unique(candidates);
}

async function probeCandidateUrl(url: string, userAgent: string): Promise<CandidateProbeResult> {
  const result = await fetchText(url, userAgent);
  const mediaUrls = extractMediaUrls(result.html);
  const mediaUrl = preferDouyinNoWatermarkUrl(mediaUrls);
  if (mediaUrl) {
    return {
      title: extractTitle(result.html),
      mediaUrl,
      extension: "mp4" as const,
    };
  }

  return {
    ...result,
    mediaUrls,
  };
}

function isDirectDownloadProbeResult(
  result: CandidateProbeResult,
): result is DirectDownloadProbeResult {
  return "mediaUrl" in result && typeof result.mediaUrl === "string";
}

export async function extractDouyinMediaFromPage(
  sourceUrl: string,
): Promise<DirectDownloadProbeResult> {
  const firstPass = await fetchText(sourceUrl, DESKTOP_USER_AGENT);
  const candidateUrls = buildCandidateUrls(sourceUrl, firstPass.finalUrl, firstPass.html);
  const userAgents = [DESKTOP_USER_AGENT, MOBILE_USER_AGENT];
  let lastError: unknown;

  for (const candidateUrl of candidateUrls) {
    for (const userAgent of userAgents) {
      try {
        const result = await probeCandidateUrl(candidateUrl, userAgent);
        if (isDirectDownloadProbeResult(result)) {
          return result;
        }
      } catch (error) {
        lastError = error;
      }
    }
  }

  if (extractItemId(`${firstPass.finalUrl}\n${firstPass.html}`) === null) {
    throw new Error("Douyin page probe did not resolve to a concrete video item.");
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Douyin page probe did not expose a playable video URL.");
}
