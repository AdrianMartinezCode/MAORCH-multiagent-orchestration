import { z } from "zod";
import { ListAgentsQuery } from "../../../../core/agent/queries/list-agents/list-agents.query.ts";
import { listTeams } from "../../../../core/app/queries/team-list.ts";
import type { Caller } from "../../../../core/domain/caller.ts";
import type { FeatureTasks } from "../../../../features/feature-deps.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import type { Definitions } from "../../../../ports/definitions.ts";
import { parseArgs, toolSchema } from "../tool-schema.ts";
import { text } from "./task-args.ts";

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
    deps: {
      tasks: Pick<FeatureTasks, "listAgents">;
      definitions: Definitions;
    },
    caller: Caller,
    args: Record<string, unknown>,
  ) {
    const { workspace } = parseArgs(schema, args);
    const agents = deps.tasks.listAgents.execute(
      new ListAgentsQuery(caller, workspace),
    );
    return {
      agents,
      teams: listTeams(deps.definitions, agents, workspace !== undefined),
    };
  },
} satisfies ExternalTool;
