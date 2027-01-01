// `list_eval_runs` of an outside session.
import type { ExternalTool } from "../../../../types.ts";
import { ListEvalRunsQuery } from "../../../queries/list-eval-runs/list-eval-runs.query.ts";
import { bad } from "./external-args.ts";

export const LIST_EVAL_RUNS: ExternalTool = {
  name: "list_eval_runs",
  description: "Eval runs, newest first, of one target or of all.",
  inputSchema: {
    type: "object",
    properties: {
      target: { type: "string", description: "An agent id or team:<id>" },
    },
  },
  async call(deps, _caller, args) {
    const target = args.target;
    if (target !== undefined && typeof target !== "string") {
      bad("target must be a string");
    }
    return {
      runs: deps.features.evals.runs.listEvalRuns.execute(
        new ListEvalRunsQuery(target as string | undefined),
      ),
    };
  },
};
