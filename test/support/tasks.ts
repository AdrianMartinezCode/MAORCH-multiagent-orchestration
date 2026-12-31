// The task use cases as `main` wires them, for tests. Give it the same `events`
// the class under test gets, or what the use cases announce is lost.

import { EventBus } from "../../src/adapters/out/memory/event-bus.ts";
import { type TaskModule, taskModule } from "../../src/main/task.module.ts";
import type { EventPublisher } from "../../src/ports/events.ts";
import type { Store } from "../../src/ports/store/store.ts";

export const taskPorts = (
  store: Store,
  events: EventPublisher = new EventBus(),
): TaskModule => taskModule({ store, events });
