import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { outsideDocsOnly } from "../scripts/lib/docs-only.ts";
import { gitRepo } from "./git.ts";

const PACKAGE = {
  name: "pkg",
  description: "a package",
  repository: "https://example.com/pkg.git",
  scripts: { test: "vitest run" },
  dependencies: { zod: "1.0.0" },
};

let dir: string;
let root: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "docs-only-"));
  root = gitRepo(join(dir, "repo"));
  for (const file of [
    "README.md",
    "docs/x.md",
    "web/index.html",
    "web/src/app.ts",
    "agents/a/agent.md",
    "src/a.ts",
  ]) {
    write(file, `base of ${file}\n`);
  }
  writePackage({});
  commit();
  git("update-ref", "refs/remotes/origin/main", "HEAD");
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

function git(...args: string[]): void {
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd: root,
    stdio: "pipe",
  });
}

function write(file: string, content = "changed\n"): void {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), content);
}

function writePackage(change: Record<string, unknown>): void {
  write(
    "package.json",
    `${JSON.stringify({ ...PACKAGE, ...change }, null, 2)}\n`,
  );
}

function commit(): void {
  git("add", "-A");
  git("commit", "-qm", "change");
}

describe("outsideDocsOnly", { timeout: 60_000 }, () => {
  it("is empty when nothing changed", () => {
    expect(outsideDocsOnly(root)).toEqual([]);
  });

  it("is empty when only docs-only files changed, in every state", () => {
    write("NEW.md");
    write("web/index.html");
    commit();
    write("docs/deep/y.md");
    git("add", "docs/deep/y.md");
    write("docs/x.md");
    write("docs/untracked.md");
    writePackage({ name: "other" });

    expect(outsideDocsOnly(root)).toEqual([]);
  });

  it("is empty when only name, description and repository of package.json changed", () => {
    writePackage({ name: "other", description: "other", repository: "other" });
    commit();

    expect(outsideDocsOnly(root)).toEqual([]);
  });

  it.each([
    "src/a.ts",
    "agents/a/agent.md",
    "teams/t.md",
    "workflows/w.md",
    "shared/s.md",
    "plugin/p.md",
    "user/u.md",
    "rules/r.md",
    "web/src/app.ts",
    "sub/README.md",
    "docs.txt",
  ])("names %s as outside", (file) => {
    write(file);

    expect(outsideDocsOnly(root)).toEqual([file]);
  });

  it("sees a committed change", () => {
    write("src/a.ts");
    commit();

    expect(outsideDocsOnly(root)).toEqual(["src/a.ts"]);
  });

  it("sees a staged change", () => {
    write("src/a.ts");
    git("add", "src/a.ts");

    expect(outsideDocsOnly(root)).toEqual(["src/a.ts"]);
  });

  it("sees an unstaged change", () => {
    write("src/a.ts");

    expect(outsideDocsOnly(root)).toEqual(["src/a.ts"]);
  });

  it("still sees a committed change that the working tree reverts", () => {
    write("src/a.ts");
    commit();
    write("src/a.ts", "base of src/a.ts\n");

    expect(outsideDocsOnly(root)).toEqual(["src/a.ts"]);
  });

  it("sees the old path of a file moved into docs", () => {
    git("mv", "src/a.ts", "docs/a.ts");

    expect(outsideDocsOnly(root)).toContain("src/a.ts");
  });

  it("sees the new path of a file moved out of docs", () => {
    git("mv", "docs/x.md", "src/x.md");

    expect(outsideDocsOnly(root)).toEqual(["src/x.md"]);
  });

  it("sees a deleted file", () => {
    rmSync(join(root, "src/a.ts"));

    expect(outsideDocsOnly(root)).toEqual(["src/a.ts"]);
  });

  it.each([
    ["scripts", { scripts: { test: "true" } }],
    ["dependencies", { dependencies: { zod: "2.0.0" } }],
  ])("names package.json when its %s changed in a commit", (_field, change) => {
    writePackage(change);
    commit();

    expect(outsideDocsOnly(root)).toEqual(["package.json"]);
  });

  it.each([
    ["scripts", { scripts: { test: "true" } }],
    ["dependencies", { dependencies: { zod: "2.0.0" } }],
  ])(
    "names package.json when its %s changed only in the worktree",
    (_field, change) => {
      writePackage(change);

      expect(outsideDocsOnly(root)).toEqual(["package.json"]);
    },
  );

  it("names a deleted package.json", () => {
    rmSync(join(root, "package.json"));

    expect(outsideDocsOnly(root)).toEqual(["package.json"]);
  });

  it("does not treat an unreadable package.json as docs-only", () => {
    // Control: a throw for any other reason must not pass this test.
    expect(outsideDocsOnly(root)).toEqual([]);
    write("package.json", "{ not json");

    let outside: string[] | undefined;
    try {
      outside = outsideDocsOnly(root);
    } catch {
      return;
    }
    expect(outside).toEqual(["package.json"]);
  });

  it("ignores what origin/main gained after the branch point", () => {
    git("checkout", "-qb", "branch");
    git("checkout", "-qb", "upstream");
    write("src/a.ts");
    commit();
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    git("checkout", "-q", "branch");

    expect(outsideDocsOnly(root)).toEqual([]);
  });

  it("throws when there is no origin/main", () => {
    expect(outsideDocsOnly(root)).toEqual([]);
    git("update-ref", "-d", "refs/remotes/origin/main");

    expect(() => outsideDocsOnly(root)).toThrow();
  });

  it("throws when root is not a git repository", () => {
    expect(outsideDocsOnly(root)).toEqual([]);
    const plain = mkdtempSync(join(dir, "plain-"));

    expect(() => outsideDocsOnly(plain)).toThrow();
  });
});
