// `runner: code` (ADR 0084): the agent's own `run(turn)` from agent.ts runs
// the whole turn. Tools it calls through `turn.tool` go through the gate
// like a native turn's; their sends, questions and task changes commit with
// the turn in one transaction.

import { turnInfo } from "../../agent/domain/model/agent-code.ts";
import type { AgentFolderReader } from "../../agent/ports/out/agent-folder.reader.ts";
import type { Message } from "../../message/domain/model/message.ts";
import type { GetThreadContextPort } from "../../message/ports/in/get-thread-context.port.ts";
import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import { GetThreadContextQuery } from "../../message/queries/get-thread-context/get-thread-context.query.ts";
import type { Clock } from "../../shared/clock.ts";
import type { IdGenerator } from "../../shared/id.generator.ts";
import type { TurnResult } from "../../turn/domain/model/turn.ts";
import type { AgentRunner } from "../../turn/ports/out/agent.runner.ts";
import { CommitTurnCommand } from "../commit-turn/commit-turn.command.ts";
import type { CommitTurnPort } from "../commit-turn/commit-turn.port.ts";
import { ReleaseTurnCommand } from "../release-turn/release-turn.command.ts";
import type { ReleaseTurnPort } from "../release-turn/release-turn.port.ts";
import { RunToolCallCommand } from "../run-tool-call/run-tool-call.command.ts";
import type { RunToolCallPort } from "../run-tool-call/run-tool-call.port.ts";
import { type Effects, newEffects } from "../run-tool-call/turn-effects.ts";
import { HISTORY_LIMIT } from "../turn-context.ts";
import { whenFree } from "../when-free.ts";

export class CodeRunner implements AgentRunner {
  constructor(
    private readonly messages: Pick<MessageQueue, "history">,
    private readonly getThreadContext: GetThreadContextPort,
    private readonly runToolCall: RunToolCallPort,
    private readonly commitTurn: CommitTurnPort,
    private readonly releaseTurn: ReleaseTurnPort,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async deliver(
    message: Message,
    agent: AgentFolderReader,
    signal?: AbortSignal,
  ): Promise<TurnResult> {
    try {
      const effects = newEffects();
      const { id, output } = await this.run(message, agent, effects, signal);
      signal?.throwIfAborted();
      await this.commit(message, id, output, effects);
      return { status: "done", output };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return whenFree(this.clock, "release turn", () =>
        this.releaseTurn.execute(new ReleaseTurnCommand(message, error)),
      );
    }
  }

  /** The agent's `run`, with its tool calls held in `effects`. */
  private async run(
    message: Message,
    agent: AgentFolderReader,
    effects: Effects,
    signal: AbortSignal | undefined,
  ): Promise<{ id: string; output: string }> {
    const { spec, tools, code } = await agent.loadWithCode();
    if (!code.run) {
      throw new Error(
        `agent '${spec.id}' has runner: code but agents/${spec.id}/agent.ts has no run`,
      );
    }
    const thread = this.getThreadContext.execute(
      new GetThreadContextQuery(message),
    );
    const scope = { trigger: message, spec, agent, tools, thread };
    const history = this.messages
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
        const call = { id: this.ids.uuid(), name, args };
        return this.runToolCall.execute(
          new RunToolCallCommand(call, effects, scope),
        );
      },
    });
    if (typeof output !== "string") {
      throw new Error(`agents/${spec.id}/agent.ts: run must return text`);
    }
    return { id: spec.id, output };
  }

  private async commit(
    trigger: Message,
    agent: string,
    output: string,
    fx: Effects,
  ): Promise<void> {
    const commit = {
      trigger,
      agent,
      output,
      toolCalls: fx.toolCalls,
      outgoing: fx.outgoing,
      audit: fx.audit,
      steps: fx.steps,
      questions: fx.questions,
      taskOps: fx.taskOps,
    };
    await whenFree(this.clock, "commit turn", () =>
      this.commitTurn.execute(new CommitTurnCommand(commit)),
    );
  }
}
