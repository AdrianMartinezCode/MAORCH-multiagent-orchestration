import {
  type AgentSpec,
  namedModel,
} from "../../agent/domain/model/agent-spec.ts";
import type { ListAgentListingsPort } from "../../agent/ports/in/list-agent-listings.port.ts";
import { ListAgentListingsQuery } from "../../agent/queries/list-agent-listings/list-agent-listings.query.ts";
import type { ListPendingApprovalsPort } from "../../approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { ListReachableAgentsPort } from "../../gate/ports/in/list-reachable-agents.port.ts";
import { ListReachableAgentsQuery } from "../../gate/queries/list-reachable-agents/list-reachable-agents.query.ts";
import type { CountQueuedMessagesPort } from "../../message/ports/in/count-queued-messages.port.ts";
import { CountQueuedMessagesQuery } from "../../message/queries/count-queued-messages/count-queued-messages.query.ts";
import type { FindModelKindPort } from "../../model/ports/in/find-model-kind.port.ts";
import { FindModelKindQuery } from "../../model/queries/find-model-kind/find-model-kind.query.ts";
import type { ListPendingQuestionsPort } from "../../question/ports/in/list-pending-questions.port.ts";
import { ListPendingQuestionsQuery } from "../../question/queries/list-pending-questions/list-pending-questions.query.ts";
import { runState, shownState } from "../../turn/domain/model/live-turn.ts";
import { recommendedShapes } from "../../workflow/domain/model/recommended-shapes.ts";
import type { ShapeSummary } from "../../workflow/domain/model/shape-runs.ts";
import type { ShapeRunsReader } from "../../workflow/ports/out/shape-runs.reader.ts";
import type { LiveAgentRegistry } from "../live-agent.registry.ts";
import type {
  AgentOverview,
  ListAgentOverviewsPort,
} from "./list-agent-overviews.port.ts";
import type { ListAgentOverviewsQuery } from "./list-agent-overviews.query.ts";

export class ListAgentOverviewsUseCase implements ListAgentOverviewsPort {
  constructor(
    private readonly listListings: ListAgentListingsPort,
    private readonly listReachableAgents: ListReachableAgentsPort,
    private readonly countQueuedMessages: CountQueuedMessagesPort,
    private readonly listPendingApprovals: ListPendingApprovalsPort,
    private readonly listPendingQuestions: ListPendingQuestionsPort,
    private readonly shapeRuns: Pick<ShapeRunsReader, "shapes">,
    private readonly liveAgents: Pick<LiveAgentRegistry, "run">,
    private readonly findModelKind?: FindModelKindPort,
  ) {}

  execute(_query: ListAgentOverviewsQuery): AgentOverview[] {
    const queued = this.countQueuedMessages.execute(
      new CountQueuedMessagesQuery(),
    );
    const { messages: reaches, tasks: handsTasks } =
      this.listReachableAgents.execute(new ListReachableAgentsQuery());
    const pending = this.pendingByAgent();
    const shapes = this.shapeRuns.shapes();
    return this.listListings
      .execute(new ListAgentListingsQuery())
      .map((agent): AgentOverview => {
        const run = this.liveAgents.run(agent.id);
        const seen = {
          agent,
          state: shownState(runState(run), pending[agent.id] ?? 0),
          running: run?.running ?? 0,
          pending: pending[agent.id] ?? 0,
          queued: queued[agent.id] ?? 0,
        };
        // One broken agent.md must not hide the others.
        if (!agent.spec) {
          return { ...seen, workflows: [], reaches: [], handsTasksTo: [] };
        }
        const { id } = agent.spec;
        const named = namedModel(agent.spec);
        return {
          ...seen,
          modelKind:
            named?.of === "catalog"
              ? this.findModelKind?.execute(new FindModelKindQuery(named.name))
              : undefined,
          workflows: stepsOfAgent(shapes, agent.spec),
          reaches: reaches[id] ?? [],
          handsTasksTo: handsTasks[id] ?? [],
        };
      });
  }

  /** Approvals and questions both wait for the human (ADR 0037, 0055). */
  private pendingByAgent(): Record<string, number> {
    const pending: Record<string, number> = {};
    for (const { agent } of [
      ...this.listPendingApprovals.execute(new ListPendingApprovalsQuery()),
      ...this.listPendingQuestions.execute(new ListPendingQuestionsQuery()),
    ]) {
      pending[agent] = (pending[agent] ?? 0) + 1;
    }
    return pending;
  }
}

/** The shapes recommended to an agent in which a step names it, with those steps' ids. */
function stepsOfAgent(
  shapes: readonly ShapeSummary[],
  { id, workflows = [] }: AgentSpec,
): { name: string; steps: string[] }[] {
  const names = workflows.map((w) => w.name);
  return recommendedShapes(shapes, id, names).flatMap(({ name, steps }) => {
    const own = steps.filter((s) => s.agent === id).map((s) => s.id);
    return own.length > 0 ? [{ name, steps: own }] : [];
  });
}
