import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, test, vi } from "vitest";

const tempDirs: string[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe("transcribeVideoToText", () => {
  test("skips transcription when whisper is not installed", async () => {
    vi.stubEnv("WHISPER_PATH", "/missing/whisper");
    const { transcribeVideoToText } = await import("@/lib/transcription");

    await expect(
      transcribeVideoToText({
        videoPath: "/tmp/demo.mp4",
        outputDir: "/tmp",
      }),
    ).resolves.toMatchObject({
      status: "skipped",
      reason: "本机未安装 Whisper。",
    });
  });

  test("reads the generated transcript file when whisper succeeds", async () => {
    const dir = await mkdtemp(join(tmpdir(), "clipkeeper-transcript-"));
    tempDirs.push(dir);
    const whisperPath = join(dir, "whisper");
    const videoPath = join(dir, "demo.mp4");
    await writeFile(videoPath, "video");
    await writeFile(
      whisperPath,
      `#!/bin/sh\nprintf '转写完成' > "${join(dir, "demo.txt")}"\n`,
      { mode: 0o755 },
    );
    vi.stubEnv("WHISPER_PATH", whisperPath);

    const { transcribeVideoToText } = await import("@/lib/transcription");

    await expect(
      transcribeVideoToText({
        videoPath,
        outputDir: dir,
      }),
    ).resolves.toEqual({
      status: "completed",
      text: "转写完成",
      filePath: join(dir, "demo.txt"),
    });
  });
});
