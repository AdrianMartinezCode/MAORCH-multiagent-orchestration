// Temporary: today's one-store names over the nine repositories and readers,
// for the callers that do not take those yet. It holds no SQL and goes, with
// ports/store.ts, once they all do.
import type Database from "better-sqlite3";
import type { DecisionReader } from "../../../../../core/gate/ports/out/decision.reader.ts";
import type { EvalsRepository } from "../../../ports/out/evals.repository.ts";
import { SqliteEvalRunRepository } from "./sqlite-eval-run.repository.ts";
import { SqliteEvalTaskReader } from "./sqlite-eval-task.reader.ts";
import { SqliteFindingRepository } from "./sqlite-finding.repository.ts";
import { SqliteJudgeTaskReader } from "./sqlite-judge-task.reader.ts";
import { SqliteJudgeWeekRepository } from "./sqlite-judge-week.repository.ts";
import { SqliteJudgedItemReader } from "./sqlite-judged-item.reader.ts";
import { SqliteLabelRepository } from "./sqlite-label.repository.ts";
import { SqliteLabelJobRepository } from "./sqlite-label-job.repository.ts";
import { SqliteProposalRepository } from "./sqlite-proposal.repository.ts";
import { SqliteReportRepository } from "./sqlite-report.repository.ts";
import { SqliteScorecardReader } from "./sqlite-scorecard.reader.ts";

/** The repositories and readers over one database. */
export const sqliteEvalsRepository = (
  db: Database.Database,
  decisions: Pick<DecisionReader, "list">,
): EvalsRepository => ({
  evalRuns: new SqliteEvalRunRepository(db),
  evalLabels: new SqliteLabelRepository(db),
  labelJobs: new SqliteLabelJobRepository(db),
  evalFindings: new SqliteFindingRepository(db),
  evalProposals: new SqliteProposalRepository(db),
  evalReports: new SqliteReportRepository(db),
  scorecardFacts: new SqliteScorecardReader(db),
  judgedItems: new SqliteJudgedItemReader(db),
  evalTasks: new SqliteEvalTaskReader(db, decisions),
  judgeWeeks: new SqliteJudgeWeekRepository(db),
  judgeTasks: new SqliteJudgeTaskReader(db),
});
