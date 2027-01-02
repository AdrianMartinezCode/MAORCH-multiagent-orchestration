import { describe, expect, it } from "vitest";
import { AgentNotFoundError } from "../../../src/core/agent/domain/errors/agent-not-found.error.ts";
import { AgentListing } from "../../../src/core/agent/domain/model/agent-listing.ts";
import type { Team } from "../../../src/core/agent/domain/model/team.ts";
import type { FindAgentListingPort } from "../../../src/core/agent/ports/in/find-agent-listing.port.ts";
import type { LoadTeamsPort } from "../../../src/core/agent/ports/in/load-teams.port.ts";
import { FindAgentListingQuery } from "../../../src/core/agent/queries/find-agent-listing/find-agent-listing.query.ts";
import type { Approval } from "../../../src/core/approval/domain/model/approval.ts";
import type { ListPendingApprovalsPort } from "../../../src/core/approval/ports/in/list-pending-approvals.port.ts";
import { FindAgentDetailsQuery } from "../../../src/core/engine/find-agent-details/find-agent-details.query.ts";
import { FindAgentDetailsUseCase } from "../../../src/core/engine/find-agent-details/find-agent-details.use-case.ts";
import type { LiveAgentRegistry } from "../../../src/core/engine/live-agent.registry.ts";
import type { GetAgentRulesPort } from "../../../src/core/gate/ports/in/get-agent-rules.port.ts";
import type { ListReachableAgentsPort } from "../../../src/core/gate/ports/in/list-reachable-agents.port.ts";
import { GetAgentRulesQuery } from "../../../src/core/gate/queries/get-agent-rules/get-agent-rules.query.ts";
import { ListReachableAgentsQuery } from "../../../src/core/gate/queries/list-reachable-agents/list-reachable-agents.query.ts";
import type { AgentActivity } from "../../../src/core/turn/domain/model/agent-activity.ts";
import type { LiveTurn } from "../../../src/core/turn/domain/model/live-turn.ts";
import type { GetAgentActivityPort } from "../../../src/core/turn/ports/in/get-agent-activity.port.ts";
import { GetAgentActivityQuery } from "../../../src/core/turn/queries/get-agent-activity/get-agent-activity.query.ts";
import type { WorkflowEntry } from "../../../src/core/workflow/domain/model/workflow-listing.ts";
import type { WorkflowRepository } from "../../../src/core/workflow/ports/out/workflow.repository.ts";
import type { WorktreeInstance } from "../../../src/core/worktree/domain/model/worktree-instance.ts";
import type { ListWorktreesPort } from "../../../src/core/worktree/ports/in/list-worktrees.port.ts";
import { ListWorktreesQuery } from "../../../src/core/worktree/queries/list-worktrees/list-worktrees.query.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { anApproval } from "../fakes/an-approval.ts";

const folder = {
  id: "worker",
  dir: "/r/agents/worker",
  memoryRoot: "/r/data/memory",
};
const spec = anAgentSpec();
const worker = AgentListing.of(folder, { spec });

const aTeam = (id: string, members: string[]): Team => ({
  id,
  name: id,
  description: "d",
  lead: members[0] ?? "worker",
  members,
  workflowNames: [],
  charter: "",
  dir: `/r/teams/${id}`,
});

const entry = (name: string, attachedBy: string[]): WorkflowEntry => ({
  name,
  owner: "shared",
  attachedBy,
  dir: `/r/workflows/${name}`,
});

const instance: WorktreeInstance = {
  agent: "worker",
  thread: "chat",
  path: "/r/data/worktrees/w",
  branch: "agent/worker",
  folder: "w",
  ahead: 1,
  dirty: false,
  pending: 0,
  running: true,
  workspace: "/repo",
  kept: false,
};

