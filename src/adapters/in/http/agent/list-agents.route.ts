import type { Hono } from "hono";
import type { AgentListing } from "../../../../core/agent/domain/model/agent-listing.ts";
import type { ListAgentListingsPort } from "../../../../core/agent/ports/in/list-agent-listings.port.ts";
import { ListAgentListingsQuery } from "../../../../core/agent/queries/list-agent-listings/list-agent-listings.query.ts";
import type { ListPendingApprovalsPort } from "../../../../core/approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../../core/approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { EntityDeps } from "../../../../core/engine/entity-use-cases.ts";
import type { ListReachableAgentsPort } from "../../../../core/gate/ports/in/list-reachable-agents.port.ts";
import { ListReachableAgentsQuery } from "../../../../core/gate/queries/list-reachable-agents/list-reachable-agents.query.ts";
import type { CountQueuedMessagesPort } from "../../../../core/message/ports/in/count-queued-messages.port.ts";
import { CountQueuedMessagesQuery } from "../../../../core/message/queries/count-queued-messages/count-queued-messages.query.ts";
import type { FindModelKindPort } from "../../../../core/model/ports/in/find-model-kind.port.ts";
import { FindModelKindQuery } from "../../../../core/model/queries/find-model-kind/find-model-kind.query.ts";
import type { ListPendingQuestionsPort } from "../../../../core/question/ports/in/list-pending-questions.port.ts";
import { ListPendingQuestionsQuery } from "../../../../core/question/queries/list-pending-questions/list-pending-questions.query.ts";
import {
  type AgentRun,
  runState,
  shownState,
} from "../../../../core/turn/domain/model/live-turn.ts";
import {
  agentSteps,
  type WorkflowFolder,
} from "../../../../core/workflow/domain/model/workflow-listing.ts";
import {
  type AgentResponse,
  agentResponse,
  brokenAgentResponse,
} from "./agent.response.ts";

export type ListAgentsRouteDeps = {
  countQueuedMessages: CountQueuedMessagesPort;
  listListings: ListAgentListingsPort;
  workflows: Pick<EntityDeps["workflows"], "workflows" | "workflow">;
  listPendingApprovals: ListPendingApprovalsPort;
  listPendingQuestions: ListPendingQuestionsPort;
  listReachableAgents: ListReachableAgentsPort;
  findModelKind?: FindModelKindPort;
  /** The agent's runs, kept from live events. */
  run: (agent: string) => AgentRun | undefined;
};

/** `GET /api/agents`: core's agents, then each loaded plugin's (ADR 0154). */
export function listAgentsRoute(app: Hono, deps: ListAgentsRouteDeps): void {
  app.get("/api/agents", (c) => {
    const queued = deps.countQueuedMessages.execute(
      new CountQueuedMessagesQuery(),
    );
    const { messages: reaches, tasks: handsTasks } =
      deps.listReachableAgents.execute(new ListReachableAgentsQuery());
    const pending: Record<string, number> = {};
    // Approvals and questions both wait for the human (ADR 0037, 0055).
    for (const a of [
      ...deps.listPendingApprovals.execute(new ListPendingApprovalsQuery()),
      ...deps.listPendingQuestions.execute(new ListPendingQuestionsQuery()),
    ]) {
      pending[a.agent] = (pending[a.agent] ?? 0) + 1;
    }
    const shown = (id: string) => ({
      state: shownState(runState(deps.run(id)), pending[id] ?? 0),
      running: deps.run(id)?.running ?? 0,
      pending: pending[id] ?? 0,
    });
    const listing = deps.workflows.workflows();
    // Every attached folder, read once.
    const folders = new Map<string, WorkflowFolder>();
    for (const { dir, attachedBy } of listing.workflows) {
      if (attachedBy.length === 0) continue;
      try {
        folders.set(dir, { workflow: deps.workflows.workflow(dir) });
      } catch (err) {
        folders.set(dir, { broken: String(err) });
      }
    }
    const row = (agent: AgentListing): AgentResponse => {
      // Absent for core's agents; set for a plugin's, also when it fails to load.
      const plugin = agent.pluginId;
      // One broken agent.md must not hide the others.
      if (!agent.spec) {
        const { error } = agent;
        return brokenAgentResponse({
          id: agent.id,
          plugin,
          error: error instanceof Error ? error.message : String(error),
          run: shown(agent.id),
          queued: queued[agent.id] ?? 0,
        });
      }
      const { id, route, model, team } = agent.spec;
      return agentResponse(agent.spec, {
        plugin,
        modelKind:
          route === "provider" && model
            ? deps.findModelKind?.execute(new FindModelKindQuery(model))
            : undefined,
        workflows: agentSteps(listing, folders, id, team),
        reaches: reaches[id] ?? [],
        handsTasksTo: handsTasks[id] ?? [],
        run: shown(id),
        queued: queued[id] ?? 0,
      });
    };
    return c.json(
      deps.listListings.execute(new ListAgentListingsQuery()).map(row),
    );
  });
}
