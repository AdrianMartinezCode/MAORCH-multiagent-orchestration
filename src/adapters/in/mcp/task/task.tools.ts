// Outside callers' task tools on `/mcp/external` (ADR 0066, 0138): each runs
// the task's use cases as the caller; core attaches the session's notices.
import type { ExternalPart } from "../../../../features/types.ts";
import { listAgentsTool } from "../agent/list-agents.tool.ts";
import { cancelTaskTool } from "./cancel-task.tool.ts";
import { createTaskTool } from "./create-task.tool.ts";
import { getTaskTool } from "./get-task.tool.ts";
import { listTasksTool } from "./list-tasks.tool.ts";
import { replyTaskTool } from "./reply-task.tool.ts";
import { watchTaskTool } from "./watch-task.tool.ts";

/** The seven task tools, offered to every outside caller, in list order. */
export const TASKS_EXTERNAL: ExternalPart = {
  tools: [
    listAgentsTool,
    createTaskTool,
    listTasksTool,
    getTaskTool,
    watchTaskTool,
    replyTaskTool,
    cancelTaskTool,
  ],
};
