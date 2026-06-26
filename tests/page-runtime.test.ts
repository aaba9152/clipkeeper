import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

describe("home page runtime mode", () => {
  test("forces the dashboard page to render dynamically", () => {
    const source = readFileSync("app/page.tsx", "utf8");

    expect(source).toContain('export const dynamic = "force-dynamic"');
  });
});
