import type { OpenTurn } from "../open-turn.ts";
import type { EffectSink, ToolPath } from "../tool-call/interceptor.ts";
import { newEffectSink } from "../tool-call/tool-call-chain.ts";

/** A PreToolUse call, from the HTTP hook's body or the SDK's hook input. */
export type ToolUse = {
  tool: string;
  input: Record<string, unknown>;
  /** The tool call's id; empty when unknown. */
  id: string;
  /** Set when a subagent made the call: its task id (ADR 0048). */
  subagent?: string;
};

/** Decides one Claude Code tool call of an open turn. */
export class DecideToolUseCommand {
  constructor(
    readonly turn: OpenTurn,
    readonly use: ToolUse,
    readonly path: ToolPath = "hook",
    /** Records the permissions granted; tests pass one (ADR 0128). */
    readonly effects: EffectSink = newEffectSink(),
  ) {}
}
