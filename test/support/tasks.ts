// The task use cases as `main` wires them, for tests. Give it the same `events`
// the class under test gets, or what the use cases announce is lost.

import { EventBus } from "../../src/adapters/out/memory/event-bus.ts";
import { ApplyTaskChangesCommand } from "../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { RecordTaskToolCallCommand } from "../../src/core/task/commands/record-task-tool-call/record-task-tool-call.command.ts";
import type { TaskChange } from "../../src/core/task/domain/model/task-change.ts";
import {
  type TaskLifecycleModule,
  taskLifecycleModule,
} from "../../src/main/task-lifecycle.module.ts";
import type { EventPublisher } from "../../src/ports/events.ts";
import type { Store } from "../../src/ports/store/store.ts";

export const taskPorts = (
  store: Store,
  events: EventPublisher = new EventBus(),
): TaskLifecycleModule => taskLifecycleModule({ store, events });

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
