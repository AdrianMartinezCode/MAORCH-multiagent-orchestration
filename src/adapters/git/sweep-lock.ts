// One sweep at a time changes a repository, across processes: a SQLite write
// lock in the repo's git dir, which the system drops when its process dies, so
// a killed sweep leaves nothing to clean up.
import { join } from "node:path";
import Database from "better-sqlite3";

/** The way to release the lock; null when it is held or cannot be taken. */
export function lockSweep(commonDir: string): (() => void) | null {
  let db: Database.Database | undefined;
  try {
    db = new Database(join(commonDir, "agentbus-sweep.lock"), { timeout: 0 });
    db.exec("BEGIN EXCLUSIVE");
  } catch {
    db?.close();
    return null;
  }
  const held = db;
  return () => {
    held.close();
  };
}
