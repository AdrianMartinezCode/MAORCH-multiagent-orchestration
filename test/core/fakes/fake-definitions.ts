import type { AgentId } from "../../../src/core/agent/domain/model/agent-id.ts";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { PluginRoot } from "../../../src/core/plugin/domain/model/plugin-root.ts";
import type { Definitions } from "../../../src/ports/definitions.ts";

/** Agents and teams from the lists a test gives; plugins and workflows throw. */
export class FakeDefinitions implements Definitions {
  readonly agentsDir = "/r/agents";
  readonly teamsDir = "teams";
  readonly root: PluginRoot = {
    definitionsDir: "/r",
    repoDir: "/r",
    serverRoot: "/r",
  };
  /** The `workspace` of every `specs` call. */
  readonly askedWorkspaces: (string | undefined)[] = [];

  constructor(
    private readonly agents: AgentSpec[] = [],
    private readonly teamList: ReturnType<Definitions["teams"]>["teams"] = [],
  ) {}

  teams(): ReturnType<Definitions["teams"]> {
    return { teams: this.teamList, errors: [] };
  }

  hasAgent(id: AgentId): boolean {
    return this.agents.some((a) => a.id === id);
  }

  spec(id: AgentId): AgentSpec | null {
    return this.agents.find((a) => a.id === id) ?? null;
  }

  specs(workspace?: string): AgentSpec[] {
    this.askedWorkspaces.push(workspace);
    return this.agents;
  }

  plugins(): never {
    throw new Error("not faked: plugins");
  }
  workflows(): never {
    throw new Error("not faked: workflows");
  }
  workflow(): never {
    throw new Error("not faked: workflow");
  }
  workflowSteps(): never {
    throw new Error("not faked: workflowSteps");
  }
  workflowAt(): never {
    throw new Error("not faked: workflowAt");
  }
  workflowFile(): never {
    throw new Error("not faked: workflowFile");
  }
}
