import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BUSY_EXIT,
  isFullRun,
  runLocked,
  type SuiteLockOptions,
} from "../scripts/lib/suite-lock.ts";

const FIXTURE = fileURLToPath(
  new URL("./fixtures/suite-lock-run.ts", import.meta.url),
);
const TIMEOUT = 90_000;

let dir: string;
let lockFile: string;
let pidFiles: string[];
let children: ChildProcess[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "suite-lock-"));
  // The subfolder does not exist yet: runLocked has to create it.
  lockFile = join(dir, "locks", "suite.lock");
  pidFiles = [];
  children = [];
});

afterEach(() => {
  // Releases any holder still waiting for its "go" file.
  writeFileSync(path("go"), "");
  for (const child of children) child.kill("SIGKILL");
  for (const file of pidFiles) {
    if (!existsSync(file)) continue;
    const pid = Number(readFileSync(file, "utf8"));
    if (pid > 0 && alive(pid)) process.kill(pid, "SIGKILL");
  }
  rmSync(dir, { recursive: true, force: true });
});

function path(name: string): string {
  return join(dir, name);
}

function node(script: string, ...args: string[]): [string, ...string[]] {
  return [process.execPath, "-e", script, "--", ...args];
}

const touch = (file: string) =>
  node('require("fs").writeFileSync(process.argv[1], "")', file);

/** Writes `started`, waits for `go`, then writes `ended`. */
const holder = () =>
  node(
    `const fs = require("fs");
    const [started, go, ended] = process.argv.slice(1);
    fs.writeFileSync(started, "");
    const timer = setInterval(() => {
      if (!fs.existsSync(go)) return;
      clearInterval(timer);
      fs.writeFileSync(ended, "");
    }, 20);`,
    path("started"),
    path("go"),
    path("ended"),
  );

/** Writes its pid, then stays alive. */
function stayAlive(pidFile: string): [string, ...string[]] {
  pidFiles.push(pidFile);
  return node(
    `const fs = require("fs");
    fs.writeFileSync(process.argv[1] + ".tmp", String(process.pid));
    fs.renameSync(process.argv[1] + ".tmp", process.argv[1]);
    setInterval(() => {}, 1000);`,
    pidFile,
  );
}

function lock(
  command: readonly [string, ...string[]],
  options: Partial<SuiteLockOptions> = {},
): { done: Promise<number>; lines: string[]; said: Promise<void> } {
  const lines: string[] = [];
  let heard = () => {};
  const said = new Promise<void>((resolve) => {
    heard = resolve;
  });
  const done = runLocked(command, {
    lockFile,
    worktree: "/holder/wt",
    say: (line) => {
      lines.push(line);
      heard();
    },
    ...options,
  });
  return { done, lines, said };
}

