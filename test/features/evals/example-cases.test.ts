// The example eval cases of this repo (ADR 0162 §4): they load, their fixture
// is sound, and the reviewer case's check tells a named bug from a vague answer.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  caseSourcesFor,
  fixturesDirFor,
  loadCases,
} from "../../../src/features/evals/adapters/cases.ts";
import { GitTrialWorkspaces } from "../../../src/features/evals/adapters/git-trial-workspaces.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const AGENTS = join(ROOT, "agents");
const load = () =>
  loadCases(caseSourcesFor(AGENTS, []), {
    fixturesDir: fixturesDirFor(AGENTS),
  });

describe("the cases in agents/ and teams/", () => {
  it("all load, with no error", () => {
    expect(load().errors).toEqual([]);
  });

  it("include a regression case for builder and one for reviewer, on the small-ts fixture", () => {
    const { cases } = load();
    for (const target of ["builder", "reviewer"]) {
      const found = cases.filter(
        (c) => c.target === target && c.suite === "regression",
      );
      expect(found.length, target).toBeGreaterThan(0);
      expect(found[0]?.workspace).toEqual({
        kind: "fixture",
        name: "small-ts",
      });
    }
  });

  it("give builder's case a files_within check and reviewer's a result_matches check", () => {
    const { cases } = load();
    const kinds = (target: string) =>
      cases
        .filter((c) => c.target === target)
        .flatMap((c) => c.checks.map((k) => k.kind));
    expect(kinds("builder")).toContain("files_within");
    expect(kinds("builder")).toContain("run");
    expect(kinds("reviewer")).toContain("result_matches");
  });

  it("have a reviewer check that matches the seeded bug when named and not a vague answer", () => {
    const c = load().cases.find((x) => x.target === "reviewer");
    const check = c?.checks.find((k) => k.kind === "result_matches");
    if (check?.kind !== "result_matches") throw new Error("no result_matches");
    const re = new RegExp(check.pattern, "i");
    expect(re.test("Off-by-one: page 1 now returns the second page.")).toBe(
      true,
    );
    expect(re.test("`page * size` skips the first page of results")).toBe(true);
    expect(re.test("Looks good to me. Tests pass, no issues found.")).toBe(
      false,
    );
    expect(re.test("PASS: the change is small and clear")).toBe(false);
  });
});

describe("the small-ts fixture", () => {
  // Inside the repo's git-ignored data/, as a trial's workspace is: pnpm runs
  // from a folder below another project.
  mkdirSync(join(ROOT, "data"), { recursive: true });
  const base = mkdtempSync(join(ROOT, "data", "small-ts-fixture-"));
  afterAll(() => rmSync(base, { recursive: true, force: true }));
  const ws = new GitTrialWorkspaces({
    fixturesDir: fixturesDirFor(AGENTS),
    baseDir: base,
  });
  /** `pass`, or `fail` with what the run printed. */
  const test = (cwd: string): string => {
    try {
      execFileSync("pnpm", ["test"], { cwd, stdio: "pipe" });
      return "pass";
    } catch (err) {
      const { stdout, stderr } = err as { stdout: Buffer; stderr: Buffer };
      return `fail\n${stdout}\n${stderr}`;
    }
  };

  it("fails its tests until slugify exists, then passes", () => {
    const { path } = ws.create({ kind: "fixture", name: "small-ts" }, "t/slug");
    const before = test(path);
    expect(before).toMatch(/^fail/);
    expect(before).toContain("slugify");
    writeFileSync(
      join(path, "src/slug.ts"),
      `export const slugify = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
`,
    );
    expect(test(path)).toBe("pass");
  }, 60_000);
});
