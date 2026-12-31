import type { FeatureAction } from "../../../features/types.ts";
import { UnknownTeamError } from "../../agent/domain/errors/unknown-team.error.ts";
import type { TeamId } from "../../agent/domain/model/agent-id.ts";
import {
  addressedTo,
  addressOf,
  type Target,
} from "../../agent/domain/model/team-address.ts";
import { ResolveAddressQuery } from "../../agent/queries/resolve-address/resolve-address.query.ts";
import type { Action } from "../../gate/domain/model/action.ts";
import type { GateInput } from "../../gate/domain/model/gate-input.ts";
import { Task } from "../../task/domain/model/task.ts";
import { pluginMarks } from "../../task/domain/model/task-event.ts";
import { taskRelation } from "../../task/domain/model/task-relation.ts";
import { actingWorkspace } from "../../task/domain/model/task-workspace.ts";
import { CheckTaskActionQuery } from "../../task/queries/check-task-action/check-task-action.query.ts";
import { FindDelegationFactsQuery } from "../../task/queries/find-delegation-facts/find-delegation-facts.query.ts";
import { FindTaskChainQuery } from "../../task/queries/find-task-chain/find-task-chain.query.ts";
import { FindThreadTaskQuery } from "../../task/queries/find-thread-task/find-thread-task.query.ts";
import { ListTaskEventsOfTypeQuery } from "../../task/queries/list-task-events-of-type/list-task-events-of-type.query.ts";
import { ResolveTaskWorkspaceQuery } from "../../task/queries/resolve-task-workspace/resolve-task-workspace.query.ts";
import type { ChainContext } from "../tool-call/interceptor.ts";
import { asTask } from "./task-action.ts";

/**
 * A task tool's checks before the gate, in the order core ran them: `team:<id>`
 * becomes its lead (ADR 0096), then the delegation guards (ADR 0067), a read of
 * a missing task, and the workspace (ADR 0073).
 */
export function prepareTask(
  action: FeatureAction,
  ctx: ChainContext,
): { action: FeatureAction; team?: TeamId } | { error: string } {
  const { spec, trigger } = ctx;
  let ready: Action = asTask(action);
  let team: TeamId | undefined;
  const address = addressOf(ready);
  if (address !== undefined) {
    let target: Target;
    try {
      const query = new ResolveAddressQuery(address);
      target = ctx.agents.resolveAddress.execute(query);
    } catch (e) {
      if (!(e instanceof UnknownTeamError)) throw e;
      return { error: e.message };
    }
    ready = addressedTo(ready, target);
    team = target.team;
  }
  ctx.tasks.checkTaskAction.execute(
    new CheckTaskActionQuery(ready, spec.id, trigger.thread),
  );
  if (ready.kind === "get_task") {
    const query = new FindTaskChainQuery(ready.taskId);
    if (ctx.tasks.findTaskChain.execute(query).length === 0) {
      return { error: `no task ${ready.taskId}` };
    }
  }
  if (ready.kind === "create_task") {
    const ws = ctx.tasks.resolveTaskWorkspace.execute(
      new ResolveTaskWorkspaceQuery(ready.agent, ready.workspace),
    );
    const { workspace: _, ...rest } = ready;
    ready = { ...rest, ...ws };
  }
  return {
    action: ready as unknown as FeatureAction,
    ...(team && { team }),
  };
}

/**
 * The facts the gate sees: delegation facts for a create, counting tasks this
 * turn already created as open (ADR 0067), or whose task a cancel, read or
 * reply names (ADR 0090).
 */
export function taskGateFacts(
  action: FeatureAction,
  ctx: ChainContext,
): NonNullable<GateInput["task"]> | undefined {
  const { spec, trigger } = ctx;
  const task = asTask(action);
  if (task.kind === "create_task") {
    const facts = ctx.tasks.findDelegationFacts.execute(
      new FindDelegationFactsQuery(spec.id, trigger.thread),
    );
    const pending = ctx.taskOps.filter((o) => o.op === "create");
    facts.openTasks = (facts.openTasks ?? 0) + pending.length;
    // What the turn's earlier creates hold is no longer there to hand out.
    if (facts.budgetLeft !== undefined) {
      facts.budgetLeft -= pending.reduce((n, o) => n + (o.budgetUsd ?? 0), 0);
    }
    const own = Task.idOf(trigger.thread);
    const current = ctx.tasks.findThreadTask.execute(
      new FindThreadTaskQuery(trigger.thread),
    );
    const workspace = actingWorkspace(current, spec);
    const withWorkspace = workspace ? { ...facts, workspace } : facts;
    if (!own) return withWorkspace;
    const marks = pluginMarks(
      ctx.tasks.listTaskEventsOfType.execute(
        new ListTaskEventsOfTypeQuery(own, "plugin.landed"),
      ),
      ctx.tasks.listTaskEventsOfType.execute(
        new ListTaskEventsOfTypeQuery(own, "plugin.registered"),
      ),
    );
    return { ...withWorkspace, ...marks };
  }
  if (
    task.kind === "cancel_task" ||
    task.kind === "get_task" ||
    task.kind === "reply_task"
  ) {
    const chain = ctx.tasks.findTaskChain.execute(
      new FindTaskChainQuery(task.taskId),
    );
    return { relation: taskRelation(chain, spec.id) ?? "other" };
  }
  return undefined;
}
