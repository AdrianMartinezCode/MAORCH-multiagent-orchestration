// Evals (ADR 0162) as a feature module (ADR 0128).
import { SqliteDecisionReader } from "../../adapters/out/sqlite/sqlite-decision.reader.ts";
import { SqliteUnitOfWork } from "../../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { restart } from "../../adapters/out/system/self-update.ts";
import type { FindAgentPort } from "../../core/agent/ports/in/find-agent.port.ts";
import type { LoadTeamsPort } from "../../core/agent/ports/in/load-teams.port.ts";
import type { ListRejectedApprovalsPort } from "../../core/approval/ports/in/list-rejected-approvals.port.ts";
import type { Clock } from "../../core/shared/clock.ts";
import type { EventPublisher } from "../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../core/shared/id.generator.ts";
import type { ApplyTaskChangesPort } from "../../core/task/ports/in/apply-task-changes.port.ts";
import type { FindTaskChainPort } from "../../core/task/ports/in/find-task-chain.port.ts";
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
  CONCLUDE_RUN,
  LIST_FINDINGS,
  RECORD_FINDING,
} from "./adapters/in/turn/finding.tools.ts";
import { PROPOSE_CHANGE } from "./adapters/in/turn/proposal.tools.ts";
import {
  CLOSE_REPORT,
  LIST_REPORTS,
  REPORT_BEHAVIOUR,
} from "./adapters/in/turn/report.tools.ts";
import { GitCaseBranchGateway } from "./adapters/out/git/git-case-branch.gateway.ts";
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
import { CloseReportUseCase } from "./commands/close-report/close-report.use-case.ts";
import { ConcludeEvalRunUseCase } from "./commands/conclude-eval-run/conclude-eval-run.use-case.ts";
import { OpenReportUseCase } from "./commands/open-report/open-report.use-case.ts";
import { ProposeChangesUseCase } from "./commands/propose-changes/propose-changes.use-case.ts";
import { RecordFindingUseCase } from "./commands/record-finding/record-finding.use-case.ts";
import { StartInvestigationUseCase } from "./commands/start-investigation/start-investigation.use-case.ts";
import type { CloseReportPort } from "./ports/in/close-report.port.ts";
import type { ConcludeEvalRunPort } from "./ports/in/conclude-eval-run.port.ts";
import type { FindTargetPort } from "./ports/in/find-target.port.ts";
import type { GetReportPort } from "./ports/in/get-report.port.ts";
import type { ListFindingsPort } from "./ports/in/list-findings.port.ts";
import type { ListReportsPort } from "./ports/in/list-reports.port.ts";
import type { OpenReportPort } from "./ports/in/open-report.port.ts";
import type { PrepareProposalsPort } from "./ports/in/prepare-proposals.port.ts";
import type { ProposeChangesPort } from "./ports/in/propose-changes.port.ts";
import type { RecordFindingPort } from "./ports/in/record-finding.port.ts";
import type { EvalRunRepository } from "./ports/out/eval-run.repository.ts";
import type { EvalTaskReader } from "./ports/out/eval-task.reader.ts";
import type { FindingRepository } from "./ports/out/finding.repository.ts";
import type { ProposalRepository } from "./ports/out/proposal.repository.ts";
import type { ReportRepository } from "./ports/out/report.repository.ts";
import { FindTargetUseCase } from "./queries/find-target/find-target.use-case.ts";
import { GetReportUseCase } from "./queries/get-report/get-report.use-case.ts";
import { ListFindingsUseCase } from "./queries/list-findings/list-findings.use-case.ts";
import { ListReportsUseCase } from "./queries/list-reports/list-reports.use-case.ts";
import { PrepareProposalsUseCase } from "./queries/prepare-proposals/prepare-proposals.use-case.ts";

/** What the reports inbox offers its entry points. */
export type ReportUseCases = {
  findTarget: FindTargetPort;
  openReport: OpenReportPort;
  closeReport: CloseReportPort;
  listReports: ListReportsPort;
  getReport: GetReportPort;
};

