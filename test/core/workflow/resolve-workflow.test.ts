// Which folders a workflow name may mean, and the error when none has it
// (ADR 0108, 0110).
import { describe, expect, it } from "vitest";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import {
  type WorkflowOwner,
  workflowCandidates,
  workflowNotFound,
} from "../../../src/core/workflow/domain/model/resolve-workflow.ts";

const OWNERS = [
  { kind: "agent", id: "lead" },
  { kind: "team", id: "dev" },
] as WorkflowOwner[];

describe("workflowCandidates", () => {
  it("lists each owner's folder in order, then the shared one", () => {
    expect(workflowCandidates("/r", OWNERS, "ship")).toEqual([
      { dir: "/r/agents/lead/workflows/ship", owner: "agent" },
      { dir: "/r/teams/dev/workflows/ship", owner: "team" },
      { dir: "/r/workflows/ship", owner: "shared" },
    ]);
  });
});

describe("workflowNotFound", () => {
  it("names the first owner's file and every place looked in", () => {
    const error = workflowNotFound("/r", OWNERS, "ship");
    expect(error).toBeInstanceOf(AgentConfigError);
    expect(error.file).toBe("/r/agents/lead/workflows/ship/WORKFLOW.md");
    expect(error.field).toBe("workflows");
    expect(error.message).toBe(
      `/r/agents/lead/workflows/ship/WORKFLOW.md: "workflows" workflow "ship" is in none of agent's, team's workflows/ nor the shared workflows/`,
    );
  });
});
