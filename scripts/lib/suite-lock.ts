// One full test suite at a time on a machine (ADR 0211). This process holds the
// lock: `flock` locks the file description opened here, which Node closes on
// exec, so no child of the suite keeps it and the kernel frees it when we die.
import { type ChildProcess, spawn } from "node:child_process";
import {
  closeSync,
  ftruncateSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeSync,
} from "node:fs";
import { constants } from "node:os";
import { dirname } from "node:path";
import { parseCLI } from "vitest/node";

/** sysexits' EX_TEMPFAIL: the lock was not free in time. */
export const BUSY_EXIT = 75;
/** How long a signalled command may take before it is killed. */
const KILL_AFTER_MS = 10_000;

export interface SuiteLockOptions {
  /** Undefined runs the command without a lock. */
  lockFile: string | undefined;
  /** Undefined waits without limit. */
  maxWaitSeconds?: number;
  /** Written into the lock file, for whoever waits. */
  worktree: string;
  say: (line: string) => void;
  /** The flock program. */
  flock?: string;
}

/** Whether `vitest run <args>` runs every test file: no file filters. */
export function isFullRun(args: readonly string[]): boolean {
  // Vitest's own parser, so a flag's value is never taken for a filter.
  return parseCLI(["vitest", "run", ...args]).filter.length === 0;
}

const signalExit = (signal: NodeJS.Signals): number =>
  128 + constants.signals[signal];

function ended(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code, signal) =>
      resolve(code ?? signalExit(signal as NodeJS.Signals)),
    );
  });
}

/** Runs the command while holding the lock and resolves to its exit code. */
export async function runLocked(
  command: readonly [string, ...string[]],
  options: SuiteLockOptions,
): Promise<number> {
  const { lockFile, maxWaitSeconds, say } = options;
  let child: ChildProcess | undefined;
  let stopped: NodeJS.Signals | undefined;
  let killTimer: NodeJS.Timeout | undefined;
  const stop = (signal: NodeJS.Signals) => {
    stopped = signal;
    child?.kill(signal);
    killTimer ??= setTimeout(() => child?.kill("SIGKILL"), KILL_AFTER_MS);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  let fd: number | undefined;

  /** flock's exit code for the lock on `fd`, which it gets as its fd 3. */
  const flock = (...args: string[]) => {
    child = spawn(options.flock ?? "flock", [...args, "3"], {
      stdio: ["ignore", "ignore", "inherit", fd],
    });
    return ended(child);
  };

  const lock = async (file: string): Promise<number> => {
    mkdirSync(dirname(file), { recursive: true });
    fd = openSync(file, "a+");
    const busy = ["-E", String(BUSY_EXIT)];
    let code: number;
    try {
      code = await flock("-n", ...busy);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      say("tests: no flock here, running without the full-suite lock");
      return 0;
    }
    if (code === BUSY_EXIT && !stopped) {
      const holder = readFileSync(file, "utf8").trim() || "another run";
      say(`tests: waiting for the full-suite lock, held by ${holder}`);
      const limit =
        maxWaitSeconds === undefined ? [] : ["-w", String(maxWaitSeconds)];
      code = await flock(...busy, ...limit);
      if (code === 0) say("tests: got the full-suite lock, starting");
    }
    if (code === 0) {
      ftruncateSync(fd);
      writeSync(fd, `${options.worktree} since ${new Date().toISOString()}\n`);
    } else if (code === BUSY_EXIT) {
      say(
        `tests: the machine is busy, the tests did NOT run (waited ${maxWaitSeconds} s for the full-suite lock)`,
      );
    } else if (!stopped && code < 128) {
      throw new Error(`flock exited ${code}`);
    }
    return code;
  };

  try {
    const locked = lockFile === undefined ? 0 : await lock(lockFile);
    if (stopped) return signalExit(stopped);
    if (locked !== 0) return locked;
    const [program, ...args] = command;
    child = spawn(program, args, { stdio: "inherit" });
    const code = await ended(child);
    // A cancelled run is never green, even if the command ends with 0.
    return code === 0 && stopped ? signalExit(stopped) : code;
  } finally {
    clearTimeout(killTimer);
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    if (fd !== undefined) closeSync(fd);
  }
}
