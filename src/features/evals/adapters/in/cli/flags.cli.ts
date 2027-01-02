// The flags of the `pnpm cli evals` commands.
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import type { CliCommand } from "../../../../adapter-types.ts";

/** What a command is given. */
export type Ctx = Parameters<CliCommand["run"]>[0];

type Flags = Ctx["flags"];

/** A flag that holds one value, or undefined; a bare flag or a list is a usage error. */
export function one(flags: Flags, name: string): string | undefined {
  const v = flags[name];
  if (v === undefined) return undefined;
  if (typeof v !== "string") throw new UsageError(`--${name} needs a value`);
  return v;
}

/** A number flag; `ok` says what a good one is, `what` names it in the error. */
export function numberFlag(
  flags: Flags,
  name: string,
  ok: (n: number) => boolean,
  what: string,
): number | undefined {
  const raw = one(flags, name);
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (raw.trim() === "" || !ok(n)) {
    throw new UsageError(`--${name} must be ${what}, got '${raw}'`);
  }
  return n;
}
