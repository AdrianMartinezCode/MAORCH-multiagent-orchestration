// A restart asked of `serve` stops its child processes first (ADR 0091).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { type AddressInfo, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runProcess } from "../src/adapters/out/headless/process.ts";
import { restart } from "../src/adapters/out/system/self-update.ts";
import { main } from "../src/main/cli-main.ts";

const events = vi.hoisted(() => [] as string[]);

vi.mock("../src/adapters/out/system/self-update.ts", async (original) => ({
  ...(await original<
    typeof import("../src/adapters/out/system/self-update.ts")
  >()),
  respawn: () => events.push("respawn"),
}));
vi.mock("../src/adapters/out/headless/process.ts", async (original) => {
  const real =
    await original<typeof import("../src/adapters/out/headless/process.ts")>();
  return {
    ...real,
    stopAllProcesses: () => {
      events.push("stop");
      return real.stopAllProcesses();
    },
  };
});

/** A port nothing listens on now. */
const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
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
      const lines: string[] = [];
      const io = {
        out: (line: string) => lines.push(line),
        err: (line: string) => lines.push(line),
      };
      const memory = join(root, "memory");
      await main(
        [
          "serve",
          "--port",
          String(await freePort()),
          "--db",
          db,
          "--agents",
          agents,
        ].concat(["--memory", memory]),
        io,
      ).catch((e: unknown) => lines.push(String(e)));
      expect(lines.join("\n")).toMatch(/exit 0/);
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
