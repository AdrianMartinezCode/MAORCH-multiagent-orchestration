// Evals (ADR 0162) as a feature module (ADR 0128).
import { SqliteDecisionReader } from "../../adapters/out/sqlite/sqlite-decision.reader.ts";
import { restart } from "../../adapters/out/system/self-update.ts";
import { defineFeature } from "../adapter-types.ts";
import { EVALS_CLI } from "./adapters/in/cli/cli.ts";
import { evalsRoutes } from "./adapters/in/http/route.ts";
import { EVALS_EXTERNAL } from "./adapters/in/mcp/mcp.ts";
import { liveRunsHold, recoverRuns } from "./adapters/in/server/recover.ts";
import { startJudging } from "./adapters/in/timer/judging.ts";
import { startLabelling } from "./adapters/in/timer/labelling.ts";
import { startSignalCheck } from "./adapters/in/timer/signal-check.ts";
import { EVAL_CHECK } from "./adapters/in/turn/eval-check.tool.ts";
import {
  CONCLUDE_RUN,
  LIST_FINDINGS,
  RECORD_FINDING,
} from "./adapters/in/turn/finding.tools.ts";
import { GET_EVAL_ITEM } from "./adapters/in/turn/item.tools.ts";
import {
  GET_CALIBRATION,
  GET_LABEL_ITEM,
  LIST_LABEL_QUEUE,
  SUBMIT_LABEL,
} from "./adapters/in/turn/label.tools.ts";
import { PROPOSE_CHANGE } from "./adapters/in/turn/proposal.tools.ts";
import {
  CLOSE_REPORT,
  LIST_REPORTS,
  REPORT_BEHAVIOUR,
} from "./adapters/in/turn/report.tools.ts";
import {
  CANCEL_EVAL_RUN,
  GET_EVAL_RUN,
  GET_TASK_TRACE,
  LIST_EVAL_RUNS,
  RUN_EVAL,
} from "./adapters/in/turn/run.tools.ts";
import {
  GET_SCORECARD,
  GET_SELF_MEASURES,
  SAMPLE_TASKS,
} from "./adapters/in/turn/scorecard.tools.ts";
import { sqliteEvalsRepository } from "./adapters/out/sqlite/evals-repositories.ts";
import {
  EVALS_MIGRATION,
  EVALS_MIGRATION_V21,
  EVALS_MIGRATION_V22,
  EVALS_MIGRATION_V24,
  EVALS_MIGRATION_V27,
  EVALS_MIGRATION_V28,
  EVALS_MIGRATION_V33,
} from "./adapters/out/sqlite/migration.ts";
import {
  EVAL_PROFILE,
  EVAL_PROFILE_TEAM,
  evalsFacts,
  JUDGES_EVALS,
  judgesEvals,
  LABELS_EVALS,
  labelsEvals,
  RUNS_EVALS,
} from "./domain/model/eval-role.ts";
import {
  type EvalLabelsModuleDeps,
  evalLabelsModule,
  type LabellingUseCases,
  type LabelUseCases,
} from "./eval-labels.module.ts";
import {
  type EvalReportsModuleDeps,
  evalReportsModule,
  type FindingUseCases,
  type ReportUseCases,
} from "./eval-reports.module.ts";
import {
  type EvalJudgingUseCases,
  type EvalRunsModuleDeps,
  type EvalRunsUseCases,
  evalRunsModule,
} from "./eval-runs.module.ts";
import {
  type EvalScorecardsModuleDeps,
  evalScorecardsModule,
  type ScorecardUseCases,
} from "./eval-scorecards.module.ts";

/** What evals offers its entry points, part by part. */
export type EvalsUseCases = {
  runs: EvalRunsUseCases;
  judging: EvalJudgingUseCases;
  reports: ReportUseCases;
  findings: FindingUseCases;
  labels: LabelUseCases;
  labelling: LabellingUseCases;
  scorecards: ScorecardUseCases;
};

