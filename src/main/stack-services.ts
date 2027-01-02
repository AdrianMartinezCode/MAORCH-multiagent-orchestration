// What the stack builds next: the models, the Prolog engine, and the use cases
// that the HTTP server, the dispatcher and the background work share.

import { join } from "node:path";
import { GitWorkspaceGateway } from "../adapters/out/git/git-workspace.gateway.ts";
import { defaultWorktreesDir } from "../adapters/out/git/worktrees-dir.ts";
import { RegistryToolOfferReader } from "../adapters/out/registry/registry-tool-offer.reader.ts";
import { PrologEngine } from "../adapters/out/swipl/engine.ts";
import { FindAgentQuery } from "../core/agent/queries/find-agent/find-agent.query.ts";
import { ListAgentsQuery } from "../core/agent/queries/list-agents/list-agents.query.ts";
import type { EntityDeps } from "../core/engine/entity-use-cases.ts";
import type { GateInput } from "../core/gate/domain/model/gate-input.ts";
import { TraceSettings } from "../core/gate/domain/model/trace-settings.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import { workflowBlocks } from "../features/workflows/adapters/in/turn/prompt-block.ts";
import { WORKFLOW_TOOL } from "../features/workflows/adapters/in/turn/workflow.tool.ts";
import { offersWorkflowTool } from "../features/workflows/domain/model/tool-audience.ts";
import { approvalModule } from "./approval.module.ts";
import { prologDeps } from "./deps.ts";
import { cancellingModule } from "./engine.module.ts";
import { featureUseCases } from "./features.ts";
import { gateModule } from "./gate.module.ts";
import { threadReadsModule } from "./message.module.ts";
import { modelCatalogOf } from "./model.module.ts";
import { questionModule } from "./question.module.ts";
import { runEngineModule } from "./run-engine.module.ts";
import type { StackOptions } from "./stack.ts";
import type { StackCore } from "./stack-core.ts";
import { subscriptionModule } from "./subscription.module.ts";
import { taskModule } from "./task.module.ts";
import { decideToolUseModule, toolCallModule } from "./tool-call.module.ts";
import { workflowModule } from "./workflow.module.ts";
import { keptAfterTimeoutModule } from "./worktree.module.ts";

export type StackServices = Awaited<ReturnType<typeof stackServices>>;

/**
 * Who is offered the `workflow` tool: those it is for, of those the option
 * names (everybody without it). `barred` are those whose rules refuse it.
 */
export function workflowAudience(
  named: readonly string[] = ["*"],
  agents: EntityDeps["agents"],
  barred: ReadonlySet<string> = new Set(),
): (tool: string, agent: string) => boolean {
  return (tool, agent) => {
    if (tool !== "workflow" || barred.has(agent)) return false;
    if (!named.includes("*") && !named.includes(agent)) return false;
    const spec = agents.find.execute(new FindAgentQuery(agent));
    const others = agents.list.execute(new ListAgentsQuery(agent));
    return spec !== null && offersWorkflowTool(spec, others);
  };
}

/**
 * The agents whose rules leave them no use for the tool: the gate refuses even
 * a `list` (`uses(no_workflows)`), or no shape is recommended to them and they
 * may hand a task to nobody (`uses(no_delegation)`). Asked once at start, since
 * the offer is answered in place: an agent added or changed later is offered as
 * before until the next start, and the gate still decides each call.
 */
export async function barredFromWorkflows(
  gate: Pick<ActionPolicy, "decide">,
  agents: EntityDeps["agents"],
): Promise<ReadonlySet<string>> {
  const probe = WORKFLOW_TOOL.toAction({
    id: "probe",
    name: "workflow",
    args: { action: "list" },
  });
  if ("error" in probe) throw new Error(probe.error);
  const barred = new Set<string>();
  for (const { id } of agents.list.execute(new ListAgentsQuery("human"))) {
    const spec = agents.find.execute(new FindAgentQuery(id));
    if (!spec) continue;
    const allows = async (action: GateInput["action"]) =>
      (await gate.decide({ agent: id, spec, action })).decision !== "deny";
    const handsOn = async () => {
      for (const to of agents.list.execute(new ListAgentsQuery(id))) {
        if (to.id === id || !to.acceptsTasks) continue;
        const task = { kind: "create_task", agent: to.id, input: "x" } as const;
        if (await allows(task)) return true;
      }
      return false;
    };
    const useful = spec.workflows?.length ? true : await handsOn();
    if (!useful || !(await allows(probe.action))) barred.add(id);
  }
  return barred;
}

