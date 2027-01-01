// Scorecards, self measures, task samples and the daily signal check: the part
// of the evals module that reads how the agents are doing.
import type { ListAgentSpecsPort } from "../../core/agent/ports/in/list-agent-specs.port.ts";
import type { LoadTeamsPort } from "../../core/agent/ports/in/load-teams.port.ts";
import type { PluginRoot } from "../../core/plugin/domain/model/plugin-root.ts";
import type { ListPluginsPort } from "../../core/plugin/ports/in/list-plugins.port.ts";
import { FsCaseRepository } from "./adapters/out/fs/fs-case.repository.ts";
import { FsProfileRepository } from "./adapters/out/fs/fs-profile.repository.ts";
import { GitTargetHistoryReader } from "./adapters/out/git/git-target-history.reader.ts";
import { CheckSignalsUseCase } from "./commands/check-signals/check-signals.use-case.ts";
import type { CheckSignalsPort } from "./ports/in/check-signals.port.ts";
import type { FindTargetPort } from "./ports/in/find-target.port.ts";
import type { GetScorecardsPort } from "./ports/in/get-scorecards.port.ts";
import type { GetSelfMeasuresPort } from "./ports/in/get-self-measures.port.ts";
import type { OpenReportPort } from "./ports/in/open-report.port.ts";
import type { ReadTargetHistoriesPort } from "./ports/in/read-target-histories.port.ts";
import type { SampleSignalTasksPort } from "./ports/in/sample-signal-tasks.port.ts";
import type { EvalRunRepository } from "./ports/out/eval-run.repository.ts";
import type { FindingRepository } from "./ports/out/finding.repository.ts";
import type { JudgedItemReader } from "./ports/out/judged-item.reader.ts";
import type { LabelRepository } from "./ports/out/label.repository.ts";
import type { ProposalRepository } from "./ports/out/proposal.repository.ts";
import type { ReportRepository } from "./ports/out/report.repository.ts";
import type { ScorecardReader } from "./ports/out/scorecard.reader.ts";
import { GetScorecardsUseCase } from "./queries/get-scorecards/get-scorecards.use-case.ts";
import { GetSelfMeasuresUseCase } from "./queries/get-self-measures/get-self-measures.use-case.ts";
import { ReadTargetHistoriesUseCase } from "./queries/read-target-histories/read-target-histories.use-case.ts";
import { SampleSignalTasksUseCase } from "./queries/sample-signal-tasks/sample-signal-tasks.use-case.ts";

/** What scorecards, self measures and signals offer their entry points. */
export type ScorecardUseCases = {
  readTargetHistories: ReadTargetHistoriesPort;
  getScorecards: GetScorecardsPort;
  getSelfMeasures: GetSelfMeasuresPort;
  sampleSignalTasks: SampleSignalTasksPort;
  checkSignals: CheckSignalsPort;
};

export type EvalScorecardsModuleDeps = {
  scorecardFacts: ScorecardReader;
  evalRuns: EvalRunRepository;
  evalReports: ReportRepository;
  evalFindings: FindingRepository;
  evalProposals: ProposalRepository;
  evalLabels: LabelRepository;
  judgedItems: JudgedItemReader;
  listAgentSpecs: ListAgentSpecsPort;
  loadTeams: LoadTeamsPort;
  listPlugins: ListPluginsPort;
  projectRoot: PluginRoot;
  agentsDir: string;
};

/** The use cases of scorecards; `findTarget` and `openReport` are the reports part's. */
export function evalScorecardsModule(
  deps: EvalScorecardsModuleDeps,
  reports: { findTarget: FindTargetPort; openReport: OpenReportPort },
): ScorecardUseCases {
  const { scorecardFacts, evalRuns, evalReports, evalLabels } = deps;
  const { judgedItems, listAgentSpecs, loadTeams } = deps;
  const history = new GitTargetHistoryReader();
  const getScorecards = new GetScorecardsUseCase(
    listAgentSpecs,
    loadTeams,
    new FsProfileRepository(deps.agentsDir),
    history,
    scorecardFacts,
    evalLabels,
    judgedItems,
  );
  return {
    readTargetHistories: new ReadTargetHistoriesUseCase(
      listAgentSpecs,
      loadTeams,
      history,
    ),
    getScorecards,
    getSelfMeasures: new GetSelfMeasuresUseCase(
      deps.evalProposals,
      deps.evalFindings,
      evalRuns,
      evalLabels,
      judgedItems,
      new FsCaseRepository(deps.projectRoot),
      deps.listPlugins,
    ),
    sampleSignalTasks: new SampleSignalTasksUseCase(
      reports.findTarget,
      scorecardFacts,
    ),
    checkSignals: new CheckSignalsUseCase(
      getScorecards,
      scorecardFacts,
      evalRuns,
      evalReports,
      reports.openReport,
    ),
  };
}
