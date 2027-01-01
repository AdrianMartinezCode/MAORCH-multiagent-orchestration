import { threadSubagents } from "../../../turn/domain/model/subagent.ts";
import type { ListSubagentStepsPort } from "../../../turn/ports/in/list-subagent-steps.port.ts";
import { ListSubagentStepsQuery } from "../../../turn/queries/list-subagent-steps/list-subagent-steps.query.ts";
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
    private readonly listSubagentSteps: ListSubagentStepsPort,
  ) {}

  execute({ thread }: GetThreadGraphQuery): ThreadGraph {
    const messages = this.threads.threadMessages(thread);
    // Each message's turn belongs to its recipient; steps exist only for committed turns.
    const subagents = threadSubagents(
      messages.map((m) => ({
        agent: m.to,
        steps: this.listSubagentSteps.execute(new ListSubagentStepsQuery(m.id)),
      })),
    );
    const graph = threadGraph(thread, messages, subagents);
    if (!graph) throw new ThreadNotFoundError(thread);
    return graph;
  }
}
