import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  closeSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const OXLINT_BIN = path.join(ROOT, "node_modules", "oxlint", "bin", "oxlint");
const OFF = new Set([
  "typescript/prefer-readonly-parameter-types",
  "typescript/explicit-function-return-type",
  "typescript/explicit-module-boundary-types",
  "typescript/explicit-member-accessibility",
]);

describe("typescript-strict preset", () => {
  test("makes every oxlint typescript rule an error", () => {
    const strict = JSON.parse(
      readFileSync(
        path.join(ROOT, "presets", "typescript-strict.json"),
        "utf8",
      ),
    );
    const typescriptRules = (
      JSON.parse(listRules()) as { scope: string; value: string }[]
    )
      .filter((rule) => rule.scope === "typescript")
      .map((rule) => `typescript/${rule.value}`)
      .toSorted();
    expect(Object.keys(strict.rules).toSorted()).toEqual(typescriptRules);
    for (const rule of typescriptRules) {
      const expected = OFF.has(rule)
        ? "off"
        : rule === "typescript/consistent-type-definitions"
          ? ["error", "type"]
          : "error";
      expect(strict.rules[rule], rule).toEqual(expected);
    }
  });
});

// Workaround: the listing is about 230 KB; through a pipe that the runner leaves non-blocking, oxlint's
// writes past the 64 KB pipe buffer fail with EAGAIN on Linux and the JSON arrives cut. A file never blocks.
function listRules(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "oxlint-rules-"));
  const file = path.join(dir, "rules.json");
  const out = openSync(file, "w");
  try {
    const run = spawnSync(
      process.execPath,
      [OXLINT_BIN, "--rules", "--format", "json"],
      { stdio: ["ignore", out, "pipe"], encoding: "utf8" },
    );
    expect(run.status, run.stderr).toBe(0);
    return readFileSync(file, "utf8");
  } finally {
    closeSync(out);
    rmSync(dir, { recursive: true, force: true });
  }
}
