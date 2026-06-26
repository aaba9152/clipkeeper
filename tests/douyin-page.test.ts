import { afterEach, describe, expect, test, vi } from "vitest";

import { extractDouyinMediaFromPage } from "@/worker/src/douyin-page";

describe("extractDouyinMediaFromPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("extracts a playable media url from douyin page html", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        url: "https://www.douyin.com/video/7647788277201669382",
        text: async () => `
          <html>
            <head><title>真实标题 - 抖音</title></head>
            <body>
              <script>
                window.__DATA__ = {"playAddr":"https:\\/\\/aweme.snssdk.com\\/aweme\\/v1\\/playwm\\/?video_id=abc&ratio=720p"};
              </script>
            </body>
          </html>
        `,
      })),
    );

    await expect(
      extractDouyinMediaFromPage("https://v.douyin.com/demo/"),
    ).resolves.toEqual({
      title: "真实标题",
      mediaUrl: "https://aweme.snssdk.com/aweme/v1/play/?video_id=abc&ratio=720p",
      extension: "mp4",
    });
  });

  test("tries canonical and mobile item urls when a share page exposes only item id", async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      url,
      text: async () =>
        url.includes("m.douyin.com/share/video/7647788277201669382")
          ? `<title>手机页标题 - 抖音</title><script>var src="https://v3-dy-o.zjcdn.bytevod.com/obj/tos-cn-v-2774/real";</script>`
          : `<title>落地页 - 抖音</title><script>{"aweme_id":"7647788277201669382"}</script>`,
    }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      extractDouyinMediaFromPage("https://v.douyin.com/demo/"),
    ).resolves.toEqual({
      title: "手机页标题",
      mediaUrl: "https://v3-dy-o.zjcdn.bytevod.com/obj/tos-cn-v-2774/real",
      extension: "mp4",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://m.douyin.com/share/video/7647788277201669382",
      expect.objectContaining({
        headers: expect.objectContaining({
          "user-agent": expect.any(String),
        }),
      }),
    );
  });
});
