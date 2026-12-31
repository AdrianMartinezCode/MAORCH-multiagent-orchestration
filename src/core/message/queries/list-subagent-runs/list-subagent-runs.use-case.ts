import {
  type SubagentRun,
  subagentRuns,
} from "../../../turn/domain/model/subagent.ts";
import type { TurnStep } from "../../../turn/domain/model/turn-step.ts";
import { ThreadNotFoundError } from "../../domain/errors/thread-not-found.error.ts";
import type { ListSubagentRunsPort } from "../../ports/in/list-subagent-runs.port.ts";
import type { ThreadReader } from "../../ports/out/thread.reader.ts";
import type { ListSubagentRunsQuery } from "./list-subagent-runs.query.ts";

export class ListSubagentRunsUseCase implements ListSubagentRunsPort {
  constructor(
    private readonly threads: Pick<ThreadReader, "threadMessages">,
    // What the turn repository offers: its out port is closed to this entity.
    private readonly turns: { subagentSteps(messageId: string): TurnStep[] },
  ) {}

  execute({ thread, agent, type }: ListSubagentRunsQuery): SubagentRun[] {
    const messages = this.threads.threadMessages(thread);
    if (messages.length === 0) throw new ThreadNotFoundError(thread);
    return subagentRuns(
      messages.map((m) => ({
        messageId: m.id,
        agent: m.to,
        steps: this.turns.subagentSteps(m.id),
      })),
      agent,
      type,
    );
  }
}