export async function stackServices(core: StackCore, opts: StackOptions) {
  const { store, agentsDir } = opts;
  const {
    clock,
    ids,
    events,
    reads,
    message,
    externalCallers,
    lifecycle,
    listLoadableRoots,
    pluginRoots,
    entities,
    cancels,
  } = core;
  const workspace = new GitWorkspaceGateway();
  let { catalog, models } = opts;
  if (!models) {
    catalog ??= modelCatalogOf(opts.modelsConfig, clock, opts.env);
    models = catalog;
  }
  const rulesDir =
    opts.rulesDir ?? join(entities.projectRoot.serverRoot, "rules");
  const { gate, reachReader, explainedPolicy, ruleReader } = prologDeps({
    engine: await PrologEngine.start(),
    rulesDir,
    agentsDir,
    plugins: pluginRoots,
    granted: (agent, key) => store.approvals.grantFor(agent, key) !== null,
    // Read on each decision, so a changed setting applies to the next one (ADR 0153).
    traceMode: (agent) =>
      TraceSettings.modeFor(store.traceSettings.get(), agent),
  });
  const tasks = {
    ...taskModule({
      lifecycle,
      store,
      ...gateModule({ gate, store }),
      listAgents: entities.agents.list,
      resolveTaskTarget: entities.agents.resolveTaskTarget,
      findAgent: entities.agents.find,
      projectRoot: entities.projectRoot,
      workspace,
      clock,
      ids,
      events,
    }),
    ...questionModule({
      store,
      reads,
      events,
      clock,
      message,
      externalCallers,
    }),
    ...cancellingModule({ ...lifecycle, store, cancels, events }),
  };
  const approvals = approvalModule({
    store,
    reads,
    events,
    clock,
    ids,
    message,
    externalCallers,
  });
  const toolUse = decideToolUseModule({
    store,
    gate,
    approvals,
    tasks,
    events,
  });
  const subscriptions = subscriptionModule({
    findTaskChain: tasks.findTaskChain,
    store,
    clock,
    checkAgentExists: entities.agents.exists,
    createTask: tasks.createTask,
    getLatestCursor: tasks.getLatestCursor,
    listTasks: tasks.listTasks,
    listPendingApprovals: approvals.listPending,
    listPendingQuestions: tasks.listPendingQuestions,
  });
  const worktreesDir =
    opts.claude?.worktreesDir ?? defaultWorktreesDir(agentsDir);
  const audience = workflowAudience(
    opts.workflowTool,
    entities.agents,
    await barredFromWorkflows(gate, entities.agents),
  );
  const features = featureUseCases({
    offersWorkflowTool: (agent) => audience("workflow", agent),
    store,
    ...entities,
    pluginRoots,
    clock,
    ids,
    events,
    findTaskChain: tasks.findTaskChain,
    findThreadTask: tasks.findThreadTask,
    listRecentTasks: tasks.listRecentTasks,
    listSubtasks: tasks.listSubtasks,
    listTaskEventsOfType: tasks.listTaskEventsOfType,
    recordTaskEvent: tasks.recordTaskEvent,
    listTasks: tasks.listTasks,
    applyTaskChanges: lifecycle.applyTaskChanges,
    announceEndedThreads: lifecycle.announceEndedThreads,
    getTask: tasks.getTask,
    createTask: tasks.createTask,
    chargeTask: tasks.chargeTask,
    listLatestTaskEvents: tasks.listLatestTaskEvents,
    listPendingApprovals: approvals.listPending,
    grantApproval: approvals.grant,
    listRejectedApprovals: approvals.listRejected,
    reactionReader: opts.reactionReader,
    noteReviewer: opts.noteReviewer,
    ...(opts.memoryDir !== undefined && { memoryRoot: opts.memoryDir }),
    ...(opts.pluginsFile !== undefined && { pluginsFile: opts.pluginsFile }),
    ...(listLoadableRoots && { listLoadableRoots }),
    cancelTask: tasks.cancelTask,
    waitForTask: tasks.waitForTask,
    sendMessage: lifecycle.sendMessage,
    findMessage: message.findMessage,
    gate,
    worktreesDir,
    parallel: opts.parallel,
    runEngine: runEngineModule({
      tasks,
      agents: entities.agents,
      checkApprovalGrant: approvals.checkGrant,
      store,
      gate,
    }),
    runApprovalLimitUsd: opts.runApprovalLimitUsd,
  });
  const toolOffers = new RegistryToolOfferReader(store, audience);
  const turnBlocks = workflowBlocks({
    features,
    tasks,
    repositories: store,
    offers: toolOffers,
  });
  // One for the runners' turns and the server's `/mcp`.
  const toolCalls = toolCallModule({
    features,
    tasks,
    gate,
    auditLog: store,
    approvals,
    ...entities,
    ids,
    clock,
    events,
    toolOffers,
  });
  const workflowViews = workflowModule({
    listSubtasks: tasks.listSubtasks,
    store,
    workflows: entities.workflows,
    agentsDir,
  });
  const threadReads = threadReadsModule(store);
  const kept = keptAfterTimeoutModule(tasks);
  return {
    catalog,
    models,
    rulesDir,
    gate,
    reachReader,
    explainedPolicy,
    ruleReader,
    tasks,
    approvals,
    toolUse,
    toolCalls,
    subscriptions,
    worktreesDir,
    features,
    workflowViews,
    threadReads,
    kept,
    turnBlocks,
  };
}
