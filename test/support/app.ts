// The server's app as the tests build it. `main/` wires the real one; a
// dependency the app gains is filled in here, not in every test (ADR 0206).

import {
  type AppDeps,
  createApp as app,
} from "../../src/adapters/in/http/app.ts";
import { gitWorkspace } from "../../src/adapters/out/git/workspace.ts";
import { EventBus } from "../../src/adapters/out/memory/event-bus.ts";
import type { EntityDeps } from "../../src/core/app/act.ts";
import { fsProject, projectDeps, type TestProject } from "./agents.ts";
import {
  approvalApi,
  externalCallerApi,
  messageApi,
  subscriptionsApi,
  taskApi,
} from "./tasks.ts";

/** The fields filled in from the project when a test gives none. */
type Filled =
  | "messages"
  | "tasks"
  | "approvals"
  | "subscriptions"
  | "authenticateExternalCaller"
  | Exclude<keyof EntityDeps, "agentsDir">;

export function createApp({
  project: given,
  ...deps
}: Omit<AppDeps, Filled> &
  Partial<Pick<AppDeps, Filled>> & { project?: TestProject }): ReturnType<
  typeof app
> {
  // One bus for both, or what the use cases announce is lost.
  const events = deps.events ?? new EventBus();
  const project = given ?? fsProject(deps.agentsDir, [], deps.memoryRoot);
  const entities = { ...projectDeps(project), ...deps };
  const tasks =
    deps.tasks ??
    taskApi({
      store: deps.store,
      events,
      gate: deps.gate,
      project,
      workspace: deps.workspace ?? gitWorkspace,
      clock: deps.clock,
      ids: deps.ids,
      ...(deps.cancels && { cancels: deps.cancels }),
      ...(deps.taskPollMs !== undefined && { pollMs: deps.taskPollMs }),
    });
  return app({
    ...entities,
    events,
    messages:
      deps.messages ??
      messageApi({
        ...entities,
        events,
        clock: deps.clock,
        ids: deps.ids,
      }),
    subscriptions:
      deps.subscriptions ??
      subscriptionsApi(
        deps.store,
        entities.agents.exists,
        deps.clock,
        tasks.createTask,
      ),
    authenticateExternalCaller:
      deps.authenticateExternalCaller ??
      externalCallerApi(deps.store, deps.clock, deps.ids).authenticate,
    approvals:
      deps.approvals ??
      approvalApi({
        store: deps.store,
        events,
        clock: deps.clock,
        ids: deps.ids,
      }),
    tasks,
  });
}
