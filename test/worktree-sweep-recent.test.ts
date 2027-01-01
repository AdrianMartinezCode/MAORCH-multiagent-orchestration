import {
  chmodSync,
  lutimesSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  RECENT_MS,
  recentChange,
} from "../src/adapters/out/git/sweep-recent.ts";

// A worktree with a recent change is not swept.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const asRoot = process.getuid?.() === 0;

let root: string;
let wt: string;
let locked: string[];
/** Ten days ahead, so whatever a test has just created counts as old. */
let now: number;

function write(path: string, base = wt) {
  const full = join(base, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, "x");
  return full;
}

function touch(path: string, at: number) {
  utimesSync(path, new Date(at), new Date(at));
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-recent-")));
  wt = join(root, "wt");
  mkdirSync(wt);
  locked = [];
  now = Date.now() + 10 * DAY;
});

afterEach(() => {
  for (const dir of locked) chmodSync(dir, 0o700);
  rmSync(root, { recursive: true, force: true });
});

describe("recentChange", () => {
  it("says null for an old tree", async () => {
    write("a/b/file.txt");
    write("top.txt");

    expect(await recentChange(wt, now)).toBeNull();
  });

  it("names a nested file that changed recently", async () => {
    touch(write("a/b/file.txt"), now - HOUR);

    expect(await recentChange(wt, now)).toContain("a/b/file.txt");
  });

  it("looks back 24 hours by default", async () => {
    const file = write("file.txt");

    expect(RECENT_MS).toBe(DAY);
    touch(file, now - 23 * HOUR);
    expect(await recentChange(wt, now)).toContain("file.txt");
    touch(file, now - 25 * HOUR);
    expect(await recentChange(wt, now)).toBeNull();
  });

  it("looks back as far as the given period", async () => {
    touch(write("file.txt"), now - 2 * HOUR);

    expect(await recentChange(wt, now, 3 * HOUR)).toContain("file.txt");
    expect(await recentChange(wt, now, HOUR)).toBeNull();
  });

  it("counts a modification time in the future", async () => {
    touch(write("file.txt"), now + DAY);

    expect(await recentChange(wt, now)).toContain("file.txt");
  });

  it("counts a folder's recent modification, as after a deletion", async () => {
    write("sub/kept.txt");
    touch(join(wt, "sub"), now - HOUR);

    expect(await recentChange(wt, now)).toContain("sub");
  });

  it("counts a fresh ctime behind an old modification time", async () => {
    const file = write("file.txt");
    touch(file, Date.now() - 30 * DAY);
    touch(wt, Date.now() - 30 * DAY);
    await sleep(600);
    // Changes the file's ctime alone.
    chmodSync(file, 0o600);

    expect(await recentChange(wt, Date.now(), 300)).toContain("file.txt");
  });

  it.each([
    ".git/index",
    ".git",
    "node_modules/pkg/index.js",
    ".venv/bin/python",
    "__pycache__/m.pyc",
    ".pytest_cache/README.md",
    ".mypy_cache/x",
    ".ruff_cache/x",
    ".cache/x",
    ".turbo/x",
    ".vite/x",
    "a/b/node_modules/pkg/index.js",
    "a/b/__pycache__/m.pyc",
    "a/.git/index",
  ])("does not count a recent %s", async (path) => {
    touch(write(path), now - HOUR);

    expect(await recentChange(wt, now)).toBeNull();
  });

  it.each(["dist/out.js", "build/out.js"])(
    "counts a recent %s",
    async (path) => {
      touch(write(path), now - HOUR);

      expect(await recentChange(wt, now)).toContain(path);
    },
  );

  it("does not follow a symlink out of the folder", async () => {
    const outside = join(root, "outside");
    touch(write("file.txt", outside), now - HOUR);
    const link = join(wt, "link");
    symlinkSync(outside, link);
    lutimesSync(link, new Date(), new Date());

    expect(await recentChange(wt, now)).toBeNull();
  });

  it("cannot tell for a folder that does not exist", async () => {
    expect(await recentChange(join(root, "none"), now)).toMatch(/cannot tell/);
  });

  it.skipIf(asRoot)("cannot tell for an unreadable subfolder", async () => {
    write("sub/file.txt");
    const sub = join(wt, "sub");
    chmodSync(sub, 0o000);
    locked.push(sub);

    expect(await recentChange(wt, now)).toMatch(/cannot tell/);
  });
});
