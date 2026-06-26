import { mkdtemp, rm } from "node:fs/promises";
import { accessSync, constants } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { parseDouyinBrowserResult } from "@/worker/src/download-plan";

const BROWSER_CANDIDATES = [
  process.env.HEADLESS_BROWSER_PATH,
  process.env.BROWSER_EXECUTABLE_PATH,
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean) as string[];

const DEFAULT_TIMEOUT_MS = 20_000;
const POLL_INTERVAL_MS = 500;
const DOUYIN_RESOURCE_URL_PATTERN =
  /https:\/\/.+(\.mp4(\?|$)|douyinvod|bytevod|playwm|\/play(?:\/|\?|$)|tos-cn-v-2774)/i;
const DESKTOP_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36";
const MOBILE_USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

type BrowserEvaluateResult = {
  title?: string | null;
  currentSrc?: string | null;
  videoSrc?: string | null;
};

type BrowserSnapshot = BrowserEvaluateResult & {
  href?: string;
  text?: string;
  resourceUrls?: string[];
  videoCandidates?: Array<{
    currentSrc?: string | null;
    videoSrc?: string | null;
    area?: number;
    isVisible?: boolean;
  }>;
};

type BrowserProfile = {
  name: "desktop" | "mobile";
  width: number;
  height: number;
  deviceScaleFactor: number;
  mobile: boolean;
  userAgent: string;
  platform: string;
};

const BROWSER_PROFILES: BrowserProfile[] = [
  {
    name: "desktop",
    width: 1440,
    height: 960,
    deviceScaleFactor: 1,
    mobile: false,
    userAgent: DESKTOP_USER_AGENT,
    platform: "macOS",
  },
  {
    name: "mobile",
    width: 390,
    height: 844,
    deviceScaleFactor: 3,
    mobile: true,
    userAgent: MOBILE_USER_AGENT,
    platform: "iPhone",
  },
];

