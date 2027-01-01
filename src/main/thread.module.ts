// The queries about threads (ADR 0206), built by hand over one store.

import type { GetThreadGraphPort } from "../core/message/ports/in/get-thread-graph.port.ts";
import type { GetThreadMetricsPort } from "../core/message/ports/in/get-thread-metrics.port.ts";
import type { ListSubagentRunsPort } from "../core/message/ports/in/list-subagent-runs.port.ts";
import type { ListThreadsPort } from "../core/message/ports/in/list-threads.port.ts";
import type { ReadConversationPort } from "../core/message/ports/in/read-conversation.port.ts";
import type { ReadThreadMessagesPort } from "../core/message/ports/in/read-thread-messages.port.ts";
import type { ThreadReader } from "../core/message/ports/out/thread.reader.ts";
import { GetThreadGraphUseCase } from "../core/message/queries/get-thread-graph/get-thread-graph.use-case.ts";
import { GetThreadMetricsUseCase } from "../core/message/queries/get-thread-metrics/get-thread-metrics.use-case.ts";
import { ListSubagentRunsUseCase } from "../core/message/queries/list-subagent-runs/list-subagent-runs.use-case.ts";
import { ListThreadsUseCase } from "../core/message/queries/list-threads/list-threads.use-case.ts";
import { ReadConversationUseCase } from "../core/message/queries/read-conversation/read-conversation.use-case.ts";
import { ReadThreadMessagesUseCase } from "../core/message/queries/read-thread-messages/read-thread-messages.use-case.ts";
import type { TurnRepository } from "../core/turn/ports/out/turn.repository.ts";
import { ListSubagentStepsUseCase } from "../core/turn/queries/list-subagent-steps/list-subagent-steps.use-case.ts";

export type ThreadModule = {
  listThreads: ListThreadsPort;
  readThreadMessages: ReadThreadMessagesPort;
  readConversation: ReadConversationPort;
  getThreadGraph: GetThreadGraphPort;
  listSubagentRuns: ListSubagentRunsPort;
  getThreadMetrics: GetThreadMetricsPort;
};

export function threadModule(
  store: ThreadReader & { turns: TurnRepository },
): ThreadModule {
  // The turn's query the graph and the subagent runs ask.
  const listSubagentSteps = new ListSubagentStepsUseCase(store.turns);
  return {
    listThreads: new ListThreadsUseCase(store),
    readThreadMessages: new ReadThreadMessagesUseCase(store),
    readConversation: new ReadConversationUseCase(store),
    getThreadGraph: new GetThreadGraphUseCase(store, listSubagentSteps),
    listSubagentRuns: new ListSubagentRunsUseCase(store, listSubagentSteps),
    getThreadMetrics: new GetThreadMetricsUseCase(store),
  };
}
