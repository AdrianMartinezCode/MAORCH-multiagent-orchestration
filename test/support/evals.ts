// The evals use cases over a test's store, as `main` builds them, for a test
// that makes its deps by hand.
import type { SqliteStore } from "../../src/adapters/out/sqlite/sqlite-store.ts";
import { SqliteUnitOfWork } from "../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { Clock } from "../../src/core/shared/clock.ts";
import type { EventPublisher } from "../../src/core/shared/event.publisher.ts";
import type { IdGenerator } from "../../src/core/shared/id.generator.ts";
import { FindTaskChainUseCase } from "../../src/core/task/queries/find-task-chain/find-task-chain.use-case.ts";
import { evalReportsModule } from "../../src/features/evals/eval-reports.module.ts";
import { evalScorecardsModule } from "../../src/features/evals/eval-scorecards.module.ts";
import { systemClock } from "../clock.ts";
import { hostPorts } from "../ports.ts";
import { projectDeps, type TestProject } from "./agents.ts";
import { taskPorts } from "./tasks.ts";

export const evalsFeatures = ({
  store,
  project,
  clock = systemClock,
  events,
  ids = hostPorts.ids,
}: {
  store: SqliteStore;
  project: TestProject;
  clock?: Pick<Clock, "now">;
  events?: EventPublisher;
  ids?: IdGenerator;
}) => {
  const { agents, agentsDir, projectRoot } = projectDeps(project);
  const reports = evalReportsModule({
    evalReports: store.evalReports,
    evalTasks: store.evalTasks,
    evalFindings: store.evalFindings,
    evalRuns: store.evalRuns,
    evalProposals: store.evalProposals,
    unitOfWork: new SqliteUnitOfWork(store),
    findAgent: agents.find,
    loadTeams: agents.loadTeams,
    listRejectedApprovals: { execute: () => [] },
    applyTaskChanges: taskPorts(store).applyTaskChanges,
    findTaskChain: new FindTaskChainUseCase(store.tasks),
    projectRoot,
    ids,
    clock,
    events,
  });
  const scorecards = evalScorecardsModule(
    {
      scorecardFacts: store.scorecardFacts,
      evalRuns: store.evalRuns,
      evalReports: store.evalReports,
      evalFindings: store.evalFindings,
      evalProposals: store.evalProposals,
      evalLabels: store.evalLabels,
      judgedItems: store.judgedItems,
      listAgentSpecs: agents.listSpecs,
      loadTeams: agents.loadTeams,
      listPlugins: { execute: () => ({ plugins: [], errors: [] }) },
      projectRoot,
      agentsDir,
    },
    reports.reports,
  );
  return { evals: { ...reports, scorecards } };
};
