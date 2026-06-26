import { describe, expect, test, vi } from "vitest";

import {
  getPlatformStrategy,
  instagramStrategy,
  redditStrategy,
  xStrategy,
  xiaohongshuStrategy,
  youtubeStrategy,
} from "@/worker/src/platforms";

describe("platform strategy registry", () => {
  test("returns dedicated strategies for youtube, reddit, x, and instagram", () => {
    expect(getPlatformStrategy("youtube")).toBe(youtubeStrategy);
    expect(getPlatformStrategy("reddit")).toBe(redditStrategy);
    expect(getPlatformStrategy("x")).toBe(xStrategy);
    expect(getPlatformStrategy("instagram")).toBe(instagramStrategy);
  });

  test("exposes the required strategy shape and falls back to null for unknown platforms", () => {
    for (const strategy of [youtubeStrategy, redditStrategy, xStrategy, instagramStrategy]) {
      expect(strategy.platform).toBeTypeOf("string");
      expect(strategy.probe).toBeTypeOf("function");
      expect(strategy.getYtDlpExtraArgs).toBeTypeOf("function");
      expect(strategy.classifyFailure).toBeTypeOf("function");
    }

    expect(getPlatformStrategy("unsupported")).toBeNull();
  });

  test("lets an explicit credential file replace browser-cookie discovery", async () => {
    vi.stubEnv("YT_DLP_COOKIES_FROM_BROWSER", "chrome");

    await expect(
      youtubeStrategy.getYtDlpExtraArgs("/tmp/cookies.txt"),
    ).resolves.toEqual([
      "--cookies",
      "/tmp/cookies.txt",
      "-f",
      "bestvideo*+bestaudio/best",
      "-S",
      "res,tbr,filesize,fps",
      "--format-sort-force",
      "--merge-output-format",
      "mp4",
      "--remux-video",
      "mp4",
    ]);

    vi.unstubAllEnvs();
  });

  test("keeps explicit cookie files for x strategy yt-dlp execution", async () => {
    await expect(
      xStrategy.getYtDlpExtraArgs("/tmp/x-cookies.txt"),
    ).resolves.toEqual([
      "--cookies",
      "/tmp/x-cookies.txt",
      "-f",
      "bestvideo*+bestaudio/best",
      "-S",
      "res,tbr,filesize,fps",
      "--format-sort-force",
      "--merge-output-format",
      "mp4",
      "--remux-video",
      "mp4",
    ]);
  });

  test("uses browser cookies for instagram and xiaohongshu strategies", async () => {
    vi.stubEnv("YT_DLP_COOKIES_FROM_BROWSER", "chrome");

    const expectedArgs = [
      "--cookies-from-browser",
      "chrome",
      "-f",
      "bestvideo*+bestaudio/best",
      "-S",
      "res,tbr,filesize,fps",
      "--format-sort-force",
      "--merge-output-format",
      "mp4",
      "--remux-video",
      "mp4",
    ];

    await expect(instagramStrategy.getYtDlpExtraArgs()).resolves.toEqual(expectedArgs);
    await expect(xiaohongshuStrategy.getYtDlpExtraArgs()).resolves.toEqual(expectedArgs);

    vi.unstubAllEnvs();
  });

  test("maps x tweets without extractable video to unsupported content", () => {
    expect(
      xStrategy.classifyFailure({
        stage: "worker",
        stderr: "ERROR: [twitter] 1912345678901234567: No video could be found in this tweet",
        stdout: "",
      }),
    ).toEqual({
      status: "failed",
      reasonCode: "unsupported_content",
      retryable: false,
      message: "这条 X 链接当前没有可提取的视频媒体。",
    });
  });

  test("maps instagram load failures to needs_auth", () => {
    expect(
      instagramStrategy.classifyFailure({
        stage: "probe",
        stderr: "ERROR: [Instagram] Cx12345: Unable to load post because login required.",
        stdout: "",
      }),
    ).toEqual({
      status: "needs_auth",
      reasonCode: "needs_auth",
      retryable: false,
      message: "Instagram 需要可用的登录态。",
    });
  });
});
