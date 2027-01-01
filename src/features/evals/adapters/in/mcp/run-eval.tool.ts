// `run_eval` of an outside session (ADR 0162 §6). Starting a run spends money, so
// it needs a grant from the human, checked again when the tool runs. A session
// cannot pick the run's budget (the default of the runner applies) or the
// held-out suite.
import { CheckApprovalGrantQuery } from "../../../../../core/approval/queries/check-approval-grant/check-approval-grant.query.ts";
import type { Caller } from "../../../../../core/shared/caller.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import { externalName } from "../../../../../core/shared/external-name.ts";
import { RefusedError } from "../../../../../core/shared/refused.error.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import type { ExternalTool } from "../../../../types.ts";
import { StartEvalRunCommand } from "../../../commands/start-eval-run/start-eval-run.command.ts";
import { bad, text } from "./external-args.ts";

/** The suites an outside caller may run; the held-out ones stay with the human. */
const EXTERNAL_SUITES = ["regression", "capability"] as const;

/** Whether the human granted `caller` the right to spend on evals. */
export const mayRun = (deps: Pick<FeatureDeps, "approvals">, caller: Caller) =>
  deps.approvals.checkGrant.execute(new CheckApprovalGrantQuery(caller));

/** Refuses a caller without the grant; `what` is what it may not start. */
export function requireGrant(
  deps: Pick<FeatureDeps, "approvals">,
  caller: Caller,
  what: string,
) {
  if (mayRun(deps, caller)) return;
  const name = externalName(caller) ?? caller;
  throw new RefusedError(
    `${caller} may not start ${what}; the human grants it with pnpm cli external grant ${name}`,
    "denied",
  );
}

export const RUN_EVAL: ExternalTool = {
  name: "run_eval",
  description:
    "Runs an agent's or team's eval cases as real tasks (k trials each, in clean throwaway repos) and returns the run id at once. The run goes on in the background and costs money (at most $5); follow it with get_eval_run. Works only if the human granted this to you (pnpm cli external grant <name>). Regression suite by default.",
  inputSchema: {
    type: "object",
    properties: {
      target: {
        type: "string",
        description: "An agent id (core or <plugin>.<name>) or team:<id>",
      },
      suite: { type: "string", enum: [...EXTERNAL_SUITES] },
      trials: {
        type: "integer",
        description: "Trials per case, instead of each case's own (1 to 50)",
      },
    },
    required: ["target"],
  },
  offered: mayRun,
  async call(deps, caller, args) {
    requireGrant(deps, caller, "eval runs");
    const { suite, trials } = args;
    if (
      suite !== undefined &&
      !(EXTERNAL_SUITES as readonly unknown[]).includes(suite)
    ) {
      bad(`suite must be one of ${EXTERNAL_SUITES.join(", ")}`);
    }
    if (trials !== undefined && typeof trials !== "number") {
      bad("trials must be a whole number");
    }
    const command = new StartEvalRunCommand(
      text(args, "target"),
      caller,
      suite as string | undefined,
      trials as number | undefined,
    );
    try {
      const { runId } = deps.features.evals.runs.startEvalRun.execute(command);
      return {
        run_id: runId,
        status: "running",
        next: "get_eval_run shows each case and trial as they are graded",
      };
    } catch (err) {
      if (err instanceof DomainError) return bad(err.message);
      throw err;
    }
  },
};