declare module "../types.ts" {
  interface FeatureUseCases {
    evals: EvalsUseCases;
  }
}

export type EvalsModuleDeps = EvalRunsModuleDeps &
  EvalReportsModuleDeps &
  EvalLabelsModuleDeps &
  EvalScorecardsModuleDeps;

/** Evals' use cases, built once per process. */
export const evalsModule = (deps: EvalsModuleDeps): EvalsUseCases => {
  const runs = evalRunsModule(deps);
  const reports = evalReportsModule(deps);
  return {
    ...runs,
    ...reports,
    ...evalLabelsModule(
      deps,
      runs.judging.getEvalItem,
      runs.judging.isHeldOut,
      runs.judging.getJudgingStatus,
    ),
    scorecards: evalScorecardsModule(deps, reports.reports),
  };
};

export const evals = defineFeature({
  id: "evals",
  tools: [
    EVAL_CHECK,
    GET_EVAL_ITEM,
    RECORD_FINDING,
    LIST_FINDINGS,
    GET_SCORECARD,
    LIST_EVAL_RUNS,
    GET_EVAL_RUN,
    GET_TASK_TRACE,
    SAMPLE_TASKS,
    LIST_LABEL_QUEUE,
    LIST_REPORTS,
    CLOSE_REPORT,
    GET_CALIBRATION,
    GET_SELF_MEASURES,
    CONCLUDE_RUN,
    PROPOSE_CHANGE,
    RUN_EVAL,
    CANCEL_EVAL_RUN,
    REPORT_BEHAVIOUR,
    GET_LABEL_ITEM,
    SUBMIT_LABEL,
  ],
  // The judge reads its item in its task input and answers in text (ADR 0162 §5).
  toolless: judgesEvals,
  // Notes would change the labeller's verdicts over time; it keeps its two tools.
  memoryless: labelsEvals,
  frontmatter: [EVAL_PROFILE, JUDGES_EVALS, RUNS_EVALS, LABELS_EVALS],
  facts: evalsFacts,
  factNames: ["judges_evals", "runs_evals", "labels_evals"],
  teamFrontmatter: [EVAL_PROFILE_TEAM],
  migrations: [
    EVALS_MIGRATION,
    EVALS_MIGRATION_V21,
    EVALS_MIGRATION_V22,
    EVALS_MIGRATION_V24,
    EVALS_MIGRATION_V27,
    EVALS_MIGRATION_V28,
    EVALS_MIGRATION_V33,
  ],
  stores: (db) => sqliteEvalsRepository(db, new SqliteDecisionReader(db)),
  external: EVALS_EXTERNAL,
  routes: evalsRoutes,
  cli: [EVALS_CLI],
  // A task whose run is still going waits for its end (ADR 0198).
  holdsTask: ({ evalRuns }, task) => {
    const runs = evalRuns.waits(task.thread).map((wait) => wait.runId);
    if (runs.length === 0) return undefined;
    return `it waits for eval run ${runs.join(", ")}: end your turn, the result arrives as a message (to give up, end the task as failed)`;
  },
  onStart(deps) {
    const { recoverEvalRuns, countLiveRuns } = deps.features.evals.runs;
    // Marks the runs a dead server left, and tells the agents that started them.
    recoverRuns(recoverEvalRuns);
    // A restart asked for waits for the runs this server works on (ADR 0091).
    restart.holdWhile(() => liveRunsHold(countLiveRuns));
    // The daily signal check opens reports for what the scorecards and runs show (ADR 0173 §8).
    startSignalCheck(deps.features.evals.scorecards.checkSignals, deps.clock);
    // Automatic labelling: a tick now and every 5 minutes; off until switched on.
    startLabelling(deps.features.evals.labelling.dispatchLabelling, deps.clock);
    // Weekly judging (ADR 0227): the last full week, while labelling is on.
    startJudging(deps.features.evals.judging.judgeWeek, deps.clock);
  },
});
