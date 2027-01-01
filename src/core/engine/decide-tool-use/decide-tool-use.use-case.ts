import { registry } from "../../../features/registry.ts";
import type { AgentId } from "../../agent/domain/model/agent-id.ts";
import type { AgentSpec } from "../../agent/domain/model/agent-spec.ts";
import type { SettleApprovalPort } from "../../approval/ports/in/settle-approval.port.ts";
import {
  describeDecision,
  stepDecision,
} from "../../gate/domain/model/gate-result.ts";
import type { ActionPolicy } from "../../gate/ports/out/action.policy.ts";
import type { AuditLog } from "../../gate/ports/out/audit.log.ts";
import type { GetThreadContextPort } from "../../message/ports/in/get-thread-context.port.ts";
import { GetThreadContextQuery } from "../../message/queries/get-thread-context/get-thread-context.query.ts";
import type { EventPublisher } from "../../shared/event.publisher.ts";
import { type OpenTurn, TASK_PREFIX } from "../open-turn.ts";
import { HOOK_STEPS } from "../tool-call/hook-steps.ts";
import type {
  ChainState,
  EffectSink,
  HookContext,
  ToolPath,
} from "../tool-call/interceptor.ts";
import { runChain } from "../tool-call/tool-call-chain.ts";
import type {
  DecideToolUseCommand,
  ToolUse,
} from "./decide-tool-use.command.ts";
import type {
  DecideToolUsePort,
  ToolUseDecision,
} from "./decide-tool-use.port.ts";

/**
 * Decides one Claude Code tool call for an open turn, on the tool-call chain
 * (ADR 0128). Shared by `POST /gate` and the SDK runner's in-process hook
 * (ADR 0068). Every decision is audited at once: it already happened, whether
 * or not the turn later commits.
 */
export class DecideToolUseUseCase implements DecideToolUsePort {
  constructor(
    private readonly auditLog: AuditLog,
    private readonly gate: ActionPolicy,
    private readonly settleApproval: SettleApprovalPort,
    private readonly getThreadContext: GetThreadContextPort,
    private readonly events?: EventPublisher,
  ) {}

  async execute({
    turn,
    use,
    path,
    effects,
  }: DecideToolUseCommand): Promise<ToolUseDecision> {
    const { tool, input, id, subagent } = use;
    // A subagent's call carries its task id (ADR 0048); it acts as this agent.
    const parent =
      subagent === undefined
        ? undefined
        : (turn.tasks.get(subagent) ?? `${TASK_PREFIX}${subagent}`);
    const spec = turn.agent.load();
    const state: ChainState<HookContext> = {
      call: { id, name: tool, args: input },
      ctx: this.context(turn, spec, path, effects),
    };
    await runChain<HookContext>(
      [...HOOK_STEPS, ...registry.interceptors],
      state,
    );
    const { result, text } = state;
    // The agentbus tool's pass-through stopped after the gate (hook-steps.ts).
    if (!result || text === undefined) {
      const passed = state.gateResult;
      if (!passed) throw new Error(`no decision for the tool call ${tool}`);
      return { result: passed, text: describeDecision(passed) };
    }
    this.record(turn, spec.id, use, parent, { result, text });
    return { result, text };
  }

  /** What the hook chain reads and writes for a call of this turn. */
  private context(
    turn: OpenTurn,
    spec: AgentSpec,
    path: ToolPath,
    effects: EffectSink,
  ): HookContext {
    return {
      path,
      effects,
      gate: this.gate,
      audit: (entry) => this.auditLog.audit(entry),
      agentId: spec.id,
      messageId: turn.message.id,
      approvals: { settle: this.settleApproval },
      trigger: turn.message,
      gateBase: {
        agent: spec.id,
        spec,
        workdir: turn.workdir,
        thread: this.getThreadContext.execute(
          new GetThreadContextQuery(turn.message),
        ),
      },
    };
  }

  /** Adds the call to the turn's steps and announces its result. */
  private record(
    turn: OpenTurn,
    agent: AgentId,
    { tool, input, id }: ToolUse,
    parent: string | undefined,
    { result, text }: ToolUseDecision,
  ): void {
    const tag = parent ? { parent } : {};
    turn.steps.push({
      kind: "tool_call",
      ...(id && { id }),
      ...tag,
      name: tool,
      args: input,
      result: text,
      decision: stepDecision(result),
    });
    this.events?.publish({
      type: "tool_result",
      agent,
      messageId: turn.message.id,
      call: { id, name: tool, args: input },
      result: text,
      decision: stepDecision(result),
      ...tag,
    });
  }
}
