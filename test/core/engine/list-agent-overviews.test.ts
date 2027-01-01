import { describe, expect, it } from "vitest";
import { AgentListing } from "../../../src/core/agent/domain/model/agent-listing.ts";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { ListAgentListingsPort } from "../../../src/core/agent/ports/in/list-agent-listings.port.ts";
import type { Approval } from "../../../src/core/approval/domain/model/approval.ts";
import type { ListPendingApprovalsPort } from "../../../src/core/approval/ports/in/list-pending-approvals.port.ts";
import { ListAgentOverviewsQuery } from "../../../src/core/engine/list-agent-overviews/list-agent-overviews.query.ts";
import { ListAgentOverviewsUseCase } from "../../../src/core/engine/list-agent-overviews/list-agent-overviews.use-case.ts";
import type { LiveAgentRegistry } from "../../../src/core/engine/live-agent.registry.ts";
import type { ListReachableAgentsPort } from "../../../src/core/gate/ports/in/list-reachable-agents.port.ts";
import type { CountQueuedMessagesPort } from "../../../src/core/message/ports/in/count-queued-messages.port.ts";
import type { FindModelKindPort } from "../../../src/core/model/ports/in/find-model-kind.port.ts";
import { FindModelKindQuery } from "../../../src/core/model/queries/find-model-kind/find-model-kind.query.ts";
import type { Question } from "../../../src/core/question/domain/model/question.ts";
import type { ListPendingQuestionsPort } from "../../../src/core/question/ports/in/list-pending-questions.port.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import type { AgentRun } from "../../../src/core/turn/domain/model/live-turn.ts";
import type { Workflow } from "../../../src/core/workflow/domain/model/workflow.ts";
import type { WorkflowEntry } from "../../../src/core/workflow/domain/model/workflow-listing.ts";
import type { WorkflowRepository } from "../../../src/core/workflow/ports/out/workflow.repository.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { anApproval } from "../fakes/an-approval.ts";

const folder = (id: string) => ({
  id,
  dir: `/r/agents/${id}`,
  memoryRoot: "/r/data/memory",
});
const loaded = (over: Partial<AgentSpec> = {}) => {
  const spec = anAgentSpec(over);
  return AgentListing.of(folder(spec.id), { spec });
};

const entry = (name: string, attachedBy: string[]): WorkflowEntry => ({
  name,
  owner: "shared",
  attachedBy,
  dir: `/r/workflows/${name}`,
});

/** A workflow whose one step, `build`, names `agent`. */
const workflowNaming = (dir: string, agent: string): Workflow => ({
  name: dir.slice(dir.lastIndexOf("/") + 1),
  description: "d",
  kind: "sequence",
  settings: {},
  body: "",
  dir,
  depth: 1,
  files: [
    {
      name: "build",
      path: "build.md",
      group: "",
      description: "Build it",
      agent,
      extra: {},
    },
  ],
  subs: [],
});

function useCaseWith(
  given: {
    listings?: AgentListing[];
    queued?: Record<string, number>;
    messages?: Record<string, string[]>;
    tasks?: Record<string, string[]>;
    approvals?: Approval[];
    questions?: Question[];
    entries?: WorkflowEntry[];
    workflow?: (dir: string) => Workflow;
    runs?: Record<string, AgentRun>;
    kinds?: boolean;
  } = {},
) {
  const reads: string[] = [];
  const kindQueries: FindModelKindQuery[] = [];
  const listListings: ListAgentListingsPort = {
    execute: () => {
      reads.push("listings");
      return given.listings ?? [loaded()];
    },
  };
  const listReachableAgents: ListReachableAgentsPort = {
    execute: (query) => {
      reads.push(query.only ? `reach:${query.only}` : "reach");
      return { messages: given.messages ?? {}, tasks: given.tasks ?? {} };
    },
  };
  const countQueuedMessages: CountQueuedMessagesPort = {
    execute: () => {
      reads.push("queued");
      return given.queued ?? {};
    },
  };
  const listPendingApprovals: ListPendingApprovalsPort = {
    execute: () => {
      reads.push("approvals");
      return given.approvals ?? [];
    },
  };
  const listPendingQuestions: ListPendingQuestionsPort = {
    execute: () => {
      reads.push("questions");
      return given.questions ?? [];
    },
  };
  const workflows: Pick<WorkflowRepository, "workflows" | "workflow"> = {
    workflows: () => {
      reads.push("workflows");
      return { workflows: given.entries ?? [], errors: [], unresolved: [] };
    },
    workflow: (dir) => {
      reads.push(`workflow:${dir}`);
      return (given.workflow ?? ((d) => workflowNaming(d, "worker")))(dir);
    },
  };
  const liveAgents: Pick<LiveAgentRegistry, "run"> = {
    run: (agent) => given.runs?.[agent],
  };
  const findModelKind: FindModelKindPort = {
    execute: (query) => {
      kindQueries.push(query);
      return "chain";
    },
  };
  const useCase = new ListAgentOverviewsUseCase(
    listListings,
    listReachableAgents,
    countQueuedMessages,
    listPendingApprovals,
    listPendingQuestions,
    workflows,
    liveAgents,
    given.kinds === false ? undefined : findModelKind,
  );
  return {
    overviews: () => useCase.execute(new ListAgentOverviewsQuery()),
    reads,
    kindQueries,
  };
}

