import type { EvalRunRepository } from "./eval-run.repository.ts";
import type { EvalTaskReader } from "./eval-task.reader.ts";
import type { FindingRepository } from "./finding.repository.ts";
import type { JudgeTaskReader } from "./judge-task.reader.ts";
import type { JudgeWeekRepository } from "./judge-week.repository.ts";
import type { JudgedItemReader } from "./judged-item.reader.ts";
import type { LabelRepository } from "./label.repository.ts";
import type { LabelJobRepository } from "./label-job.repository.ts";
import type { ProposalRepository } from "./proposal.repository.ts";
import type { ReportRepository } from "./report.repository.ts";
import type { ScorecardReader } from "./scorecard.reader.ts";

/** The evals repositories and readers, each under the name its callers use. */
export interface EvalsRepository {
  readonly evalRuns: EvalRunRepository;
  readonly evalLabels: LabelRepository;
  readonly labelJobs: LabelJobRepository;
  readonly evalFindings: FindingRepository;
  readonly evalProposals: ProposalRepository;
  readonly evalReports: ReportRepository;
  readonly scorecardFacts: ScorecardReader;
  readonly judgedItems: JudgedItemReader;
  readonly evalTasks: EvalTaskReader;
  readonly judgeWeeks: JudgeWeekRepository;
  readonly judgeTasks: JudgeTaskReader;
}

// The feature adds its repositories to the store port; core never names them.
declare module "../../../types.ts" {
  interface FeatureRepositories extends EvalsRepository {}
}