/** What findings and proposals offer their entry points. */
export type FindingUseCases = {
  recordFinding: RecordFindingPort;
  listFindings: ListFindingsPort;
  concludeRun: ConcludeEvalRunPort;
  prepareProposals: PrepareProposalsPort;
  proposeChanges: ProposeChangesPort;
};

export type EvalsUseCases = {
  reports: ReportUseCases;
  findings: FindingUseCases;
};

declare module "../types.ts" {
  interface FeatureUseCases {
    evals: EvalsUseCases;
  }
}

export type EvalsModuleDeps = {
  store: {
    evalReports: ReportRepository;
    evalTasks: EvalTaskReader;
    evalFindings: FindingRepository;
    evalRuns: EvalRunRepository;
    evalProposals: ProposalRepository;
  } & ConstructorParameters<typeof SqliteUnitOfWork>[0];
  findAgent: FindAgentPort;
  loadTeams: LoadTeamsPort;
  listRejectedApprovals: ListRejectedApprovalsPort;
  applyTaskChanges: ApplyTaskChangesPort;
  findTaskChain: FindTaskChainPort;
  /** The folder of the definitions' repository, where case branches are. */
  definitionsDir: string;
  ids: IdGenerator;
  clock: Pick<Clock, "now">;
  events?: EventPublisher | undefined;
};

/** The use cases of evals, built once per process. */
export function evalsModule(deps: EvalsModuleDeps): EvalsUseCases {
  const { store, findAgent, applyTaskChanges, ids, clock } = deps;
  const { evalReports, evalTasks, evalFindings, evalRuns } = store;
  const unitOfWork = new SqliteUnitOfWork(store);
  const events = deps.events ?? { publish: () => {} };
  const findTarget = new FindTargetUseCase(findAgent, deps.loadTeams);

  const reports: ReportUseCases = {
    findTarget,
    openReport: new OpenReportUseCase(
      evalReports,
      evalTasks,
      findTarget,
      new StartInvestigationUseCase(
        findAgent,
        applyTaskChanges,
        ids,
        unitOfWork,
        events,
      ),
      ids,
      clock,
    ),
    closeReport: new CloseReportUseCase(
      evalReports,
      applyTaskChanges,
      unitOfWork,
      events,
      clock,
    ),
    listReports: new ListReportsUseCase(evalReports),
    getReport: new GetReportUseCase(evalReports),
  };
  const findings: FindingUseCases = {
    recordFinding: new RecordFindingUseCase(
      evalTasks,
      evalFindings,
      ids,
      clock,
    ),
    listFindings: new ListFindingsUseCase(evalFindings),
    concludeRun: new ConcludeEvalRunUseCase(
      evalRuns,
      store.evalProposals,
      clock,
    ),
    prepareProposals: new PrepareProposalsUseCase(
      findTarget,
      evalRuns,
      new GitCaseBranchGateway(deps.definitionsDir),
      deps.listRejectedApprovals,
    ),
    proposeChanges: new ProposeChangesUseCase(
      store.evalProposals,
      findAgent,
      deps.findTaskChain,
      ids,
      clock,
    ),
  };
  return { reports, findings };
}

export const evals = defineFeature({
  id: "evals",
  tools: [
    ...EVALS_TOOLS,
    GET_EVAL_ITEM,
    RECORD_FINDING,
    LIST_FINDINGS,
    // get_scorecard to list_label_queue, then get_calibration and get_self_measures.
    ...EVALS_TEAM_TOOLS.slice(0, 6),
    LIST_REPORTS,
    CLOSE_REPORT,
    ...EVALS_TEAM_TOOLS.slice(6),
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
  holdsTask: (store, task) => store.evalRuns.waits(task.thread).length > 0,
  onStart(deps) {
    interruptDeadRuns(deps);
    // A restart asked for waits for the runs this server works on (ADR 0091).
    restart.holdWhile(() => liveRunsHold(deps));
    // The agents that started a run the last server did not finish hear of it.
    tellLostRuns(deps);
    // `run_eval` starts runs from a turn, which has no task service of its own.
    setRunStarter(runStarterFor(deps));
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
