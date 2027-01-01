import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { FsSweepReportRepository } from "../src/adapters/out/fs/fs-sweep-report.repository.ts";
import { attemptKey } from "../src/core/worktree/domain/model/sweep-plan.ts";
import type { SweepEntry } from "../src/core/worktree/domain/model/sweep-report.ts";

let root = "";
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "sweep-report-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const entry = (more: Partial<SweepEntry> = {}): SweepEntry => ({
  sweep: "2027-01-01T00:00:00.000Z",
  at: "2027-01-01T00:00:01.000Z",
  repo: "/repo/.git",
  folder: "coder@t1",
  action: "kept",
  reason: "a reason",
  ...more,
});

const report = () => join(root, "worktree-sweeps.jsonl");
const line = (value: SweepEntry) => `${JSON.stringify(value)}\n`;

it("open creates the missing data dir and an empty report", async () => {
  const dataDir = join(root, "missing", "data");
  await new FsSweepReportRepository(dataDir).open();
  await expect(
    readFile(join(dataDir, "worktree-sweeps.jsonl"), "utf8"),
  ).resolves.toBe("");
});

it("open leaves the report's content", async () => {
  await writeFile(report(), line(entry()));
  await new FsSweepReportRepository(root).open();
  await expect(readFile(report(), "utf8")).resolves.toBe(line(entry()));
});

it("open rejects when the report cannot be written", async () => {
  const file = join(root, "file");
  await writeFile(file, "");
  await expect(new FsSweepReportRepository(file).open()).rejects.toThrow(
    /ENOTDIR|EEXIST/,
  );
});

it("append adds one JSON line", async () => {
  await writeFile(report(), line(entry()));
  const added = entry({ folder: "coder@t2" });
  await new FsSweepReportRepository(root).append(added);
  await expect(readFile(report(), "utf8")).resolves.toBe(
    line(entry()) + line(added),
  );
});

it("lastSweep is empty without a report", async () => {
  await expect(new FsSweepReportRepository(root).lastSweep()).resolves.toEqual(
    [],
  );
});

it("lastSweep returns only the entries of the last line's sweep", async () => {
  const sweep = "2027-01-02T00:00:00.000Z";
  const first = entry({ sweep, folder: "coder@t2" });
  const second = entry({ sweep, folder: "coder@t3" });
  await writeFile(report(), line(entry()) + line(first) + line(second));
  await expect(new FsSweepReportRepository(root).lastSweep()).resolves.toEqual([
    first,
    second,
  ]);
});

it("lastSweep skips lines that cannot be parsed", async () => {
  await writeFile(report(), `${line(entry())}not json\n{"sweep":"2027`);
  await expect(new FsSweepReportRepository(root).lastSweep()).resolves.toEqual([
    entry(),
  ]);
});

it("noPrAttempts is empty without its file", async () => {
  await expect(
    new FsSweepReportRepository(root).noPrAttempts(),
  ).resolves.toEqual(new Map());
});

it("noPrAttempts is empty when its file is damaged", async () => {
  await writeFile(join(root, "worktree-no-pr.json"), "{not json");
  await expect(
    new FsSweepReportRepository(root).noPrAttempts(),
  ).resolves.toEqual(new Map());
});

it("rememberNoPr merges the failed tries over those before", async () => {
  const again = attemptKey("/repo/.git", "coder@t1", "aaa");
  const old = attemptKey("/repo/.git", "coder@t9", "zzz");
  const before = new Map([
    [again, "2026-12-01T00:00:00.000Z"],
    [old, "2026-12-02T00:00:00.000Z"],
  ]);
  await new FsSweepReportRepository(root).rememberNoPr(before, [
    entry({ noPr: true, sha: "aaa" }),
    entry({ noPr: true, sha: "bbb", folder: "coder@t2" }),
    entry({ sha: "ccc" }),
    entry({ noPr: true, sha: "ddd", repo: null }),
    entry({ noPr: true }),
  ]);
  await expect(
    new FsSweepReportRepository(root).noPrAttempts(),
  ).resolves.toEqual(
    new Map([
      [again, entry().at],
      [old, "2026-12-02T00:00:00.000Z"],
      [attemptKey("/repo/.git", "coder@t2", "bbb"), entry().at],
    ]),
  );
});

it("rememberNoPr writes nothing when no try failed", async () => {
  await new FsSweepReportRepository(root).rememberNoPr(
    new Map([["key", "2026-12-01T00:00:00.000Z"]]),
    [
      entry({ sha: "ccc" }),
      entry({ noPr: true, sha: "ddd", repo: null }),
      entry({ noPr: true }),
    ],
  );
  await expect(readdir(root)).resolves.toEqual([]);
});
