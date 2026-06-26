import { normalizeVideoUrl } from "@/lib/platforms";
import { classifyProbeFailure, classifyWorkerFailure } from "@/worker/src/classify";
import { buildYtDlpExtraArgs, probeWithYtDlp } from "@/worker/src/extract-video";
import type { PlatformStrategy } from "@/worker/src/platforms/base";

const SHORT_LINK_HOSTS = new Set(["xhslink.com"]);
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36";
const MAX_REDIRECT_HOPS = 5;
const REDIRECT_TIMEOUT_MS = 15_000;

function getNormalizedPathname(url: URL) {
  if (url.pathname === "/") {
    return url.pathname;
  }

  return url.pathname.replace(/\/+$/, "");
}

function isXiaohongshuCanonicalPath(pathname: string) {
  return /^\/(explore|discovery\/item|video)\//.test(pathname);
}

function isXiaohongshuUnsupportedPath(pathname: string) {
  return /\/(album|photo|photos)\//.test(pathname);
}

function isValidationPath(pathname: string, url: URL) {
  return (
    /\/(login|captcha|verification|verify)\b/.test(pathname) ||
    url.searchParams.has("verifyType") ||
    url.searchParams.has("redirectPath")
  );
}

async function resolveRedirectUrl(sourceUrl: string) {
  let currentUrl = sourceUrl;

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REDIRECT_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers: {
          "user-agent": BROWSER_USER_AGENT,
        },
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error("Xiaohongshu share link resolution timed out.");
      }

      throw error;
    } finally {
      clearTimeout(timeout);
    }
    const location = response.headers.get("location");

    if (response.status >= 300 && response.status < 400 && location) {
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error("Xiaohongshu share link resolved to a login validation page.");
    }

    return currentUrl;
  }

  return currentUrl;
}

async function normalizeXiaohongshuSourceUrl(sourceUrl: string) {
  let normalizedUrl = normalizeVideoUrl(sourceUrl);
  let url = new URL(normalizedUrl);
  let resolvedShortLink = false;

  if (SHORT_LINK_HOSTS.has(url.hostname)) {
    resolvedShortLink = true;
    normalizedUrl = normalizeVideoUrl(await resolveRedirectUrl(normalizedUrl));
    url = new URL(normalizedUrl);
  }

  const pathname = getNormalizedPathname(url);
  if (isValidationPath(pathname, url)) {
    throw new Error("Xiaohongshu share link resolved to a login validation page.");
  }

  if (isXiaohongshuUnsupportedPath(pathname)) {
    throw new Error("Xiaohongshu share link resolved to unsupported photo content.");
  }

  if (isXiaohongshuCanonicalPath(pathname)) {
    return normalizedUrl;
  }

  if (resolvedShortLink) {
    throw new Error("Xiaohongshu share link resolved to an unsupported landing page.");
  }

  return normalizedUrl;
}

export const xiaohongshuStrategy: PlatformStrategy = {
  platform: "xiaohongshu",
  probe: ({ sourceUrl, credentialFilePath }) =>
    probeWithYtDlp("xiaohongshu", sourceUrl, credentialFilePath),
  normalizeUrl: normalizeXiaohongshuSourceUrl,
  getYtDlpExtraArgs: (credentialFilePath) =>
    buildYtDlpExtraArgs("xiaohongshu", {}, credentialFilePath),
  classifyFailure: ({ stage, ...logs }) =>
    stage === "worker"
      ? classifyWorkerFailure({
          platform: "xiaohongshu",
          ...logs,
        })
      : classifyProbeFailure({
          platform: "xiaohongshu",
          ...logs,
        }),
};
