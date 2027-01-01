import type { HookContext, Interceptor } from "./interceptor.ts";
import { askGate } from "./steps/ask-gate.ts";
import { auditDecision } from "./steps/audit-decision.ts";
import { hookExecute } from "./steps/hook-execute.ts";
import { hookPassThrough } from "./steps/hook-pass-through.ts";
import { hookResolve } from "./steps/hook-resolve.ts";
import { settleApproval } from "./steps/settle-approval.ts";

/** The hook's steps; the pass-through comes after the gate in the same stage. */
export const HOOK_STEPS: Interceptor<HookContext>[] = [
  hookResolve,
  askGate,
  hookPassThrough,
  settleApproval,
  auditDecision,
  hookExecute,
];
