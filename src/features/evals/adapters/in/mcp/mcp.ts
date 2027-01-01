// The eval tools an outside Claude session has on /mcp/external and through the
// stdio bridge (ADR 0162 §6), each with a twin under `pnpm cli evals`.
import type { ExternalPart } from "../../../../types.ts";
import { GET_EVAL_RUN } from "./get-eval-run.tool.ts";
import { JUDGE_SAMPLE } from "./judge-sample.tool.ts";
import { LIST_EVAL_RUNS } from "./list-eval-runs.tool.ts";
import { LIST_REPORTS_EXTERNAL } from "./list-reports.tool.ts";
import { REPORT_BEHAVIOUR_EXTERNAL } from "./report-behaviour.tool.ts";
import { RUN_EVAL } from "./run-eval.tool.ts";

export const EVALS_EXTERNAL: ExternalPart = {
  tools: [
    RUN_EVAL,
    GET_EVAL_RUN,
    LIST_EVAL_RUNS,
    JUDGE_SAMPLE,
    REPORT_BEHAVIOUR_EXTERNAL,
    LIST_REPORTS_EXTERNAL,
  ],
  instructions:
    "When an agent or team of this server did something wrong you can see (a bug, a bad decision, a regression), file it with report_behaviour, naming the tasks that show it; a doubt is kind suspicious. list_reports shows your reports and their verdicts.",
};