/** Polls `ready`; gives up as soon as `ended` settles without it. */
async function until(
  ready: () => boolean,
  ended?: Promise<unknown>,
): Promise<void> {
  let over: { why: unknown } | undefined;
  ended?.then(
    (why) => {
      over = { why };
    },
    (why) => {
      over = { why };
    },
  );
  while (!ready()) {
    if (over) throw new Error(`ended early: ${String(over.why)}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function fixture(command: readonly string[]) {
  const child = spawn(process.execPath, [FIXTURE, lockFile, ...command], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  children.push(child);
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += String(chunk);
  });
  const exited = new Promise<{ code: number | null; stderr: string }>(
    (resolve) => {
      child.on("close", (code) => resolve({ code, stderr }));
    },
  );
  /** For `until`: names the fixture's own error if it ends early. */
  const ended = exited.then((exit) => `exit ${exit.code}\n${exit.stderr}`);
  return { child, exited, ended, stderr: () => stderr };
}

describe("isFullRun", () => {
  it.each([
    [[]],
    [["--reporter", "dot"]],
    [["--reporter=dot", "--silent"]],
    [["--silent"]],
    [["-t", "some name"]],
    [["--maxWorkers", "2"]],
  ])("is a full run with %j", (args) => {
    expect(isFullRun(args)).toBe(true);
  });

  it.each([
    [["test/layers.test.ts"]],
    [["layers"]],
    [["test/a.test.ts", "--reporter=dot", "--silent"]],
    [["--reporter", "dot", "test/a.test.ts"]],
  ])("is not a full run with the file filter in %j", (args) => {
    expect(isFullRun(args)).toBe(false);
  });
});

describe("runLocked", { timeout: TIMEOUT }, () => {
  it("resolves to the command's exit code", async () => {
    await expect(lock(node("process.exit(3)")).done).resolves.toBe(3);
  });

  it("passes the arguments to the command unchanged", async () => {
    const args = ["a b", "--flag", "$HOME", 'it\'s "q"', "*", ""];
    const command = node(
      'require("fs").writeFileSync(process.argv[1], JSON.stringify(process.argv.slice(2)))',
      path("argv.json"),
      ...args,
    );
    await expect(lock(command).done).resolves.toBe(0);
    expect(JSON.parse(readFileSync(path("argv.json"), "utf8"))).toEqual(args);
  });

  it("holds a second command back until the first has ended, saying who and since when", async () => {
    const first = lock(holder(), { worktree: "/first/wt" });
    await until(() => existsSync(path("started")), first.done);
    const second = lock(
      node(
        'const fs = require("fs"); process.exit(fs.existsSync(process.argv[1]) ? 0 : 9)',
        path("ended"),
      ),
      { worktree: "/second/wt" },
    );
    await until(() => second.lines.length > 0, second.done);
    expect(second.lines).toHaveLength(1);
    expect(second.lines[0]).toContain("/first/wt");
    expect(second.lines[0]).toMatch(/\d{4}-\d{2}-\d{2}/);

    writeFileSync(path("go"), "");

    await expect(first.done).resolves.toBe(0);
    // 9 would mean it ran before the first had ended.
    await expect(second.done).resolves.toBe(0);
    expect(second.lines.length).toBeGreaterThanOrEqual(2);
  });

  it.each([0, 1])(
    "gives up after maxWaitSeconds %i without running the command",
    async (wait) => {
      const first = lock(holder());
      await until(() => existsSync(path("started")), first.done);

      const second = lock(touch(path("second-ran")), { maxWaitSeconds: wait });

      await expect(second.done).resolves.toBe(BUSY_EXIT);
      expect(existsSync(path("second-ran"))).toBe(false);
      expect(second.lines.join("\n")).toContain("did NOT run");
      writeFileSync(path("go"), "");
      await expect(first.done).resolves.toBe(0);
    },
  );

  it("frees the lock when the command ends, even if a stray child of it lives on", async () => {
    pidFiles.push(path("stray.pid"));
    const command = node(
      `const child = require("child_process").spawn(
        process.execPath,
        ["-e", "setInterval(() => {}, 1000)"],
        { detached: true, stdio: "ignore" },
      );
      child.unref();
      require("fs").writeFileSync(process.argv[1], String(child.pid));`,
      path("stray.pid"),
    );
    await expect(lock(command).done).resolves.toBe(0);
    expect(alive(Number(readFileSync(path("stray.pid"), "utf8")))).toBe(true);

    const second = lock(touch(path("second-ran")), { maxWaitSeconds: 0 });

    await expect(second.done).resolves.toBe(0);
    expect(existsSync(path("second-ran"))).toBe(true);
  });

  it("runs the command anyway and says so once when flock is missing", async () => {
    const run = lock(node("process.exit(4)"), {
      flock: "definitely-no-such-flock",
    });

    await expect(run.done).resolves.toBe(4);
    expect(run.lines).toHaveLength(1);
    expect(run.lines[0]).toContain("flock");
  });
});

describe("runLocked in its own process", { timeout: TIMEOUT }, () => {
  it("releases the lock when the holder is killed", async () => {
    const run = fixture(stayAlive(path("command.pid")));
    await until(() => existsSync(path("command.pid")), run.ended);

    // Not `close`: the orphaned command still holds the stderr pipe.
    const dead = once(run.child, "exit");
    run.child.kill("SIGKILL");
    await dead;

    await expect(
      lock(touch(path("next-ran")), { maxWaitSeconds: 30 }).done,
    ).resolves.toBe(0);
  });

  it.each([
    ["SIGTERM", 143],
    ["SIGINT", 130],
  ] as const)(
    "ends the command and frees the lock on %s",
    async (signal, code) => {
      const run = fixture(stayAlive(path("command.pid")));
      await until(() => existsSync(path("command.pid")), run.ended);
      const pid = Number(readFileSync(path("command.pid"), "utf8"));

      run.child.kill(signal);

      expect((await run.exited).code).toBe(code);
      await until(() => !alive(pid));
      await expect(
        lock(touch(path("next-ran")), { maxWaitSeconds: 30 }).done,
      ).resolves.toBe(0);
    },
  );

  it("never runs the command when SIGTERM arrives while waiting for the lock", async () => {
    const first = fixture(holder());
    await until(() => existsSync(path("started")), first.ended);
    const waiting = fixture(touch(path("waiting-ran")));
    await until(() => waiting.stderr().includes("/holder/wt"), waiting.ended);

    waiting.child.kill("SIGTERM");

    expect((await waiting.exited).code).not.toBe(0);
    writeFileSync(path("go"), "");
    expect((await first.exited).code).toBe(0);
    await expect(
      lock(touch(path("next-ran")), { maxWaitSeconds: 30 }).done,
    ).resolves.toBe(0);
    expect(existsSync(path("waiting-ran"))).toBe(false);
  });
});
