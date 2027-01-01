import type { AgentTool } from "../../agent/domain/model/agent-code.ts";
import type { AgentSpec } from "../../agent/domain/model/agent-spec.ts";
import type { AgentFolderReader } from "../../agent/ports/out/agent-folder.reader.ts";
import type { CapabilitySession } from "../../agent/ports/out/capability.gateway.ts";
import type { ThreadContext } from "../../gate/domain/model/gate-input.ts";
import type { Message } from "../../message/domain/model/message.ts";
import type { ToolCall } from "../../turn/domain/model/tool-call.ts";
import type { ToolPath } from "../tool-call/interceptor.ts";
import type { Effects } from "./turn-effects.ts";

/** What a turn's tool calls act for: the trigger, the agent, its code tools. */
export type ToolScope = {
  trigger: Message;
  spec: AgentSpec;
  agent: AgentFolderReader;
  tools: Map<string, AgentTool>;
  thread: ThreadContext;
  /** The turn's capability servers, for native turns (ADR 0100). */
  capabilities?: CapabilitySession;
};

/** Runs one tool call of a turn and holds what it produces in `effects`. */
export class RunToolCallCommand {
  constructor(
    readonly call: ToolCall,
    readonly effects: Effects,
    readonly scope: ToolScope,
    /** An `agentbus` call's audit row is written at once, not with the turn. */
    readonly path: ToolPath = "native",
  ) {}
}
