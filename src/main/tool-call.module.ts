// The use cases about one tool call, built by hand (ADR 0206): those a turn
// runs and those a CLI's hook asks about.

import type { SettleApprovalPort } from "../core/approval/ports/in/settle-approval.port.ts";
import type { DecideToolUsePort } from "../core/engine/decide-tool-use/decide-tool-use.port.ts";
import { DecideToolUseUseCase } from "../core/engine/decide-tool-use/decide-tool-use.use-case.ts";
import type { ListTurnToolsPort } from "../core/engine/list-turn-tools/list-turn-tools.port.ts";
import { ListTurnToolsUseCase } from "../core/engine/list-turn-tools/list-turn-tools.use-case.ts";
import type { RefuseToolUsePort } from "../core/engine/refuse-tool-use/refuse-tool-use.port.ts";
import { RefuseToolUseUseCase } from "../core/engine/refuse-tool-use/refuse-tool-use.use-case.ts";
import type { RunToolCallPort } from "../core/engine/run-tool-call/run-tool-call.port.ts";
import {
  type RunToolCallDeps,
  RunToolCallUseCase,
} from "../core/engine/run-tool-call/run-tool-call.use-case.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import type { AuditLog } from "../core/gate/ports/out/audit.log.ts";
import type { GetThreadContextPort } from "../core/message/ports/in/get-thread-context.port.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { ToolOfferReader } from "../core/turn/ports/out/tool-offer.reader.ts";

/**
 * What a runner asks of the engine while a turn runs: the call of a tool, and
 * the list of tools that must agree with it.
 */
export function toolCallModule(d: RunToolCallDeps): {
  runToolCall: RunToolCallPort;
  toolOffers: ToolOfferReader;
  listTurnTools: ListTurnToolsPort;
} {
  return {
    runToolCall: new RunToolCallUseCase(d),
    toolOffers: d.toolOffers,
    listTurnTools: new ListTurnToolsUseCase(d.toolOffers),
  };
}

export type DecideToolUseModuleDeps = {
  store: AuditLog;
  gate: ActionPolicy;
  approvals: { settle: SettleApprovalPort };
  tasks: { getThreadContext: GetThreadContextPort };
  events?: EventPublisher | undefined;
};

/** What the PreToolUse hooks ask: over HTTP and in the SDK runner. */
export function decideToolUseModule(d: DecideToolUseModuleDeps): {
  decideToolUse: DecideToolUsePort;
  refuseToolUse: RefuseToolUsePort;
} {
  return {
    decideToolUse: new DecideToolUseUseCase(
      d.store,
      d.gate,
      d.approvals.settle,
      d.tasks.getThreadContext,
      d.events,
    ),
    refuseToolUse: new RefuseToolUseUseCase(d.store),
  };
}
