// `runner: code` (ADR 0084): the agent's own `run(turn)` from agent.ts runs
// the whole turn. Tools it calls through `turn.tool` go through the gate
// like a native turn's; their sends, questions and task changes commit with
// the turn in one transaction.

import { turnInfo } from "../../agent/domain/model/agent-code.ts";
import type { AgentFolderReader } from "../../agent/ports/out/agent-folder.reader.ts";
import { CommitTurnCommand } from "../../engine/commit-turn/commit-turn.command.ts";
import type {
  CommitTasks,
  TaskReads,
  ThreadContextReads,
} from "../../engine/entity-use-cases.ts";
import { ReleaseTurnCommand } from "../../engine/release-turn/release-turn.command.ts";
import { RunToolCallCommand } from "../../engine/run-tool-call/run-tool-call.command.ts";
import type { RunToolCallPort } from "../../engine/run-tool-call/run-tool-call.port.ts";
import { newEffects } from "../../engine/run-tool-call/turn-effects.ts";
import type {
  CommitRepositories,
  FeatureToolRepositories,
} from "../../engine/tool-call/tool-call-context.ts";
import { HISTORY_LIMIT } from "../../engine/turn-context.ts";
import { whenFree } from "../../engine/when-free.ts";
import type { Message } from "../../message/domain/model/message.ts";
import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import type { ThreadReader } from "../../message/ports/out/thread.reader.ts";
import { GetThreadContextQuery } from "../../message/queries/get-thread-context/get-thread-context.query.ts";
import type { Clock } from "../../shared/clock.ts";
import type { EventPublisher } from "../../shared/event.publisher.ts";
import type { IdGenerator } from "../../shared/id.generator.ts";
import type { TurnResult } from "../../turn/domain/model/turn.ts";
import type { AgentRunner } from "../../turn/ports/out/agent.runner.ts";

export type CodeRunnerDeps = {
  store: CommitRepositories &
    FeatureToolRepositories &
    Pick<MessageQueue, "release" | "history"> &
    Pick<ThreadReader, "threadTurns" | "threadTainted">;
  /** What the turn's commit and its tools ask of the task entity. */
  tasks: CommitTasks & TaskReads & ThreadContextReads;
  ids: IdGenerator;
  clock: Clock;
  events?: EventPublisher;
  /** Runs one tool call through the gate and holds what it produces. */
  runToolCall: RunToolCallPort;
};

export class CodeRunner implements AgentRunner {
  constructor(private readonly deps: CodeRunnerDeps) {}

  async deliver(
    message: Message,
    agent: AgentFolderReader,
    signal?: AbortSignal,
  ): Promise<TurnResult> {
    const { store, clock } = this.deps;
    try {
      const { spec, tools, code } = await agent.loadWithCode();
      if (!code.run) {
        throw new Error(
          `agent '${spec.id}' has runner: code but agents/${spec.id}/agent.ts has no run`,
        );
      }
      const fx = newEffects();
      const scope = {
        trigger: message,
        spec,
        agent,
        tools,
        thread: this.deps.tasks.getThreadContext.execute(
          new GetThreadContextQuery(message),
        ),
      };
      const history = store
        .history(spec.id, message.thread, HISTORY_LIMIT)
        .filter((m) => m.id !== message.id && m.createdAt <= message.createdAt);
      const output = await code.run({
        ...turnInfo(spec, message),
        message,
        spec,
        history,
        ...(signal && { signal }),
        tool: async (name, args) => {
          signal?.throwIfAborted();
          const call = { id: this.deps.ids.uuid(), name, args };
          return this.deps.runToolCall.execute(
            new RunToolCallCommand(call, fx, scope),
          );
        },
      });
      if (typeof output !== "string") {
        throw new Error(`agents/${spec.id}/agent.ts: run must return text`);
      }
      signal?.throwIfAborted();
      const commit = {
        trigger: message,
        agent: spec.id,
        output,
        toolCalls: fx.toolCalls,
        outgoing: fx.outgoing,
        audit: fx.audit,
        steps: fx.steps,
        questions: fx.questions,
        taskOps: fx.taskOps,
      };
      await whenFree(clock, "commit turn", () =>
        this.deps.tasks.commitTurn.execute(new CommitTurnCommand(commit)),
      );
      return { status: "done", output };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return whenFree(clock, "release turn", () =>
        this.deps.tasks.releaseTurn.execute(
          new ReleaseTurnCommand(message, error),
        ),
      );
    }
  }
}
