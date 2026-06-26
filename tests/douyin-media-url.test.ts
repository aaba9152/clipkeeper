import { describe, expect, test } from "vitest";

import {
  isLikelyDouyinWatermarkUrl,
  preferDouyinNoWatermarkUrl,
  toDouyinNoWatermarkUrl,
} from "@/worker/src/douyin-media-url";

describe("douyin media url helpers", () => {
  test("rewrites playwm urls to play urls", () => {
    expect(
      toDouyinNoWatermarkUrl(
        "https://aweme.snssdk.com/aweme/v1/playwm/?video_id=abc&ratio=720p",
      ),
    ).toBe("https://aweme.snssdk.com/aweme/v1/play/?video_id=abc&ratio=720p");
  });

  test("detects watermark playback urls", () => {
    expect(
      isLikelyDouyinWatermarkUrl("https://aweme.snssdk.com/aweme/v1/playwm/?video_id=abc"),
    ).toBe(true);
    expect(
      isLikelyDouyinWatermarkUrl("https://aweme.snssdk.com/aweme/v1/play/?video_id=abc"),
    ).toBe(false);
  });

  test("prefers no-watermark candidates", () => {
    expect(
      preferDouyinNoWatermarkUrl([
        "https://aweme.snssdk.com/aweme/v1/playwm/?video_id=abc",
        "https://v26-web.douyinvod.com/video/real.mp4",
      ]),
    ).toBe("https://aweme.snssdk.com/aweme/v1/play/?video_id=abc");
  });
});
