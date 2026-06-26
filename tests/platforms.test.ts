import {
  detectPlatform,
  normalizeVideoUrl,
  platformCapabilities,
  type SupportedPlatform,
} from "@/lib/platforms";

describe("platform detection", () => {
  test("normalizes shortened xiaohongshu links before detection", () => {
    const normalized = normalizeVideoUrl(" https://xhslink.com/a/AbCd12?share=1 ");

    expect(normalized).toBe("https://xhslink.com/a/AbCd12");
  });

  test.each<[string, SupportedPlatform]>([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube"],
    ["https://x.com/example/status/1234567890", "x"],
    ["https://www.douyin.com/video/123456", "douyin"],
    ["https://www.kuaishou.com/short-video/123456", "kuaishou"],
    ["https://www.reddit.com/r/videos/comments/abc123/demo/", "reddit"],
    ["https://www.instagram.com/reel/Cx12345/", "instagram"],
    ["https://www.xiaohongshu.com/explore/660000000000000000000000", "xiaohongshu"],
  ])("detects %s as %s", (url, expectedPlatform) => {
    const detection = detectPlatform(url);

    expect(detection.platform).toBe(expectedPlatform);
    expect(detection.capability.status).not.toBe("unsupported");
  });

  test("marks unsupported hosts explicitly", () => {
    const detection = detectPlatform("https://example.com/video/123");

    expect(detection.platform).toBe("unsupported");
    expect(detection.capability.status).toBe("unsupported");
  });

  test("exposes xiaohongshu as fragile support", () => {
    expect(platformCapabilities.xiaohongshu.status).toBe("supported_fragile");
  });
});
