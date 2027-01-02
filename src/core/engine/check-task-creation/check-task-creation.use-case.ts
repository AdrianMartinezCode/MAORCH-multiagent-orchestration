import type { FeatureAction } from "../../../features/types.ts";
import { FindAgentQuery } from "../../agent/queries/find-agent/find-agent.query.ts";
import { ResolveAddressQuery } from "../../agent/queries/resolve-address/resolve-address.query.ts";
import {
  actionLabel,
  auditEntry,
} from "../../gate/domain/model/audit-entry.ts";
import { describeDecision } from "../../gate/domain/model/gate-result.ts";
import type { ActionPolicy } from "../../gate/ports/out/action.policy.ts";
import type { AuditLog } from "../../gate/ports/out/audit.log.ts";
import type { GetThreadContextPort } from "../../message/ports/in/get-thread-context.port.ts";
import type { ThreadReader } from "../../message/ports/out/thread.reader.ts";
import { GetThreadContextQuery } from "../../message/queries/get-thread-context/get-thread-context.query.ts";
import { DomainError } from "../../shared/domain.error.ts";
import { Task } from "../../task/domain/model/task.ts";
import { FindTaskChainQuery } from "../../task/queries/find-task-chain/find-task-chain.query.ts";
import type { TurnAgentQueries } from "../entity-use-cases.ts";
import { createFields } from "../task-tools/create-fields.ts";
import {
  prepareTask,
  type TaskCheckContext,
  taskGateFacts,
} from "../task-tools/prepare-task.ts";
import type {
  CheckTaskCreationPort,
  TaskCreationCheck,
} from "./check-task-creation.port.ts";
import type { CheckTaskCreationQuery } from "./check-task-creation.query.ts";

/** The rules whose refusal passes by itself, as the caller's open tasks end. */
const PASSING_RULES: readonly string[] = ["open_tasks/1"];

/** What is refused before the gate is asked: it stays refused. */
const refused = (reason: string): TaskCreationCheck => ({
  decision: "deny",
  rule: "refused",
  reason,
  passes: false,
});

/**
 * The task reads as they will be once `opens` is stored: a top task that the
 * human asked for, with nothing under it yet.
 */
function withOpened(
  tasks: TaskCheckContext["tasks"],
  opens: Task,
): TaskCheckContext["tasks"] {
  return {
    ...tasks,
    findTaskChain: {
      execute: (q) =>
        q.id === opens.id ? [opens] : tasks.findTaskChain.execute(q),
    },
    findThreadTask: {
      execute: (q) =>
        q.thread === opens.thread ? opens : tasks.findThreadTask.execute(q),
    },
    findDelegationFacts: {
      execute: (q) => {
        const facts = tasks.findDelegationFacts.execute(q);
        if (q.thread !== opens.thread) return facts;
        const left = opens.budgetUsd;
        return {
          ...facts,
          depth: 1,
          chainAgents: [opens.agent, opens.requestedBy],
          ...(left !== undefined && { budgetLeft: left }),
        };
      },
    },
  };
}

/**
 * The answer an in-turn `create_task` of the agent would get, for server code:
 * the same checks and gate facts, its thread's included, and it is audited.
 * Nothing is created; what was created before is counted from the store.
 */
export class CheckTaskCreationUseCase implements CheckTaskCreationPort {
  constructor(
    private readonly agents: Pick<TurnAgentQueries, "find" | "resolveAddress">,
    private readonly tasks: TaskCheckContext["tasks"],
    private readonly threads: Pick<ThreadReader, "threadMessages">,
    private readonly getThreadContext: GetThreadContextPort,
    private readonly policy: ActionPolicy,
    private readonly auditLog: Pick<AuditLog, "audit">,
  ) {}

  async execute(query: CheckTaskCreationQuery): Promise<TaskCreationCheck> {
    const { agent, to, input } = query;
    const spec = this.agents.find.execute(new FindAgentQuery(agent));
    if (!spec) return refused(`unknown agent '${agent}'`);
    const tasks = query.opens
      ? withOpened(this.tasks, query.opens)
      : this.tasks;
    const [parent] = tasks.findTaskChain.execute(
      new FindTaskChainQuery(query.taskId),
    );
    if (!parent) return refused(`no task ${query.taskId}`);
    const thread = Task.threadOf(query.taskId);
    // The message the agent's turns in this thread answer.
    const latest = this.threads
      .threadMessages(thread)
      .findLast((m) => m.to === agent);
    const ctx: TaskCheckContext = {
      spec,
      trigger: { thread },
      agents: this.agents,
      tasks,
      taskOps: [],
    };
    let prepared: ReturnType<typeof prepareTask>;
    try {
      const workspace = query.workspace ?? this.inherited(parent, to);
      const asked = { kind: "create_task", agent: to, input };
      prepared = prepareTask(
        {
          ...asked,
          ...(workspace && { workspace }),
        } as unknown as FeatureAction,
        ctx,
      );
    } catch (e) {
      if (e instanceof DomainError) return refused(e.message);
      throw e;
    }
    if ("error" in prepared) return refused(prepared.error);
    const { action, team } = prepared;
    const facts = taskGateFacts(action, ctx);
    const context = this.getThreadContext.execute(
      new GetThreadContextQuery({ thread, hops: latest?.hops ?? 0 }),
    );
    const result = await this.policy.decide({
      agent,
      action,
      spec,
      thread: query.opens?.tainted ? { ...context, tainted: true } : context,
      ...(facts && { task: facts }),
      ...(team && { team }),
    });
    this.auditLog.audit(auditEntry(agent, actionLabel(action), result));
    const answer = { rule: result.rule, reason: describeDecision(result) };
    const passes = PASSING_RULES.includes(result.rule);
    if (result.decision === "deny") {
      return { decision: "deny", ...answer, passes };
    }
    const task = createFields(
      action as unknown as { agent: string; input: string; workspace?: string },
      { agent, thread, cause: latest?.id, team, facts: facts ?? {} },
      this.agents.find,
    );
    if (result.decision === "ask") {
      return { decision: "ask", ...answer, passes, task };
    }
    return { decision: "allow", ...answer, task };
  }

  /**
   * The repo that the parent task names, for an agent that works in repos other
   * than its own; any other agent stays in its own.
   */
  private inherited(parent: Task, to: string): string | undefined {
    if (!parent.workspace) return undefined;
    const address = this.agents.resolveAddress.execute(
      new ResolveAddressQuery(to),
    );
    const spec = this.agents.find.execute(new FindAgentQuery(address.agent));
    return spec?.workspaces?.length ? parent.workspace : undefined;
  }
}
