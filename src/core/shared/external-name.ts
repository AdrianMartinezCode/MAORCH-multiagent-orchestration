import type { Caller } from "../domain/caller.ts";

/** The `<name>` of an outside session `external:<name>`; null for anyone else. */
export function externalName(caller: Caller): string | null {
  const prefix = "external:";
  return caller.startsWith(prefix) ? caller.slice(prefix.length) : null;
}
