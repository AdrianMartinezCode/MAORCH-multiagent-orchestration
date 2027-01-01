// The server updates itself (ADR 0091).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  closeWithin,
  type Exec,
  pullUpdate,
  RestartRequest,
  supervised,
} from "../src/adapters/out/system/self-update.ts";
import { Harness, text } from "./harness.ts";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

let dir: string;
let origin: string;
let server: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "self-update-"));
  origin = join(dir, "origin");
  server = join(dir, "server");
  execFileSync("git", ["init", "-q", "-b", "main", origin]);
  git(origin, "config", "user.email", "t@t");
  git(origin, "config", "user.name", "t");
  writeFileSync(join(origin, "a.txt"), "1\n");
  git(origin, "add", ".");
  git(origin, "commit", "-qm", "one");
  execFileSync("git", ["clone", "-q", origin, server]);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Real git, recorded pnpm. */
function exec(ran: string[]): Exec {
  return (cmd, args, cwd) => {
    if (cmd === "pnpm") {
      ran.push(`pnpm ${args.join(" ")}`);
      return "";
    }
    return execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  };
}

function commit(file: string, message: string) {
  writeFileSync(join(origin, file), `${message}\n`);
  git(origin, "add", ".");
  git(origin, "commit", "-qm", message);
}

describe("pulling an update (ADR 0091)", () => {
  it("is up to date when main has nothing new", () => {
    expect(pullUpdate(server, exec([]))).toMatchObject({
      status: "up-to-date",
    });
  });

  it("fast-forwards, and installs and builds only what changed", () => {
    commit("a.txt", "two");
    const ran: string[] = [];
    const r = pullUpdate(server, exec(ran));
    expect(r).toMatchObject({ status: "pulled", steps: [] });
    expect(r.status === "pulled" && r.commits[0]).toMatch(/two$/);
    expect(ran).toEqual([]);
    commit("pnpm-lock.yaml", "lock");
    execFileSync("mkdir", ["-p", join(origin, "web")]);
    commit("web/x.ts", "page");
    expect(pullUpdate(server, exec(ran))).toMatchObject({
      steps: ["pnpm install --frozen-lockfile", "pnpm build:web"],
    });
    expect(git(server, "rev-parse", "HEAD")).toBe(
      git(origin, "rev-parse", "HEAD"),
    );
  });

  it("keeps agents' memory notes across the pull (ADR 0095)", () => {
    execFileSync("mkdir", ["-p", join(origin, "agents/gen/memory")]);
    commit("agents/gen/memory/MEMORY.md", "note one");
    pullUpdate(server, exec([]));
    writeFileSync(
      join(server, "agents/gen/memory/MEMORY.md"),
      "note one\nlocal\n",
    );
    commit("a.txt", "three");
    expect(pullUpdate(server, exec([]))).toMatchObject({ status: "pulled" });
    expect(
      readFileSync(join(server, "agents/gen/memory/MEMORY.md"), "utf8"),
    ).toBe("note one\nlocal\n");
  });

  it("refuses a checkout on another branch or with changes", () => {
    writeFileSync(join(server, "a.txt"), "local\n");
    expect(() => pullUpdate(server, exec([]))).toThrow(/uncommitted/);
    git(server, "checkout", "-q", "--", "a.txt");
    git(server, "switch", "-qc", "other");
    expect(() => pullUpdate(server, exec([]))).toThrow(/not 'main'/);
  });
});

