// The reports inbox, findings and proposals: a part of the evals module.
import type { FindAgentPort } from "../../core/agent/ports/in/find-agent.port.ts";
import type { LoadTeamsPort } from "../../core/agent/ports/in/load-teams.port.ts";
import type { ListRejectedApprovalsPort } from "../../core/approval/ports/in/list-rejected-approvals.port.ts";
import type { PluginRoot } from "../../core/plugin/domain/model/plugin-root.ts";
import type { Clock } from "../../core/shared/clock.ts";
import type { EventPublisher } from "../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../core/shared/unit-of-work.ts";
import type { ApplyTaskChangesPort } from "../../core/task/ports/in/apply-task-changes.port.ts";
import type { FindTaskChainPort } from "../../core/task/ports/in/find-task-chain.port.ts";
import { GitCaseBranchGateway } from "./adapters/out/git/git-case-branch.gateway.ts";
import { CloseReportUseCase } from "./commands/close-report/close-report.use-case.ts";
import { ConcludeEvalRunUseCase } from "./commands/conclude-eval-run/conclude-eval-run.use-case.ts";
import { OpenReportUseCase } from "./commands/open-report/open-report.use-case.ts";
import { ProposeChangesUseCase } from "./commands/propose-changes/propose-changes.use-case.ts";
import { RecordFindingUseCase } from "./commands/record-finding/record-finding.use-case.ts";
import type { StartServerRunPort } from "../workflows/ports/in/start-server-run.port.ts";
import { WorkflowsInvestigationRunGateway } from "./adapters/out/workflows/workflows-investigation-run.gateway.ts";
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

export type EvalReportsModuleDeps = {
  evalReports: ReportRepository;
  evalTasks: EvalTaskReader;
  evalFindings: FindingRepository;
  evalRuns: EvalRunRepository;
  evalProposals: ProposalRepository;
  findAgent: FindAgentPort;
  loadTeams: LoadTeamsPort;
  listRejectedApprovals: ListRejectedApprovalsPort;
  applyTaskChanges: ApplyTaskChangesPort;
  findTaskChain: FindTaskChainPort;
  unitOfWork: UnitOfWork;
  /** Its definitions' repository is where case branches are. */
  projectRoot: Pick<PluginRoot, "definitionsDir">;
  ids: IdGenerator;
  clock: Pick<Clock, "now">;
  events?: EventPublisher | undefined;
  /** The workflows' start, and who is offered the `workflow` tool. */
  investigationRun?:
    | {
        readonly start: StartServerRunPort;
        readonly offers: (agent: string) => boolean;
      }
    | undefined;
};

/** The use cases of reports, findings and proposals. */
export function evalReportsModule(deps: EvalReportsModuleDeps): {
  reports: ReportUseCases;
  findings: FindingUseCases;
} {
  const { evalReports, evalTasks, evalFindings, evalRuns } = deps;
  const { findAgent, applyTaskChanges, unitOfWork, ids, clock } = deps;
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
        deps.investigationRun &&
          new WorkflowsInvestigationRunGateway(
            deps.investigationRun.start,
            unitOfWork,
            deps.investigationRun.offers,
            (line) => console.error(line),
          ),
      ),
      ids,
      clock,
      unitOfWork,
      events,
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
      deps.evalProposals,
      clock,
      unitOfWork,
    ),
    prepareProposals: new PrepareProposalsUseCase(
      findTarget,
      evalRuns,
      new GitCaseBranchGateway(deps.projectRoot.definitionsDir),
      deps.listRejectedApprovals,
    ),
    proposeChanges: new ProposeChangesUseCase(
      deps.evalProposals,
      findAgent,
      deps.findTaskChain,
      ids,
      clock,
      unitOfWork,
    ),
  };
  return { reports, findings };
}
