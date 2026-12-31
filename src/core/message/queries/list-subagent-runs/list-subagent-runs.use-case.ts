import {
  type SubagentRun,
  subagentRuns,
} from "../../../turn/domain/model/subagent.ts";
import type { ListSubagentStepsPort } from "../../../turn/ports/in/list-subagent-steps.port.ts";
import { ListSubagentStepsQuery } from "../../../turn/queries/list-subagent-steps/list-subagent-steps.query.ts";
import { ThreadNotFoundError } from "../../domain/errors/thread-not-found.error.ts";
import type { ListSubagentRunsPort } from "../../ports/in/list-subagent-runs.port.ts";
import type { ThreadReader } from "../../ports/out/thread.reader.ts";
import type { ListSubagentRunsQuery } from "./list-subagent-runs.query.ts";

export class ListSubagentRunsUseCase implements ListSubagentRunsPort {
  constructor(
    private readonly threads: Pick<ThreadReader, "threadMessages">,
    private readonly listSubagentSteps: ListSubagentStepsPort,
  ) {}

  execute({ thread, agent, type }: ListSubagentRunsQuery): SubagentRun[] {
    const messages = this.threads.threadMessages(thread);
    if (messages.length === 0) throw new ThreadNotFoundError(thread);
    return subagentRuns(
      messages.map((m) => ({
        messageId: m.id,
        agent: m.to,
        steps: this.listSubagentSteps.execute(new ListSubagentStepsQuery(m.id)),
      })),
      agent,
      type,
    );
  }
}
