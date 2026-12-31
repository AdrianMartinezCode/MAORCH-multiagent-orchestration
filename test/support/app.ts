// The server's app as the tests build it. `main/` wires the real one; a
// dependency the app gains is filled in here, not in every test (ADR 0206).
import {
  type AppDeps,
  createApp as app,
} from "../../src/adapters/in/http/app.ts";
import { fsDefinitions } from "../../src/adapters/out/definitions/definitions.ts";
import { gitWorkspace } from "../../src/adapters/out/git/workspace.ts";
import { EventBus } from "../../src/adapters/out/memory/event-bus.ts";
import { approvalApi, taskApi } from "./tasks.ts";

export function createApp(
  deps: Omit<AppDeps, "tasks" | "approvals"> &
    Partial<Pick<AppDeps, "tasks" | "approvals">>,
): ReturnType<typeof app> {
  // One bus for both, or what the use cases announce is lost.
  const events = deps.events ?? new EventBus();
  const definitions = deps.definitions ?? fsDefinitions(deps.agentsDir);
  return app({
    ...deps,
    events,
    definitions,
    approvals:
      deps.approvals ??
      approvalApi({
        store: deps.store,
        events,
        clock: deps.clock,
        ids: deps.ids,
      }),
    tasks:
      deps.tasks ??
      taskApi({
        store: deps.store,
        events,
        gate: deps.gate,
        definitions,
        workspace: deps.workspace ?? gitWorkspace,
        clock: deps.clock,
        ids: deps.ids,
        ...(deps.cancels && { cancels: deps.cancels }),
        ...(deps.taskPollMs !== undefined && { pollMs: deps.taskPollMs }),
      }),
  });
}
