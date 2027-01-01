// A `wait-notices` stopped by SIGTERM ends cleanly (ADR 0140).
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { logFile } from "../src/adapters/in/cli/subscription/notices-log.ts";
import { pidFile } from "../src/adapters/in/cli/subscription/notices-pids.ts";

const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "notices-sigterm-"));
  mkdirSync(join(root, "data", "externals"), { recursive: true });
  writeFileSync(join(root, "data", "externals", "term.token"), "tok\n");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("a waiter stopped by SIGTERM", () => {
  it("logs `end sigterm` once and removes its pid file", async () => {
    let polled = () => {};
    const request = new Promise<void>((resolve) => {
      polled = resolve;
    });
    // Never answers: the waiter is mid-poll when the signal comes.
    const server = createServer(() => polled());
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const { port } = server.address() as AddressInfo;
    const child = spawn(
      process.execPath,
      ["--import", tsx, cli, "wait-notices", "term", "--port", String(port)],
      { cwd: root, stdio: ["pipe", "ignore", "pipe"] },
    );
    let stderr = "";
    child.stderr.on("data", (d) => {
      stderr += d;
    });
    const exit = new Promise<number | null>((resolve) =>
      child.once("exit", resolve),
    );
    try {
      child.stdin.end('{"session_id":"sess-a","hook_event_name":"Stop"}');
      await Promise.race([
        request,
        exit.then((code) => {
          throw new Error(`exited ${code} before polling: ${stderr}`);
        }),
      ]);
      expect(existsSync(join(root, pidFile("sess-a")))).toBe(true);
      child.kill("SIGTERM");
      expect(await exit).toBe(143);
      const ends = readFileSync(join(root, logFile("sess-a")), "utf8")
        .split("\n")
        .filter((l) => l.includes(" end sigterm"));
      expect(ends).toHaveLength(1);
      expect(existsSync(join(root, pidFile("sess-a")))).toBe(false);
    } finally {
      child.kill("SIGKILL");
      server.closeAllConnections();
      server.close();
    }
  }, 60_000); // A cold tsx cache makes the child slow to start.
});
