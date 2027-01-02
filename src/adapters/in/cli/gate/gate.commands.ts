// `pnpm cli gate explain` and `gate trace` (ADR 0153); `--json` prints the
// contract JSON.
import { UsageError } from "../usage-error.ts";
import { explainActionCli } from "./explain-action.cli.ts";
import { readDecisionTraceCli } from "./read-decision-trace.cli.ts";

export type GateContext = Parameters<typeof explainActionCli>[0] &
  Parameters<typeof readDecisionTraceCli>[0];

export async function gate(
  ctx: GateContext,
  rest: string[],
  opts: { json: boolean; facts: string[] },
): Promise<void> {
  const [sub, ...args] = rest;
  if (sub === "explain") return explainActionCli(ctx, args, opts);
  if (sub === "trace") return readDecisionTraceCli(ctx, args, opts);
  throw new UsageError(
    "gate needs explain <agent> '<term>' or trace <decision-id>",
  );
}