type PendingRequest = {
  method: string;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

class DevToolsSession {
  private socket: WebSocket | null = null;
  private nextId = 0;
  private readonly pending = new Map<number, PendingRequest>();
  private readonly eventListeners = new Set<(message: Record<string, unknown>) => void>();

  constructor(private readonly browserWsUrl: string) {}

  async connect() {
    const socket = new WebSocket(this.browserWsUrl);
    this.socket = socket;

    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as {
        id?: number;
        error?: { message?: string };
        result?: unknown;
      };

      if (!message.id) {
        this.emitEvent(message as Record<string, unknown>);
        return;
      }

      const pending = this.pending.get(message.id);
      if (!pending) {
        return;
      }

      clearTimeout(pending.timer);
      this.pending.delete(message.id);

      if (message.error) {
        pending.reject(
          new Error(message.error.message || `DevTools ${pending.method} failed.`),
        );
        return;
      }

      pending.resolve(message.result);
    };

    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve();
      socket.onerror = () => reject(new Error("Failed to connect to the Chrome DevTools endpoint."));
    });
  }

  async send<T>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = DEFAULT_TIMEOUT_MS,
    sessionId?: string,
  ): Promise<T> {
    if (!this.socket) {
      throw new Error("DevTools session is not connected.");
    }

    const id = ++this.nextId;
    this.socket.send(JSON.stringify({ id, method, params, sessionId }));

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timed out waiting for DevTools ${method}.`));
      }, timeoutMs);

      this.pending.set(id, {
        method,
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });
    });
  }

  close() {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(`DevTools ${pending.method} was interrupted.`));
    }
    this.pending.clear();
    this.socket?.close();
    this.socket = null;
  }

  onEvent(listener: (message: Record<string, unknown>) => void) {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  private emitEvent(message: Record<string, unknown>) {
    for (const listener of this.eventListeners) {
      listener(message);
    }
  }
}

function resolveBrowserExecutablePath() {
  const executablePath = BROWSER_CANDIDATES.find((candidate) => {
    try {
      accessSync(candidate, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });

  if (!executablePath) {
    throw new Error(
      "No headless browser executable was found. Set HEADLESS_BROWSER_PATH to Chrome or Chromium.",
    );
  }

  return executablePath;
}

async function launchHeadlessBrowser() {
  const executablePath = resolveBrowserExecutablePath();
  const userDataDir = await mkdtemp(join(tmpdir(), "clipkeeper-douyin-browser-"));
  const browserArgs = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-features=Translate,OptimizationHints,MediaRouter",
    "--mute-audio",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ];

  const child = spawn(executablePath, browserArgs, {
    stdio: ["ignore", "ignore", "pipe"],
  });

  let stderr = "";
  const wsUrl = await new Promise<string>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Chrome did not expose a DevTools endpoint.\n${stderr}`));
    }, DEFAULT_TIMEOUT_MS);

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on (ws:\/\/\S+)/);
      if (!match) {
        return;
      }

      clearTimeout(timeout);
      resolve(match[1]);
    });

    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    child.on("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`Chrome exited before exposing DevTools (code ${code ?? "unknown"}).\n${stderr}`));
    });
  });

  return {
    child,
    wsUrl,
    userDataDir,
  };
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function extractDouyinMediaWithBrowser(sourceUrl: string) {
  const launched = await launchHeadlessBrowser();
  const devtools = new DevToolsSession(launched.wsUrl);
  const networkResourceUrls: string[] = [];

  try {
    await devtools.connect();

    const browserSession = await devtools.send<{
      targetId: string;
    }>("Target.createTarget", { url: "about:blank" });
    const attachment = await devtools.send<{
      sessionId: string;
    }>("Target.attachToTarget", {
      targetId: browserSession.targetId,
      flatten: true,
    });

    const page = createPageSession(devtools, attachment.sessionId);
    const removeNetworkListener = devtools.onEvent((message) => {
      const method = typeof message.method === "string" ? message.method : "";
      if (!method.startsWith("Network.")) {
        return;
      }

      const params = message.params as
        | {
            request?: { url?: string };
            response?: { url?: string };
          }
        | undefined;
      const candidateUrl = params?.response?.url ?? params?.request?.url;
      if (candidateUrl && DOUYIN_RESOURCE_URL_PATTERN.test(candidateUrl)) {
        networkResourceUrls.push(candidateUrl);
      }
    });
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Network.enable");

    let snapshot: BrowserSnapshot | null = null;
    let lastError: unknown;
    for (const profile of BROWSER_PROFILES) {
      networkResourceUrls.length = 0;
      try {
        await configureBrowserProfile(page, profile);
        await page.send("Page.navigate", { url: sourceUrl });
        snapshot = await pollForBrowserSnapshot(page, () => networkResourceUrls);
        break;
      } catch (error) {
        lastError = error;
      }
    }
    removeNetworkListener();

    if (!snapshot) {
      throw lastError instanceof Error ? lastError : new Error(String(lastError));
    }

    await devtools
      .send("Target.closeTarget", { targetId: browserSession.targetId })
      .catch(() => {});

    return parseDouyinBrowserResult(snapshot);
  } finally {
    devtools.close();
    launched.child.kill("SIGTERM");
    await rm(launched.userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function configureBrowserProfile(
  page: ReturnType<typeof createPageSession>,
  profile: BrowserProfile,
) {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width: profile.width,
    height: profile.height,
    deviceScaleFactor: profile.deviceScaleFactor,
    mobile: profile.mobile,
  });
  await page.send("Network.setUserAgentOverride", {
    userAgent: profile.userAgent,
    acceptLanguage: "zh-CN,zh;q=0.9,en;q=0.8",
    platform: profile.platform,
  });
}

function createPageSession(devtools: DevToolsSession, sessionId: string) {
  return {
    send<T>(method: string, params: Record<string, unknown> = {}) {
      return devtools.send<T>(method, params, DEFAULT_TIMEOUT_MS, sessionId);
    },
    async evaluate(expression: string) {
      const response = await devtools.send<{
        result: {
          value?: BrowserSnapshot;
        };
      }>(
        "Runtime.evaluate",
        {
          expression,
          returnByValue: true,
        },
        DEFAULT_TIMEOUT_MS,
        sessionId,
      );

      return response.result.value;
    },
  };
}

async function pollForBrowserSnapshot(
  page: ReturnType<typeof createPageSession>,
  getNetworkResourceUrls: () => string[] = () => [],
): Promise<BrowserSnapshot> {
  const startedAt = Date.now();
  let latestSnapshot: BrowserSnapshot | undefined;

  while (Date.now() - startedAt < DEFAULT_TIMEOUT_MS) {
    latestSnapshot = await page.evaluate(`(() => {
      const resourcePattern = /(\\.mp4(?:\\?|$)|douyinvod|bytevod|playwm|\\/play(?:\\/|\\?|$)|tos-cn-v-2774)/i;
      const urlPattern = /https?:\\\\/\\\\/[^"'\\\\\\s<>]+(?:\\.mp4(?:\\?[^"'\\\\\\s<>]*)?|[^"'\\\\\\s<>]*(?:douyinvod|bytevod|playwm|tos-cn-v-2774|\\\\/play(?:\\\\/|\\\\?))[^"'\\\\\\s<>]*)/gi;
      const videos = Array.from(document.querySelectorAll("video"));
      const video = videos[0];
      const htmlMediaUrls = Array.from(document.documentElement.innerHTML.matchAll(urlPattern))
        .map((match) => match[0].replace(/\\\\u002F/g, "/").replace(/&amp;/g, "&"))
        .filter((entry) => resourcePattern.test(entry))
        .slice(-50);
      return {
        title: document.title,
        href: location.href,
        text: document.body.innerText.slice(0, 400),
        currentSrc: video?.currentSrc || null,
        videoSrc: video?.src || null,
        resourceUrls: performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((entry) => resourcePattern.test(entry))
          .concat(htmlMediaUrls)
          .slice(-80),
        videoCandidates: videos.map((item) => ({
          currentSrc: item.currentSrc || null,
          videoSrc: item.src || null,
          area: item.clientWidth * item.clientHeight,
          isVisible: Boolean(item.offsetWidth || item.offsetHeight || item.getClientRects().length),
        })),
      };
    })()`);

    if (latestSnapshot) {
      latestSnapshot.resourceUrls = [
        ...new Set([
          ...(latestSnapshot.resourceUrls ?? []),
          ...getNetworkResourceUrls(),
        ]),
      ].slice(-100);
    }

    if (latestSnapshot) {
      try {
        parseDouyinBrowserResult(latestSnapshot);
        return latestSnapshot;
      } catch {}
    }

    await sleep(POLL_INTERVAL_MS);
  }

  const context = latestSnapshot?.text ? `\n${latestSnapshot.text}` : "";
  throw new Error(
    `Douyin browser fallback timed out before the page exposed a video URL.${context}`,
  );
}
