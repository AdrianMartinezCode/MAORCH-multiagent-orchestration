import type { FeatureAction } from "../../../features/types.ts";
import type { SettleApprovalPort } from "../../approval/ports/in/settle-approval.port.ts";
import type { Action } from "../../gate/domain/model/action.ts";
import type { AuditEntry } from "../../gate/domain/model/audit-entry.ts";
import type { GateInput } from "../../gate/domain/model/gate-input.ts";
import type { GateResult } from "../../gate/domain/model/gate-result.ts";
import type { ActionPolicy } from "../../gate/ports/out/action.policy.ts";
import type { Message } from "../../message/domain/model/message.ts";
import type { ToolCall } from "../../turn/domain/model/tool-call.ts";
import type { ToolCallContext } from "./tool-call-context.ts";

/** The fixed stage order of the tool-call chain (ADR 0128, 0129). */
export const STAGES = [
  "resolve",
  "guards",
  "gate",
  "approvals",
  "limits",
  "budget",
  "audit",
  "execute",
  "metrics",
] as const;
export type Stage = (typeof STAGES)[number];

/**
 * Where a tool call came in: the native runner, agentbus internal, the
 * external MCP task API, the HTTP task API, the Claude Code HTTP hook, or the
 * SDK runner's in-process hook. Code and capability tools are tool kinds on
 * the native path, not paths.
 */
export type ToolPath =
  | "native"
  | "agentbus"
  | "external"
  | "http"
  | "hook"
  | "sdk";

/** One side effect the execute stage performed; a denied call leaves none. */
export type Effect = { kind: string };
export type EffectSink = { effects: Effect[]; push(e: Effect): void };

/** What every path gives the chain; feature steps see only this. */
export type BaseContext = {
  path: ToolPath;
  effects: EffectSink;
  gate: ActionPolicy;
  audit: (entry: AuditEntry) => void;
  /** Who is acting: an agent id, or an outside caller (`external:<name>`). */
  agentId: string;
  /** The message that triggered the call; outside callers have none. */
  messageId?: string;
};

/** The context of a bus tool call (native and agentbus paths). */
export type ChainContext = ToolCallContext & BaseContext;

/** A path whose calls an approval can settle: it has the `SettleApprovalPort` and a trigger. */
export type ApprovalContext = BaseContext & {
  approvals: { settle: SettleApprovalPort };
  trigger: Message;
};

/** A Claude Code tool call from the HTTP hook or the SDK runner (ADR 0021, 0068). */
export type HookContext = ApprovalContext & {
  /** The gate input without the action: spec, workdir and thread. */
  gateBase: Omit<GateInput, "action" | "task" | "team">;
};

/** What the steps know about one call so far; a step fills in its part. */
export type ChainState<C extends BaseContext = ChainContext> = {
  call: ToolCall;
  ctx: C;
  action?: Action | FeatureAction;
  /** The team a `team:<id>` address named (ADR 0096). */
  team?: string;
  /** Task facts for the gate (ADR 0067, 0090). */
  facts?: NonNullable<GateInput["task"]>;
  /** What the gate sees besides the action, facts and team; the resolve step sets it. */
  gateBase?: Omit<GateInput, "action" | "task" | "team">;
  /** Built by the gate step from `gateBase`, the action, facts and team. */
  input?: GateInput;
  /** The gate's answer, before approvals settle it. */
  gateResult?: GateResult;
  /** The settled decision and its text (ADR 0037). */
  result?: GateResult;
  text?: string;
  outcome?: ToolOutcome;
  /** How approvals and audit name the call; `{ action: kind, args }` when unset. */
  label?: { action: string; args: Record<string, unknown> };
  /** What an approval holds beside the label's args, and the audit does not. */
  whole?: Record<string, unknown>;
  /** Runs a code or capability tool once allowed; returns the result text. */
  handler?: () => Promise<string>;
};

/** One chain step; it continues with `await next()`, or stops by not calling it. */
export type Interceptor<C extends BaseContext = ChainContext> = {
  stage: Stage;
  id: string;
  /** Core steps run before feature steps in the same stage. */
  core?: boolean;
  run(state: ChainState<C>, next: () => Promise<void>): Promise<void>;
};

export type ToolOutcome = { content: string; decision?: GateResult };
