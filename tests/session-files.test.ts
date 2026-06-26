import { constants } from "node:fs";
import { access, readFile } from "node:fs/promises";

import { afterEach, describe, expect, test } from "vitest";

import { materializeCookieFile } from "@/worker/src/session-files";

const cleanupCallbacks: Array<() => Promise<void>> = [];

afterEach(async () => {
  const callbacks = cleanupCallbacks.splice(0);
  await Promise.allSettled(callbacks.map((callback) => callback()));
});

describe("session-files", () => {
  test("writes and cleans up a temp cookie file", async () => {
    const session = await materializeCookieFile("youtube", "cookie=abc");
    cleanupCallbacks.push(session.cleanup);

    expect(session.filePath).toContain("clipkeeper-session-youtube-");
    await expect(readFile(session.filePath, "utf8")).resolves.toBe("cookie=abc");

    await expect(session.cleanup()).resolves.toBeUndefined();
    cleanupCallbacks.pop();
    await expect(access(session.filePath, constants.F_OK)).rejects.toThrow();
  });
});
