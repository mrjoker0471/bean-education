import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const scripts = [
  "scripts/ops/publish/lib.sh",
  "scripts/ops/publish/push-verify.sh",
  "scripts/ops/publish/pr-verify.sh",
  "scripts/ops/publish/checkpoint.sh",
];

describe("ops publishing toolkit", () => {
  for (const f of scripts) {
    test(`${f} exists and passes bash -n parse`, () => {
      const src = readFileSync(f, "utf8");
      expect(src.length).toBeGreaterThan(0);
      execFileSync("bash", ["-n", f]);
    });

    test(`${f} contains no force-push or main-direct-push capability`, () => {
      const src = readFileSync(f, "utf8");
      expect(/--force|--force-with-lease|-f\s+origin/.test(src)).toBe(false);
      expect(/git\s+push\s+origin\s+refs\/heads\/main|git\s+push\s+origin\s+main(?![\w/-])/.test(src)).toBe(false);
    });
  }

  test("push-verify enforces test-before-publish", () => {
    const src = readFileSync("scripts/ops/publish/push-verify.sh", "utf8");
    expect(src).toContain("--tests");
    expect(src).toContain("refusing to push without tests");
  });

  test("lib refuses main-branch operations and fails closed without auth", () => {
    const src = readFileSync("scripts/ops/publish/lib.sh", "utf8");
    expect(src).toContain("refusing to operate directly on");
    expect(src).toContain("require_auth");
    expect(src).toContain("fail-closed, no publish");
  });

  test("pr-verify keeps PRs open and verifies exact head", () => {
    const src = readFileSync("scripts/ops/publish/pr-verify.sh", "utf8");
    expect(src).toContain("OPEN and UNMERGED");
    expect(src).toContain("headRefOid");
  });

  test("checkpoint writes append-only verified bundles", () => {
    const src = readFileSync("scripts/ops/publish/checkpoint.sh", "utf8");
    expect(src).toContain("bundle verify");
    expect(src).toContain(">> \"$MANIFEST\"");
    expect(src).toContain("bundle_sha256");
  });
});
