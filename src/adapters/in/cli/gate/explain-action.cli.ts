// `gate explain <agent> '<term>' [--fact f]…`: evaluates an action against the
// current rules, read-only (ADR 0153).
import type { ExplainActionPort } from "../../../../core/gate/ports/in/explain-action.port.ts";
import { ExplainActionQuery } from "../../../../core/gate/queries/explain-action/explain-action.query.ts";
import { UsageError } from "../usage-error.ts";
import { printTrace } from "./print-trace.ts";

export async function explainActionCli(
  ctx: {
    out: (line: string) => void;
    /** Starts the gate's engine over this checkout's rules, on first use. */
    explainAction: () => Promise<ExplainActionPort>;
  },
  args: string[],
  opts: { json: boolean; facts: string[] },
): Promise<void> {
  const [agent, action] = args;
  if (!agent || action === undefined || args.length > 2) {
    throw new UsageError("gate explain needs <agent> '<term>'");
  }
  const explainAction = await ctx.explainAction();
  const result = explainAction.execute(
    new ExplainActionQuery({
      agent,
      action,
      ...(opts.facts.length > 0 && { facts: opts.facts }),
    }),
  );
  if (opts.json) return ctx.out(JSON.stringify(result, null, 2));
  printTrace(
    ctx.out,
    result.trace,
    `${result.decision} ${result.rule}  (${agent}: ${action})`,
  );
}