describe("an update whose install or build failed after the pull", () => {
  /** Real git; the first pnpm call fails. */
  const failing: Exec = (cmd, args, cwd) => {
    if (cmd === "pnpm") throw new Error("pnpm failed");
    return exec([])(cmd, args, cwd);
  };
  const head = (repo: string) => git(repo, "rev-parse", "HEAD");

  it("is finished by the next call, and only once", () => {
    const from = head(server);
    commit("pnpm-lock.yaml", "lock");
    expect(() => pullUpdate(server, failing)).toThrow("pnpm failed");
    const ran: string[] = [];
    expect(pullUpdate(server, exec(ran))).toMatchObject({
      status: "pulled",
      from,
      steps: ["pnpm install --frozen-lockfile"],
    });
    expect(ran).toEqual(["pnpm install --frozen-lockfile"]);
    expect(pullUpdate(server, exec(ran))).toMatchObject({
      status: "up-to-date",
    });
  });

  it("is finished along with the commits that landed since", () => {
    const from = head(server);
    execFileSync("mkdir", ["-p", join(origin, "web")]);
    commit("web/x.ts", "page");
    expect(() => pullUpdate(server, failing)).toThrow("pnpm failed");
    commit("a.txt", "later");
    const r = pullUpdate(server, exec([]));
    expect(r).toMatchObject({
      status: "pulled",
      from,
      to: head(origin),
      steps: ["pnpm build:web"],
    });
    const commits = r.status === "pulled" ? r.commits.join("\n") : "";
    expect(commits).toMatch(/page$/m);
    expect(commits).toMatch(/later$/m);
  });

  it("is finished after a server restart", async () => {
    const from = head(server);
    commit("pnpm-lock.yaml", "lock");
    expect(() => pullUpdate(server, failing)).toThrow("pnpm failed");
    vi.resetModules();
    const fresh = await import("../src/adapters/out/system/self-update.ts");
    expect(fresh.pullUpdate(server, exec([]))).toMatchObject({
      status: "pulled",
      from,
      steps: ["pnpm install --frozen-lockfile"],
    });
  });
});

describe("a restart request", () => {
  it("leaves the restart to systemd when it runs the server", () => {
    expect(supervised({ INVOCATION_ID: "abc" })).toBe(true);
    expect(supervised({})).toBe(false);
  });

  it("keeps the first reason until cleared", () => {
    const r = new RestartRequest();
    expect(r.pending).toBeNull();
    r.request("a");
    r.request("b");
    expect(r.pending).toBe("a");
    r.clear();
    expect(r.pending).toBeNull();
  });

  it("is not pending while held, and says what holds it", () => {
    const r = new RestartRequest();
    let why: string | null = "busy";
    r.holdWhile(() => "replaced");
    r.holdWhile(() => why);
    expect(r.heldBy).toBeNull();
    r.request("a");
    expect(r.pending).toBeNull();
    expect(r.heldBy).toBe("busy");
    why = null;
    expect(r.pending).toBe("a");
    expect(r.heldBy).toBeNull();
  });

  it("counts a hold that throws as held", () => {
    const r = new RestartRequest();
    r.holdWhile(() => {
      throw new Error("boom");
    });
    r.request("a");
    expect(r.pending).toBeNull();
    expect(r.heldBy).not.toBeNull();
  });

  it("counts the drain time from the end of a hold, not from the request", () => {
    const r = new RestartRequest();
    let why: string | null = null;
    r.holdWhile(() => why);
    r.request("a");
    expect(r.overdue(1000, 500)).toBe(false);
    expect(r.overdue(1400, 500)).toBe(false);
    why = "busy";
    expect(r.overdue(5000, 500)).toBe(false);
    why = null;
    expect(r.overdue(6000, 500)).toBe(false);
    expect(r.overdue(6499, 500)).toBe(false);
    expect(r.overdue(6500, 500)).toBe(true);
  });

  it("holds the dispatcher: no new turn starts, it stops as held", async () => {
    const h = new Harness();
    try {
      const { runner } = h.setup({ planner: [[text("ok")]] });
      h.fromHuman("planner", "hi");
      const res = await runner.runUntilIdle({ hold: () => true });
      expect(res).toEqual({ turns: 0, stopped: "held" });
      expect(await runner.runUntilIdle()).toMatchObject({ turns: 1 });
    } finally {
      h.cleanup();
    }
  });
});

describe("closeWithin (ADR 0109)", () => {
  it("resolves null when close finishes", async () => {
    expect(await closeWithin(async () => {}, 1000)).toBeNull();
  });

  it("gives up when close never finishes, so a restart still goes ahead", async () => {
    const never = () => new Promise<void>(() => {});
    expect(await closeWithin(never, 20)).toBe("did not close within 20 ms");
  });

  it("reports a close that throws", async () => {
    const fails = () => Promise.reject(new Error("boom"));
    expect(await closeWithin(fails, 1000)).toBe("close failed: Error: boom");
  });
});