const activity: AgentActivity = {
  sessions: [
    {
      thread: "chat",
      sessionId: "s1",
      promptHash: null,
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  pending: [],
  turns: [],
};

function useCaseWith(
  given: {
    listing?: AgentListing;
    teams?: Team[];
    messages?: Record<string, string[]>;
    approvals?: Approval[];
    live?: LiveTurn[];
    instances?: WorktreeInstance[];
    total?: number;
    /** Called when the instances arrive, a turn of the loop after the ask. */
    arrived?: (reads: string[]) => void;
    entries?: WorkflowEntry[];
  } = {},
) {
  const reads: string[] = [];
  const queries: object[] = [];
  const listing = given.listing ?? worker;
  const findListing: FindAgentListingPort = {
    execute: (query) => {
      reads.push("listing");
      queries.push(query);
      return query.id === listing.id ? listing : null;
    },
  };
  const getAgentRules: GetAgentRulesPort = {
    execute: (query) => {
      reads.push("rules");
      queries.push(query);
      return { facts: ["fact"], files: ["rules/a.yaml"] };
    },
  };
  const loadTeams: LoadTeamsPort = {
    execute: () => {
      reads.push("teams");
      return { teams: given.teams ?? [], errors: [] };
    },
  };
  const listReachableAgents: ListReachableAgentsPort = {
    execute: (query) => {
      reads.push("reach");
      queries.push(query);
      return { messages: given.messages ?? {}, tasks: {} };
    },
  };
  const listPendingApprovals: ListPendingApprovalsPort = {
    execute: () => {
      reads.push("approvals");
      return given.approvals ?? [];
    },
  };
  const liveAgents: Pick<LiveAgentRegistry, "live"> = {
    live: (agent) => {
      reads.push("live");
      return (given.live ?? []).filter((t) => t.agent === agent);
    },
  };
  const listWorktrees: ListWorktreesPort = {
    execute: (query) => {
      reads.push("worktrees");
      queries.push(query);
      const instances = given.instances ?? [];
      return new Promise((resolve) =>
        setImmediate(() => {
          given.arrived?.(reads);
          resolve({ instances, total: given.total ?? instances.length });
        }),
      );
    },
  };
  const workflows: Pick<WorkflowRepository, "workflows"> = {
    workflows: () => {
      reads.push("workflows");
      return { workflows: given.entries ?? [], errors: [], unresolved: [] };
    },
  };
  const getAgentActivity: GetAgentActivityPort = {
    execute: (query) => {
      reads.push("activity");
      queries.push(query);
      return activity;
    },
  };
  const useCase = new FindAgentDetailsUseCase(
    findListing,
    getAgentRules,
    loadTeams,
    listReachableAgents,
    listPendingApprovals,
    liveAgents,
    listWorktrees,
    workflows,
    getAgentActivity,
  );
  return {
    details: (id = "worker") => useCase.execute(new FindAgentDetailsQuery(id)),
    reads,
    queries,
  };
}

describe("FindAgentDetailsUseCase", () => {
  it("returns everything about the agent", async () => {
    const turn = { messageId: "m1", agent: "worker", thread: "chat" };
    const { details } = useCaseWith({
      messages: { worker: ["boss"] },
      live: [turn],
      instances: [instance],
      total: 7,
    });

    const { views, ...rest } = await details();

    expect(views).toEqual(expect.any(Object));
    expect(rest).toEqual({
      agent: worker,
      rules: { facts: ["fact"], files: ["rules/a.yaml"] },
      reaches: ["boss"],
      approvals: [],
      live: [turn],
      instances: [instance],
      instancesTotal: 7,
      workflows: [],
      activity,
    });
  });

  it("asks each read for this agent, and reach by messages only", async () => {
    const { details, queries } = useCaseWith();

    await details();

    expect(queries).toEqual([
      new FindAgentListingQuery("worker"),
      new GetAgentRulesQuery(spec),
      new ListReachableAgentsQuery("messages"),
      new ListWorktreesQuery("worker"),
      new GetAgentActivityQuery("worker"),
    ]);
  });

  it("gives an agent that reaches nobody an empty list", async () => {
    const { details } = useCaseWith({ messages: { boss: ["worker"] } });

    expect((await details()).reaches).toEqual([]);
  });

  it("keeps only the agent's own approvals", async () => {
    const own = anApproval();
    const { details } = useCaseWith({
      approvals: [own, anApproval({ id: "a2", agent: "boss" })],
    });

    expect((await details()).approvals).toEqual([own]);
  });

  it("lists the workflows of the agent and of the team that names it", async () => {
    const { details } = useCaseWith({
      listing: AgentListing.of(folder, {
        spec: anAgentSpec({ team: "old" }),
      }),
      teams: [aTeam("dev", ["worker"])],
      entries: [
        entry("ship", ["agent:worker"]),
        entry("review", ["team:dev"]),
        entry("stale", ["team:old"]),
        entry("other", ["agent:boss"]),
      ],
    });

    expect((await details()).workflows).toEqual(["ship", "review"]);
  });

  it("takes the spec's team when no loaded team names the agent", async () => {
    const { details } = useCaseWith({
      listing: AgentListing.of(folder, {
        spec: anAgentSpec({ team: "dev" }),
      }),
      entries: [entry("review", ["team:dev"])],
    });

    expect((await details()).workflows).toEqual(["review"]);
  });

  it("still returns the reads of an agent that does not load", async () => {
    const broken = AgentListing.of(folder, {
      error: new Error("bad agent.md"),
    });
    const { details, queries } = useCaseWith({
      listing: broken,
      teams: [aTeam("dev", ["worker"])],
      entries: [entry("review", ["team:dev"])],
    });

    const found = await details();

    expect(found.agent).toBe(broken);
    expect(found.workflows).toEqual(["review"]);
    expect(found.activity).toEqual(activity);
    expect(queries).toContainEqual(new GetAgentRulesQuery(undefined));
  });

  it("throws AgentNotFoundError for an unknown id and reads nothing else", async () => {
    const { details, reads } = useCaseWith();

    await expect(details("nobody")).rejects.toThrow(AgentNotFoundError);
    expect(reads).toEqual(["listing"]);
    await expect(details("nobody")).rejects.toThrow("no agent 'nobody'");
  });

  it("does every other read before the instances arrive", async () => {
    let before: string[] = [];
    const { details } = useCaseWith({
      arrived: (reads) => {
        before = [...reads];
      },
    });

    await details();

    expect(before).toContain("workflows");
    expect(before).toContain("activity");
  });

  it("reads listing, rules, teams, reach, approvals, live, worktrees, workflows and activity in order", async () => {
    const { details, reads } = useCaseWith();

    await details();

    expect(reads).toEqual([
      "listing",
      "rules",
      "teams",
      "reach",
      "approvals",
      "live",
      "worktrees",
      "workflows",
      "activity",
    ]);
  });
});
