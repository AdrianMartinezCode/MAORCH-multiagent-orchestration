// The server's app as the tests build it. `main/` wires the real one; a
// dependency the app gains is filled in here, not in every test (ADR 0206).
import {
  type AppDeps,
  createApp as app,
} from "../../src/adapters/in/http/app.ts";
import { EventBus } from "../../src/adapters/out/memory/event-bus.ts";
import type { Store } from "../../src/ports/store/store.ts";
import { taskPorts } from "./tasks.ts";

export function createApp(
  deps: Omit<AppDeps, "tasks"> & Partial<Pick<AppDeps, "tasks">>,
): ReturnType<typeof app> {
  // One bus for both, or what the use cases announce is lost.
  const events = deps.events ?? new EventBus();
  return app({
    ...deps,
    events,
    // Tests give the whole SQLite store; `AppDeps` asks for less of it.
    tasks: deps.tasks ?? taskPorts(deps.store as Store, events),
  });
}
