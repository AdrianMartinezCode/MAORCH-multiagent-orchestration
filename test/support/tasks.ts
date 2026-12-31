// The task use cases as `main` wires them, for tests. Give it the same `events`
// the class under test gets, or what the use cases announce is lost.

import { EventBus } from "../../src/adapters/out/memory/event-bus.ts";
import type { TaskServiceDeps } from "../../src/core/app/task-service.ts";
import { ApplyTaskChangesCommand } from "../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { RecordTaskToolCallCommand } from "../../src/core/task/commands/record-task-tool-call/record-task-tool-call.command.ts";
import type { TaskChange } from "../../src/core/task/domain/model/task-change.ts";
import { type TaskModule, taskModule } from "../../src/main/task.module.ts";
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

/** Every task use case over `deps`, as `main` wires them. */
export const taskApi = ({
  events = new EventBus(),
  ...deps
}: Omit<Parameters<typeof taskModule>[0], "lifecycle" | "events" | "store"> & {
  store: TaskServiceDeps["store"];
  events?: EventPublisher | undefined;
}): TaskModule =>
  taskModule({
    ...deps,
    events,
    // Tests give the whole SQLite store; `ServiceStore` asks for less of it.
    lifecycle: taskPorts(deps.store as Store, events),
  });

/** `deps` with the task's use cases built over them, as a `TaskServiceDeps`. */
export const withTasks = <D extends Parameters<typeof taskApi>[0]>(
  deps: D,
): D & { tasks: TaskModule } => ({ ...deps, tasks: taskApi(deps) });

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
