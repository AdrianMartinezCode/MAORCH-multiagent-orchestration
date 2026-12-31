import { z } from "zod";
import { ListAgentsQuery } from "../../../../core/agent/queries/list-agents/list-agents.query.ts";
import { ListTeamsQuery } from "../../../../core/agent/queries/list-teams/list-teams.query.ts";
import type { AgentUseCases } from "../../../../core/engine/entity-use-cases.ts";
import type { Caller } from "../../../../core/shared/caller.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { parseArgs, text, toolSchema } from "../tool-schema.ts";

const schema = z.object({
  workspace: text("workspace")
    .optional()
    .describe(
      "Optional: a folder (path). A plugin's agents, and their teams, whose repo does not contain it are left out",
    ),
});

export const listAgentsTool = {
  name: "list_agents",
  description:
    "The agents and teams on this server, what each does, and whether it accepts tasks from you. Address a team as `team:<id>` in create_task: its lead takes the task and routes it to members.",
  inputSchema: toolSchema(schema),
  async call(
    deps: { agents: Pick<AgentUseCases, "list" | "listTeams"> },
    caller: Caller,
    args: Record<string, unknown>,
  ) {
    const { workspace } = parseArgs(schema, args);
    const agents = deps.agents.list.execute(
      new ListAgentsQuery(caller, workspace),
    );
    return {
      agents,
      teams: deps.agents.listTeams.execute(
        new ListTeamsQuery(agents, workspace !== undefined),
      ),
    };
  },
} satisfies ExternalTool;
