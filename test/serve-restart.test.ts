// A restart asked of `serve` stops its child processes first (ADR 0091).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fsDefinitions } from "../src/adapters/definitions/definitions.ts";
import { runProcess } from "../src/adapters/headless/process.ts";
import { SqliteStore } from "../src/adapters/sqlite/sqlite-store.ts";
import { restart } from "../src/adapters/system/self-update.ts";
import { serve } from "../src/main/run.ts";

const events = vi.hoisted(() => [] as string[]);

vi.mock("../src/adapters/system/self-update.ts", async (original) => ({
  ...(await original<
    typeof import("../src/adapters/system/self-update.ts")
  >()),
  respawn: () => events.push("respawn"),
}));
vi.mock("../src/adapters/headless/process.ts", async (original) => {
  const real =
    await original<typeof import("../src/adapters/headless/process.ts")>();
  return {
    ...real,
    stopAllProcesses: () => {
      events.push("stop");
      return real.stopAllProcesses();
    },
  };
});

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "serve-restart-"));
  events.length = 0;
});
afterEach(() => {
  restart.clear();
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

describe("a restart of serve", () => {
  it("stops running child processes before it starts the new server", async () => {
    const agents = join(root, "agents");
    mkdirSync(join(agents, "planner"), { recursive: true });
    writeFileSync(
      join(agents, "planner", "agent.md"),
      "---\nmodel: default\ncan_message: []\n---\nYou are planner.\n",
    );
    const db = join(root, "agents.db");
    vi.spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    let pid: number | undefined;
    const child = runProcess({
      bin: process.execPath,
      args: ["-e", "setTimeout(() => {}, 60000)"],
      cwd: root,
      env: process.env,
      input: "",
      timeoutMs: 60_000,
      onLine: () => {},
      onSpawn: (p) => {
        pid = p;
      },
    });
    try {
      restart.request("test");
      await expect(
        serve(
          {
            store: new SqliteStore(db),
            db,
            agentsDir: agents,
            definitions: fsDefinitions(agents),
            out: () => {},
          },
          { port: 0, memoryDir: join(root, "memory") },
        ),
      ).rejects.toThrow(/exit/);
      expect(events.slice(0, 2)).toEqual(["stop", "respawn"]);
      await child;
    } finally {
      try {
        if (pid !== undefined) process.kill(pid, "SIGKILL");
      } catch {
        // Already gone.
      }
    }
  }, 20_000);
});
