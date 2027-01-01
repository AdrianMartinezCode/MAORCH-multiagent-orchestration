import type { AuditEntry } from "../../gate/domain/model/audit-entry.ts";
import { stepDecision } from "../../gate/domain/model/gate-result.ts";
import { FindThreadTaskQuery } from "../../task/queries/find-thread-task/find-thread-task.query.ts";
import type { EntityDeps, TaskReads } from "../entity-use-cases.ts";
import {
  type PluginsEnvSource,
  pluginsEnv,
  taskContextOf,
} from "../tool-call/plugins-env.ts";
import { runTool } from "../tool-call/run-tool.ts";
import type { ToolCallContext } from "../tool-call/tool-call-context.ts";
import type { RunToolCallCommand } from "./run-tool-call.command.ts";
import type { RunToolCallPort } from "./run-tool-call.port.ts";

export type RunToolCallDeps = Pick<
  ToolCallContext,
  "store" | "gate" | "approvals" | "events" | "ids" | "clock"
> &
  EntityDeps & {
    tasks: PluginsEnvSource["tasks"] & TaskReads;
    /** The plugin registry file, for the plugin tools (ADR 0160). */
    pluginsFile?: string;
  };

/**
 * Runs one tool call through the gate (`runTool`), holds its effects for the
 * commit, records it as a step and announces it. Shared by native turns and
 * `runner: code` turns (ADR 0084). Returns the text for the caller.
 */
export class RunToolCallUseCase implements RunToolCallPort {
  constructor(private readonly deps: RunToolCallDeps) {}

  async execute({ call, effects, scope }: RunToolCallCommand): Promise<string> {
    const deps = this.deps;
    const { trigger, spec, agent, tools, thread, capabilities } = scope;
    const plugins = pluginsEnv(deps);
    const task = taskContextOf(
      deps.tasks.findThreadTask.execute(
        new FindThreadTaskQuery(trigger.thread),
      ),
    );
    let audited: AuditEntry | undefined;
    const run = () =>
      runTool(call, {
        trigger,
        spec,
        agent,
        gate: deps.gate,
        agents: deps.agents,
        listPlugins: deps.listPlugins,
        workflows: deps.workflows,
        projectRoot: deps.projectRoot,
        agentsDir: deps.agentsDir,
        ids: deps.ids,
        clock: deps.clock,
        thread,
        tasks: deps.tasks,
        approvals: deps.approvals,
        store: deps.store,
        ...(deps.events && { events: deps.events }),
        audit: (entry) => {
          audited = entry;
          effects.audit.push(entry);
        },
        outgoing: effects.outgoing,
        questions: effects.questions,
        taskOps: effects.taskOps,
        tools,
        ...(capabilities && { capabilities }),
        ...(plugins && { plugins }),
        ...(task && { task }),
      });
    // A call whose arguments could not be read never reaches the gate.
    const { content, decision } =
      call.invalid === undefined
        ? await run()
        : { content: `error: ${call.invalid}`, decision: undefined };
    effects.toolCalls.push(call);
    effects.steps.push({
      kind: "tool_call",
      name: call.name,
      args: call.args,
      result: content,
      ...(decision && { decision: stepDecision(decision) }),
    });
    deps.events?.publish({
      type: "tool_result",
      agent: spec.id,
      messageId: trigger.id,
      call,
      result: content,
      ...(decision && { decision: stepDecision(decision) }),
      ...(audited && {
        audit: { action: audited.action, args: audited.args },
      }),
    });
    return content;
  }
}
