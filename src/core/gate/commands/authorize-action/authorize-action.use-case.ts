import { registry } from "../../../../features/registry.ts";
import { newEffectSink, runChain } from "../../../app/chain/run.ts";
import { type TaskContext, taskSteps } from "../../../app/chain/task-steps.ts";
import type { ChainState, EffectSink } from "../../../app/chain/types.ts";
import { ActionDeniedError } from "../../domain/errors/action-denied.error.ts";
import { describeDecision } from "../../domain/model/gate-result.ts";
import type { AuthorizeActionPort } from "../../ports/in/authorize-action.port.ts";
import type { ActionPolicy } from "../../ports/out/action.policy.ts";
import type { AuditLog } from "../../ports/out/audit.log.ts";
import type { AuthorizeActionCommand } from "./authorize-action.command.ts";

/**
 * Checks the action with the gate as `caller` and audits it on the tool-call
 * chain (ADR 0128). Until E6 it runs today's chain, with an `effect` that does
 * nothing: the caller applies the action once this resolves.
 */
export class AuthorizeActionUseCase implements AuthorizeActionPort {
  constructor(
    private readonly gate: ActionPolicy,
    private readonly auditLog: Pick<AuditLog, "audit">,
    /** Records the effects the chain applied; tests pass one. */
    private readonly effects?: EffectSink,
  ) {}

  async execute({
    caller,
    action,
    origin,
    facts,
    team,
  }: AuthorizeActionCommand): Promise<void> {
    const { kind, ...args } = action;
    const state: ChainState<TaskContext> = {
      call: { id: "", name: kind, args },
      ctx: {
        path: origin,
        effects: this.effects ?? newEffectSink(),
        gate: this.gate,
        audit: (entry) => this.auditLog.audit(entry),
        agentId: caller,
        action,
        ...(facts && { facts }),
        ...(team && { team }),
        effect: () => {},
      },
    };
    await runChain<TaskContext>(
      [...taskSteps(), ...registry.interceptors],
      state,
    );
    const result = state.result as NonNullable<ChainState["result"]>;
    if (result.decision !== "allow") {
      throw new ActionDeniedError(describeDecision(result));
    }
  }
}
