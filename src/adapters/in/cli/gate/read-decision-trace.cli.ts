// `gate trace <decision-id>`: a decision's stored trace (ADR 0153).
import type { FindDecisionPort } from "../../../../core/gate/ports/in/find-decision.port.ts";
import type { ReadDecisionTracePort } from "../../../../core/gate/ports/in/read-decision-trace.port.ts";
import { FindDecisionQuery } from "../../../../core/gate/queries/find-decision/find-decision.query.ts";
import { ReadDecisionTraceQuery } from "../../../../core/gate/queries/read-decision-trace/read-decision-trace.query.ts";
import { UsageError } from "../usage-error.ts";
import { printTrace } from "./print-trace.ts";

export function readDecisionTraceCli(
  ctx: {
    out: (line: string) => void;
    findDecision: FindDecisionPort;
    readDecisionTrace: ReadDecisionTracePort;
  },
  args: string[],
  opts: { json: boolean },
): void {
  const [first] = args;
  const id = Number(first);
  if (!first || args.length > 1 || !Number.isInteger(id) || id < 1) {
    throw new UsageError("gate trace needs <decision-id>");
  }
  const decision = ctx.findDecision.execute(new FindDecisionQuery(id));
  if (!decision) throw new Error(`no decision ${id}`);
  const found = ctx.readDecisionTrace.execute(new ReadDecisionTraceQuery(id));
  if (found.kind === "not_recorded") {
    ctx.out(
      `decision ${id} (${decision.decision} ${decision.rule}): trace not recorded, ` +
        `or already pruned. 'gate explain' evaluates it against the current rules.`,
    );
    return;
  }
  // The command prints the trace as stored, without the id the page is given.
  const { decisionId, ...trace } = found.trace;
  if (opts.json) {
    ctx.out(JSON.stringify(trace, null, 2));
    return;
  }
  printTrace(
    ctx.out,
    trace,
    `${decision.decision} ${decision.rule}  (decision ${decisionId}, ${decision.agent}: ${decision.term ?? decision.kind})`,
  );
}
