// `gate explain <agent> '<term>' [--fact f]…`: evaluates an action against the
// current rules, read-only (ADR 0153).
import { ActionInputError } from "../../../../core/gate/domain/errors/action-input.error.ts";
import { UnknownGateAgentError } from "../../../../core/gate/domain/errors/unknown-gate-agent.error.ts";
import type { Explanation } from "../../../../core/gate/domain/model/explanation.ts";
import type { ExplainActionPort } from "../../../../core/gate/ports/in/explain-action.port.ts";
import { ExplainActionQuery } from "../../../../core/gate/queries/explain-action/explain-action.query.ts";
import { UsageError } from "../commands.ts";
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
  let result: Explanation;
  try {
    const explainAction = await ctx.explainAction();
    result = explainAction.execute(
      new ExplainActionQuery({
        agent,
        action,
        ...(opts.facts.length > 0 && { facts: opts.facts }),
      }),
    );
  } catch (e) {
    if (e instanceof ActionInputError) {
      const where = "column" in e.body ? ` at column ${e.body.column}` : "";
      throw new Error(`${e.body.error}${where}: ${e.body.message}`);
    }
    if (e instanceof UnknownGateAgentError) throw new Error(e.message);
    throw e;
  }
  if (opts.json) return ctx.out(JSON.stringify(result, null, 2));
  printTrace(
    ctx.out,
    result.trace,
    `${result.decision} ${result.rule}  (${agent}: ${action})`,
  );
}
