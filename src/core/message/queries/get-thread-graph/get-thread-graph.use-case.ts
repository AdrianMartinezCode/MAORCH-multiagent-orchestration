import type { StepStore } from "../../../../ports/store/step.ts";
import { threadSubagents } from "../../../turn/domain/model/subagent.ts";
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
    private readonly steps: Pick<StepStore, "subagentSteps">,
  ) {}

  execute({ thread }: GetThreadGraphQuery): ThreadGraph {
    const messages = this.threads.threadMessages(thread);
    const graph = threadGraph(thread, messages);
    if (!graph) throw new ThreadNotFoundError(thread);
    // Each message's turn belongs to its recipient; steps exist only for committed turns.
    graph.subagents = threadSubagents(
      messages.map((m) => ({
        agent: m.to,
        steps: this.steps.subagentSteps(m.id),
      })),
    );
    return graph;
  }
}
