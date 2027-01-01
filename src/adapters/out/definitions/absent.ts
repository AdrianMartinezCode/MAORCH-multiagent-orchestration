// Only ENOENT says that nothing is there: what cannot be read is never taken
// as missing, so no rule is dropped with it.
import { statSync } from "node:fs";

export const isNoEntry = (err: unknown): boolean =>
  (err as NodeJS.ErrnoException).code === "ENOENT";

export function absent(path: string): boolean {
  try {
    statSync(path);
    return false;
  } catch (err) {
    return isNoEntry(err);
  }
}
