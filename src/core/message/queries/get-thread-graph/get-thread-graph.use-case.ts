import { threadSubagents } from "../../../turn/domain/model/subagent.ts";
import type { TurnStep } from "../../../turn/domain/model/turn-step.ts";
import { ThreadNotFoundError } from "../../domain/errors/thread-not-found.error.ts";
import {
  type ThreadGraph,
  threadGraph,
} from "../../domain/model/thread-graph.ts";
import type { GetThreadGraphPort } from "../../ports/in/get-thread-graph.port.ts";
import type { ThreadReader } from "../../ports/out/thread.reader.ts";
import type { GetThreadGraphQuery } from "./get-thread-graph.query.ts";

export class GetThreadGraphUseCase implements GetThreadGraphPort {
  constructor(
    private readonly threads: Pick<ThreadReader, "threadMessages">,
    // What the turn repository offers: its out port is closed to this entity.
    private readonly turns: { subagentSteps(messageId: string): TurnStep[] },
  ) {}

  execute({ thread }: GetThreadGraphQuery): ThreadGraph {
    const messages = this.threads.threadMessages(thread);
    const graph = threadGraph(thread, messages);
    if (!graph) throw new ThreadNotFoundError(thread);
    // Each message's turn belongs to its recipient; steps exist only for committed turns.
    graph.subagents = threadSubagents(
      messages.map((m) => ({
        agent: m.to,
        steps: this.turns.subagentSteps(m.id),
      })),
    );
    return graph;
  }
}
