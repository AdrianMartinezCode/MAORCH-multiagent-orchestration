import type { Caller } from "./caller.ts";

const PREFIX = "external:";

/** Whether the caller is an outside session `external:<name>`. */
export const isExternal = (caller: Caller): boolean =>
  caller.startsWith(PREFIX);

/** The `<name>` of an outside session `external:<name>`; null for anyone else. */
export function externalName(caller: Caller): string | null {
  return isExternal(caller) ? caller.slice(PREFIX.length) : null;
}
