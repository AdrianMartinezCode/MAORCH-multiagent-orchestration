import { isFeatureAction, registry } from "../../../../features/registry.ts";
import type { FeatureAction } from "../../../../features/types.ts";
import { actingWorkspace } from "../../../task/domain/model/task-workspace.ts";
import { FindThreadTaskQuery } from "../../../task/queries/find-thread-task/find-thread-task.query.ts";
import type { ChainState, Interceptor } from "../interceptor.ts";
import { required } from "../required.ts";
import { laterRefusalAsError, stop } from "./stop.ts";

/** A feature tool's checks, then the facts the gate sees (ADR 0128). */
export const checkGuards: Interceptor = {
  stage: "guards",
  id: "core:guards",
  core: true,
  async run(state, next) {
    const action = required(state.action, "action");
    // Code and capability tools get no guards and no facts.
    if (action.kind === "custom_tool" || action.kind === "tool") return next();
    if (isFeatureAction(action)) return featureGuards(state, action, next);
    // A message to a plugin's agent needs the task's workspace (ADR 0164).
    if (action.kind === "send_message") {
      const { spec, trigger, tasks } = state.ctx;
      const task = tasks.findThreadTask.execute(
        new FindThreadTaskQuery(trigger.thread),
      );
      const workspace = actingWorkspace(task, spec);
      if (workspace) state.facts = { workspace };
    }
    await next();
  },
};

/** A feature tool's own checks and gate facts, found by call name. */
async function featureGuards(
  state: ChainState,
  action: FeatureAction,
  next: () => Promise<void>,
) {
  const tool = registry.tools.get(state.call.name);
  let ready = action;
  const prepare = tool?.prepare?.bind(tool);
  if (prepare) {
    const made = laterRefusalAsError(() => prepare(action, state.ctx));
    const prepared = made instanceof Promise ? await made : made;
    if ("error" in prepared) return stop(state, prepared.error);
    ready = prepared.action;
    if (prepared.team) state.team = prepared.team;
  }
  state.action = ready;
  const label = tool?.label?.(ready);
  if (label) state.label = { action: ready.kind, args: label };
  const whole = tool?.whole?.(ready);
  if (whole) state.whole = whole;
  const facts = tool?.facts?.(ready, state.ctx);
  if (facts) state.facts = facts;
  await next();
}
