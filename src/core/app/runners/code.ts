// `runner: code` (ADR 0084): the agent's own `run(turn)` from agent.ts runs
// the whole turn. Tools it calls through `turn.tool` go through the gate
// like a native turn's; their sends, questions and task changes commit with
// the turn in one transaction.

import type { Clock } from "../../../ports/clock.ts";
import type { Definitions } from "../../../ports/definitions.ts";
import type { EventPublisher } from "../../../ports/events.ts";
import type { Gate } from "../../../ports/gate.ts";
import type { Ids } from "../../../ports/ids.ts";
import type { AgentRunner, TurnResult } from "../../../ports/runner.ts";
import type { MessageQueue } from "../../../ports/store/queue.ts";
import type { ThreadQueries } from "../../../ports/store/thread.ts";
import { turnInfo } from "../../agent/domain/model/agent-code.ts";
import type { AgentFolderReader } from "../../agent/ports/out/agent-folder.reader.ts";
import type { Envelope } from "../../domain/message.ts";
import type {
  ActStore,
  ApprovalUseCases,
  EntityDeps,
  TaskReads,
} from "../act.ts";
import type { CancelRegistry } from "../cancel.ts";
import { type CommitStore, type CommitTasks, commitTurn } from "../commit.ts";
import { HISTORY_LIMIT } from "../context.ts";
import { threadContext } from "../thread-context.ts";
import { whenFree } from "../when-free.ts";
import { callTool, newEffects } from "./native.ts";
import { releaseOrCancelled } from "./release.ts";

export type CodeRunnerDeps = {
  store: CommitStore &
    ActStore &
    Pick<MessageQueue, "release" | "history"> &
    Pick<ThreadQueries, "threadTurns" | "threadTainted">;
  /** What the turn's commit and its tools ask of the task entity. */
  tasks: CommitTasks & TaskReads;
  gate: Gate;
  approvals: ApprovalUseCases;
  ids: Ids;
  clock: Clock;
  definitions: Definitions;
  events?: EventPublisher;
  /** For the plugin tools (ADR 0160). */
  pluginsFile?: string;
  cancels?: CancelRegistry;
} & EntityDeps;

export class CodeRunner implements AgentRunner {
  constructor(private readonly deps: CodeRunnerDeps) {}

  async deliver(
    message: Envelope,
    agent: AgentFolderReader,
    signal?: AbortSignal,
  ): Promise<TurnResult> {
    const { store, events, clock } = this.deps;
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
        thread: threadContext(store, message),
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
          return callTool({ id: this.deps.ids.uuid(), name, args }, fx, scope, {
            ...this.deps,
          });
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
        commitTurn(store, commit, this.deps.tasks, events),
      );
      return { status: "done", output };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return whenFree(clock, "release turn", () =>
        releaseOrCancelled(store, message, error),
      );
    }
  }
}
