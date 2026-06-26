import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { SupportedPlatform } from "@/lib/types";

export async function materializeCookieFile(
  platform: SupportedPlatform,
  payload: string,
) {
  const directory = await mkdtemp(join(tmpdir(), `clipkeeper-session-${platform}-`));
  const filePath = join(directory, "cookies.txt");

  await writeFile(filePath, payload, "utf8");

  return {
    filePath,
    cleanup: () => rm(directory, { recursive: true, force: true }),
  };
}