describe("ListAgentOverviewsUseCase", () => {
  it("returns one overview per listing, in listing order", () => {
    const worker = loaded();
    const boss = loaded({ id: "boss" });
    const { overviews } = useCaseWith({
      listings: [worker, boss],
      queued: { worker: 2 },
      messages: { worker: ["boss"] },
      tasks: { boss: ["worker"] },
    });

    const idle = { state: "idle", running: 0, pending: 0, workflows: [] };
    expect(overviews()).toEqual([
      {
        ...idle,
        agent: worker,
        queued: 2,
        reaches: ["boss"],
        handsTasksTo: [],
      },
      {
        ...idle,
        agent: boss,
        queued: 0,
        reaches: [],
        handsTasksTo: ["worker"],
      },
    ]);
  });

  it("shows an agent with pending approvals and questions as waiting", () => {
    const { overviews } = useCaseWith({
      approvals: [anApproval(), anApproval({ id: "a2", agent: "boss" })],
      questions: [aQuestion()],
      runs: { worker: { last: "error", running: 0 } },
    });

    expect(overviews()).toMatchObject([
      { state: "waiting", running: 0, pending: 2 },
    ]);
  });

  it("shows an agent with a running turn as thinking, even with pending approvals", () => {
    const { overviews } = useCaseWith({
      approvals: [anApproval()],
      runs: { worker: { last: "idle", running: 2 } },
    });

    expect(overviews()).toMatchObject([
      { state: "thinking", running: 2, pending: 1 },
    ]);
  });

  it("shows how the last turn ended when nothing runs or waits", () => {
    const { overviews } = useCaseWith({
      runs: { worker: { last: "error", running: 0 } },
    });

    expect(overviews()).toMatchObject([
      { state: "error", running: 0, pending: 0 },
    ]);
  });

  it("asks the model kind of a provider agent with a model", () => {
    const { overviews, kindQueries } = useCaseWith({
      listings: [loaded({ route: "provider", model: "fast" })],
    });

    expect(overviews()).toMatchObject([{ modelKind: "chain" }]);
    expect(kindQueries).toEqual([new FindModelKindQuery("fast")]);
  });

  it("asks no model kind for another route or a provider agent with no model", () => {
    const { overviews, kindQueries } = useCaseWith({
      listings: [
        loaded({ route: "claude-code", model: "opus" }),
        loaded({ id: "boss", route: "provider" }),
      ],
    });

    expect(overviews().map((o) => o.modelKind)).toEqual([undefined, undefined]);
    expect(kindQueries).toEqual([]);
  });

  it("gives no model kind when there are no models", () => {
    const { overviews } = useCaseWith({
      listings: [loaded({ route: "provider", model: "fast" })],
      kinds: false,
    });

    expect(overviews().map((o) => o.modelKind)).toEqual([undefined]);
  });

  it("gives a broken agent its runs and queue but no workflows, reach or model kind", () => {
    const broken = AgentListing.of(folder("worker"), {
      error: new Error("bad agent.md"),
    });
    const { overviews, kindQueries } = useCaseWith({
      listings: [broken],
      queued: { worker: 1 },
      messages: { worker: ["boss"] },
      tasks: { worker: ["boss"] },
      entries: [entry("ship", ["agent:worker"])],
      approvals: [anApproval()],
    });

    expect(overviews()).toEqual([
      {
        agent: broken,
        state: "waiting",
        running: 0,
        pending: 1,
        queued: 1,
        workflows: [],
        reaches: [],
        handsTasksTo: [],
      },
    ]);
    expect(kindQueries).toEqual([]);
  });

  it("gives the steps that name the agent in its own and its team's workflows", () => {
    const { overviews } = useCaseWith({
      listings: [loaded({ team: "dev" })],
      entries: [
        entry("ship", ["agent:worker"]),
        entry("review", ["team:dev"]),
        entry("other", ["agent:boss"]),
      ],
    });

    expect(overviews().map((o) => o.workflows)).toEqual([
      [
        { name: "ship", steps: ["build"] },
        { name: "review", steps: ["build"] },
      ],
    ]);
  });

  it("reads each attached workflow folder once and no unattached one", () => {
    const { overviews, reads } = useCaseWith({
      listings: [loaded(), loaded({ id: "boss" })],
      entries: [
        entry("ship", ["agent:worker", "agent:boss"]),
        entry("loose", []),
      ],
    });

    overviews();

    expect(reads.filter((r) => r.startsWith("workflow:"))).toEqual([
      "workflow:/r/workflows/ship",
    ]);
  });

  it("leaves a workflow folder that does not load out of the steps", () => {
    const { overviews } = useCaseWith({
      entries: [
        entry("bad", ["agent:worker"]),
        entry("ship", ["agent:worker"]),
      ],
      workflow: (dir) => {
        if (dir.endsWith("bad")) {
          throw new AgentConfigError(`${dir}/WORKFLOW.md`, "name", "bad");
        }
        return workflowNaming(dir, "worker");
      },
    });

    expect(overviews().map((o) => o.workflows)).toEqual([
      [{ name: "ship", steps: ["build"] }],
    ]);
  });

  it("rethrows any other error of reading a workflow folder", () => {
    const { overviews } = useCaseWith({
      entries: [entry("ship", ["agent:worker"])],
      workflow: () => {
        throw new Error("disk gone");
      },
    });

    expect(overviews).toThrow("disk gone");
  });

  it("reads queue, reach, approvals, questions, workflows and then listings", () => {
    const { overviews, reads } = useCaseWith({
      entries: [entry("ship", ["agent:worker"])],
    });

    overviews();

    expect(reads).toEqual([
      "queued",
      "reach",
      "approvals",
      "questions",
      "workflows",
      "workflow:/r/workflows/ship",
      "listings",
    ]);
  });
});
