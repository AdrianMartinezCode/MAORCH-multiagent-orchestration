// One server per database (ADR 0099). `run` and `serve` put claimed messages
// back in the queue when they start (`recover`); a second one on the same
// database would do that to the turns the first is running.
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";

/** Whether a process with this pid is running. */
export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // It exists but belongs to someone else.
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

export type ServerLock = { path: string; release: () => void };

/** The lock file next to the database. */
export const lockPath = (db: string) => `${db}.server.pid`;

/**
 * Takes the database for this process: writes its pid to `<db>.server.pid`.
 * Throws when another running process holds it, or when the lock cannot be
 * read; a file left by a process that is gone is taken over. `release` removes
 * the file if it is still ours.
 */
export function lockDatabase(
  db: string,
  pid: number = process.pid,
  alive: (pid: number) => boolean = processAlive,
): ServerLock {
  const path = lockPath(db);
  for (let tries = 0; tries < 2; tries++) {
    try {
      writeFileSync(path, `${pid}\n`, { flag: "wx" });
      return { path, release: () => releaseIfOurs(path, pid) };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }
    const holder = readHolder(path);
    // Gone since: free, and the next try takes it.
    if (holder === null) continue;
    if (holder !== pid && alive(holder)) {
      throw new Error(
        `another server (pid ${holder}) is using ${db}; stop it first (or remove ${path} if that pid is not a server)`,
      );
    }
    // Left by a process that is gone: take it over.
    try {
      unlinkSync(path);
    } catch {
      // Someone else took it over first; the next try finds out who.
    }
  }
  throw new Error(`could not lock ${db}: ${path} keeps coming back`);
}

/**
 * The pid in the lock, null when there is no lock. Throws when there is one
 * and it names no pid: we cannot tell then that its server is gone.
 */
function readHolder(path: string): number | null {
  const unreadable = (why: string) =>
    new Error(
      `cannot read the lock ${path} (${why}); remove it if no server is using this database`,
    );
  let text: string;
  try {
    text = readFileSync(path, "utf8").trim();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw unreadable((err as Error).message);
  }
  if (!/^[1-9]\d*$/.test(text)) throw unreadable("it holds no pid");
  return Number(text);
}

function releaseIfOurs(path: string, pid: number): void {
  try {
    if (readHolder(path) === pid) unlinkSync(path);
  } catch {
    // Unreadable or already gone: not ours to remove.
  }
}
