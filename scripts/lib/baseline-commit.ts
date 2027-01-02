// Times the real CommitTurnUseCase against a temporary database, wired with the
// server's own modules.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { EventBus } from "../../src/adapters/out/memory/event-bus.ts";
import { SqliteDatabase } from "../../src/adapters/out/sqlite/sqlite-database.ts";
import { systemIds } from "../../src/adapters/out/system/ids.ts";
import { systemClock } from "../../src/adapters/out/system/system-clock.ts";
import { CommitTurnCommand } from "../../src/core/engine/commit-turn/commit-turn.command.ts";
import { SendMessageCommand } from "../../src/core/message/commands/send-message/send-message.command.ts";
import type { TurnStep } from "../../src/core/turn/domain/model/turn-step.ts";
import { engineModule } from "../../src/main/engine.module.ts";
import { externalCallerModule } from "../../src/main/external-caller.module.ts";
import { messageModule } from "../../src/main/message.module.ts";
import { questionModule } from "../../src/main/question.module.ts";
import { readsModule } from "../../src/main/reads.module.ts";
import { taskLifecycleModule } from "../../src/main/task-lifecycle.module.ts";
import { summarize } from "./baseline-stats.ts";

export type CommitShape = {
  messages: number;
  taskChanges: number;
  questions: number;
  auditRows: number;
  steps: number;
  stepBytes: number;
};

const WRITER = "bench-writer";
const READER = "bench-reader";
const BODY = "x".repeat(200);

const times = <T>(n: number, of: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => of(i));

/** A tool call step whose JSON is about `bytes` long. */
function step(bytes: number): TurnStep {
  const empty = { kind: "tool_call", name: "Read", args: {}, result: "" };
  const pad = Math.max(0, bytes - JSON.stringify(empty).length);
  return { ...empty, kind: "tool_call", result: "x".repeat(pad) };
}

/** Commits `rounds` turns of one shape, after one warm-up turn that is not counted. */
export function timeCommits(rounds: number, shape: CommitShape) {
  const dir = mkdtempSync(join(tmpdir(), "infra-baseline-"));
  try {
    const store = new SqliteDatabase(join(dir, "bus.db"));
    try {
      const events = new EventBus();
      const clock = systemClock;
      const reads = readsModule(store);
      const message = messageModule({
        store,
        reads,
        events,
        clock,
        ids: systemIds,
      });
      const externalCallers = externalCallerModule({
        store,
        clock,
        ids: systemIds,
      });
      const tasks = {
        ...taskLifecycleModule({ store, reads, events, clock, message }),
        ...questionModule({
          store,
          reads,
          events,
          clock,
          message,
          externalCallers,
        }),
      };
      const { commitTurn } = engineModule({ ...tasks, store, events });

      const ms: number[] = [];
      for (let round = 0; round <= rounds; round++) {
        const thread = `thread-${round}`;
        message.sendMessage.execute(
          new SendMessageCommand({
            thread,
            from: "human",
            to: WRITER,
            kind: "tell",
            body: BODY,
            hops: 0,
          }),
        );
        const trigger = store.claimNext(WRITER);
        if (!trigger) throw new Error("no message to commit a turn for");
        const command = new CommitTurnCommand({
          trigger,
          agent: WRITER,
          output: BODY,
          toolCalls: [],
          outgoing: times(shape.messages, () => ({
            thread,
            from: WRITER,
            to: READER,
            kind: "tell" as const,
            body: BODY,
            hops: 1,
          })),
          questions: times(shape.questions, (i) => ({
            id: `q-${round}-${i}`,
            agent: WRITER,
            thread,
            messageId: trigger.id,
            question: BODY,
            options: [],
            multiple: false,
          })),
          taskOps: times(shape.taskChanges, (i) => ({
            op: "create" as const,
            id: `task-${round}-${i}`,
            agent: READER,
            input: BODY,
            requestedBy: WRITER,
            replyThread: thread,
          })),
          audit: times(shape.auditRows, () => ({
            agent: WRITER,
            action: "send_message",
            args: { to: READER, body: BODY },
            decision: "allow" as const,
            rule: "bench/0",
            messageId: trigger.id,
          })),
          steps: times(shape.steps, () => step(shape.stepBytes)),
        });
        const from = performance.now();
        commitTurn.execute(command);
        if (round > 0) ms.push(performance.now() - from);
      }
      return { rounds, shape, ms: summarize(ms) };
    } finally {
      store.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
