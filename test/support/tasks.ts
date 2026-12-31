// The task use cases as `main` wires them, for tests. Give it the same `events`
// the class under test gets, or what the use cases announce is lost.

import { EventBus } from "../../src/adapters/out/memory/event-bus.ts";
import { systemClock } from "../../src/adapters/out/system/clock.ts";
import type { Caller } from "../../src/core/domain/caller.ts";
import { ApplyTaskChangesCommand } from "../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { CancelTaskCommand } from "../../src/core/task/commands/cancel-task/cancel-task.command.ts";
import { CreateTaskCommand } from "../../src/core/task/commands/create-task/create-task.command.ts";
import { RecordTaskToolCallCommand } from "../../src/core/task/commands/record-task-tool-call/record-task-tool-call.command.ts";
import { ReplyTaskCommand } from "../../src/core/task/commands/reply-task/reply-task.command.ts";
import type { TaskChange } from "../../src/core/task/domain/model/task-change.ts";
import type { FeatureDeps } from "../../src/features/feature-deps.ts";
import { agentModule } from "../../src/main/agent.module.ts";
import { gateModule } from "../../src/main/gate.module.ts";
import { messageModule } from "../../src/main/message.module.ts";
import {
  type QuestionModule,
  questionModule,
} from "../../src/main/question.module.ts";
import { type TaskModule, taskModule } from "../../src/main/task.module.ts";
import {
  type TaskLifecycleModule,
  taskLifecycleModule,
} from "../../src/main/task-lifecycle.module.ts";
import type { Clock } from "../../src/ports/clock.ts";
import type { EventPublisher } from "../../src/ports/events.ts";
import type { Store } from "../../src/ports/store/store.ts";

export const taskPorts = (
  store: Store,
  events: EventPublisher = new EventBus(),
  clock: Clock = systemClock,
): TaskLifecycleModule & QuestionModule => {
  const message = messageModule({ store, events, clock });
  return {
    ...taskLifecycleModule({ store, events, clock, message }),
    ...questionModule({ store, events, clock, message }),
  };
};

/** Every task use case over `deps`, as `main` wires them. */
export const taskApi = ({
  events = new EventBus(),
  gate,
  effects,
  ...deps
}: Omit<
  Parameters<typeof taskModule>[0],
  | "lifecycle"
  | "events"
  | "store"
  | "authorizeAction"
  | "listAgents"
  | "resolveTaskTarget"
> &
  Omit<Parameters<typeof gateModule>[0], "store"> & {
    store: FeatureDeps["store"];
    events?: EventPublisher | undefined;
  }): TaskModule & QuestionModule => {
  // Tests give the whole SQLite store; `FeatureStore` asks for less of it.
  const lifecycle = taskPorts(deps.store as Store, events, deps.clock);
  return {
    ...taskModule({
      ...deps,
      ...gateModule({ gate, store: deps.store, ...(effects && { effects }) }),
      ...agentModule({ definitions: deps.definitions }),
      events,
      lifecycle,
    }),
    answerQuestion: lifecycle.answerQuestion,
    askQuestions: lifecycle.askQuestions,
    confirmAnswer: lifecycle.confirmAnswer,
    relayAnswer: lifecycle.relayAnswer,
    listPendingQuestions: lifecycle.listPendingQuestions,
  };
};

/** `deps` with the task's use cases built over them, as a `FeatureDeps`. */
export const withTasks = <D extends Parameters<typeof taskApi>[0]>(
  deps: D,
): D & { tasks: TaskModule & QuestionModule } => ({
  ...deps,
  tasks: taskApi(deps),
});

// The calls of an outside caller, as the goldens write them.
type Outside = { tasks: FeatureDeps["tasks"] };

export const createTask = (
  { tasks }: Outside,
  caller: Caller,
  req: { agent: string; input: string },
) =>
  tasks.createTask.execute(
    new CreateTaskCommand(caller, req.agent, req.input, "external"),
  );

export const replyTask = (
  { tasks }: Outside,
  caller: Caller,
  taskId: string,
  message: string,
) =>
  tasks.replyTask.execute(
    new ReplyTaskCommand(caller, taskId, message, "external"),
  );

export const cancelTask = (
  { tasks }: Outside,
  caller: Caller,
  taskId: string,
) =>
  tasks.cancelTask.execute(new CancelTaskCommand(caller, taskId, "external"));

/** Records each tool call on its task, as `main/stack.ts` subscribes it. */
export const recordToolCalls = (store: Store, events: EventPublisher) => {
  const { recordTaskToolCall } = taskPorts(store, events);
  return events.subscribe((e) => {
    if (e.type !== "tool_result") return;
    recordTaskToolCall.execute(
      new RecordTaskToolCallCommand(
        e.messageId,
        e.agent,
        e.call,
        e.decision,
        e.parent,
      ),
    );
  });
};

/** Applies task changes as a committing turn does, without a turn. */
export const applyChanges = (store: Store, changes: TaskChange[]) =>
  taskPorts(store).applyTaskChanges.execute(
    new ApplyTaskChangesCommand(changes),
  );
