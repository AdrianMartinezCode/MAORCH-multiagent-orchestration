// Messages and threads over HTTP. `app.ts` mounts the three groups at
// different places, which keeps the order of its routes.
import type { Hono } from "hono";
import type { GetThreadGraphPort } from "../../../../core/message/ports/in/get-thread-graph.port.ts";
import type { GetThreadMetricsPort } from "../../../../core/message/ports/in/get-thread-metrics.port.ts";
import type { ListSubagentRunsPort } from "../../../../core/message/ports/in/list-subagent-runs.port.ts";
import type { ListThreadsPort } from "../../../../core/message/ports/in/list-threads.port.ts";
import type { ReadConversationPort } from "../../../../core/message/ports/in/read-conversation.port.ts";
import type { ReadThreadMessagesPort } from "../../../../core/message/ports/in/read-thread-messages.port.ts";
import type { ListThreadWorkflowsPort } from "../../../../core/workflow/ports/in/list-thread-workflows.port.ts";
import { getThreadGraphRoute } from "./get-thread-graph.route.ts";
import { getThreadMetricsRoute } from "./get-thread-metrics.route.ts";
import { listSubagentRunsRoute } from "./list-subagent-runs.route.ts";
import { listThreadsRoute } from "./list-threads.route.ts";
import { readThreadMessagesRoute } from "./read-thread-messages.route.ts";

export { postMessageRoute } from "./post-message.route.ts";
export { postWebhookMessageRoute } from "./post-webhook-message.route.ts";

/** What the thread routes ask. */
export type ThreadPorts = {
  listThreads: ListThreadsPort;
  readThreadMessages: ReadThreadMessagesPort;
  readConversation: ReadConversationPort;
  getThreadGraph: GetThreadGraphPort;
  listSubagentRuns: ListSubagentRunsPort;
  getThreadMetrics: GetThreadMetricsPort;
};

export function threadRoutes(
  app: Hono,
  threads: ThreadPorts,
  listThreadWorkflows: ListThreadWorkflowsPort,
): void {
  listThreadsRoute(app, threads.listThreads, listThreadWorkflows);
  getThreadGraphRoute(app, threads.getThreadGraph);
  listSubagentRunsRoute(app, threads.listSubagentRuns);
  getThreadMetricsRoute(app, threads.getThreadMetrics);
  readThreadMessagesRoute(app, threads);
}
