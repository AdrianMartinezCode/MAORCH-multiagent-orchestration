// Evals (ADR 0162) as a feature module (ADR 0128).
import { SqliteDecisionReader } from "../../adapters/out/sqlite/sqlite-decision.reader.ts";
import { restart } from "../../adapters/out/system/self-update.ts";
import { defineFeature } from "../adapter-types.ts";
import { EVALS_CLI } from "./adapters/in/cli/cli.ts";
import { evalsRoutes } from "./adapters/in/http/route.ts";
import { GET_EVAL_ITEM } from "./adapters/in/mcp/item-tool.ts";
import {
  GET_LABEL_ITEM,
  SUBMIT_LABEL,
  setLabelDeps,
} from "./adapters/in/mcp/label-tools.ts";
import { EVALS_EXTERNAL } from "./adapters/in/mcp/mcp.ts";
import { REPORT_BEHAVIOUR, setReportDeps } from "./adapters/in/mcp/reports.ts";
import {
  CANCEL_EVAL_RUN,
  RUN_EVAL,
  runStarterFor,
  setRunStarter,
  tellLostRuns,
} from "./adapters/in/mcp/run-tool.ts";
import { EVALS_TEAM_TOOLS } from "./adapters/in/mcp/team-tools.ts";
import {
  interruptDeadRuns,
  liveRunsHold,
} from "./adapters/in/server/recover.ts";
import { startLabelling } from "./adapters/in/timer/labelling.ts";
import { startSignalCheck } from "./adapters/in/timer/signal-check.ts";
import {
  EVALS_MIGRATION,
  EVALS_MIGRATION_V21,
  EVALS_MIGRATION_V22,
  EVALS_MIGRATION_V24,
  EVALS_MIGRATION_V27,
  EVALS_MIGRATION_V28,
} from "./adapters/out/sqlite/migration.ts";
import {
  SqliteEvals,
  sqliteEvalsRepository,
} from "./adapters/out/sqlite/sqlite.ts";
import { setServerParallel } from "./adapters/out/system/service.ts";
import { EVALS_TOOLS } from "./app/check-action.ts";
import {
  EVAL_PROFILE,
  EVAL_PROFILE_TEAM,
  evalsFacts,
  JUDGES_EVALS,
  judgesEvals,
  LABELS_EVALS,
  labelsEvals,
  RUNS_EVALS,
} from "./app/field.ts";

export const evals = defineFeature({
  id: "evals",
  tools: [
    ...EVALS_TOOLS,
    GET_EVAL_ITEM,
    ...EVALS_TEAM_TOOLS,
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
  ],
  stores: (db) => {
    const decisions = new SqliteDecisionReader(db);
    return {
      ...sqliteEvalsRepository(db, decisions),
      evals: new SqliteEvals(db, decisions),
    };
  },
  external: EVALS_EXTERNAL,
  routes: evalsRoutes,
  cli: [EVALS_CLI],
  // A task whose run is still going waits for its end (ADR 0198).
  holdsTask: (store, task) => store.evals.runWaits(task.thread).length > 0,
  onStart(deps) {
    interruptDeadRuns(deps);
    // A restart asked for waits for the runs this server works on (ADR 0091).
    restart.holdWhile(() => liveRunsHold(deps));
    // The agents that started a run the last server did not finish hear of it.
    tellLostRuns(deps);
    // `run_eval` starts runs from a turn, which has no task service of its own.
    setRunStarter(runStarterFor(deps));
    // `report_behaviour` and `close_report` start investigations and tell reporters the same way.
    setReportDeps(deps);
    // `submit_label` writes a label and ends its job in one transaction of the server's store.
    setLabelDeps(deps);
    // The daily signal check opens reports for what the scorecards and runs show (ADR 0173 §8).
    startSignalCheck(deps);
    // Automatic labelling: a tick now and every 5 minutes; off until switched on.
    startLabelling(deps);
    // The judge sample runs no more judge tasks at once than the server runs turns (ADR 0168 §7).
    setServerParallel(deps.parallel);
  },
});
