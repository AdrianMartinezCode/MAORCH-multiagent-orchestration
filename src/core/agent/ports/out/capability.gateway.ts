import type { ToolSpec } from "../../../turn/domain/model/tool-call.ts";
import type { AgentSpec } from "../../domain/model/agent-spec.ts";

/** The capability tools open for one native turn (ADR 0100). */
export type CapabilitySession = {
  /** The tools offered to the model, named `mcp__<capability>__<tool>`. */
  readonly specs: ToolSpec[];
  has(name: string): boolean;
  /** Calls a tool the gate already allowed; a failure becomes `error: …`. */
  call(name: string, args: Record<string, unknown>): Promise<string>;
  close(): Promise<void>;
};

/** What core asks of the capabilities an agent names in `agent.md`. */
export interface CapabilityGateway {
  /**
   * Starts every capability server of `spec` for one native turn. Fails the
   * turn when one does not start.
   */
  open(
    spec: Pick<AgentSpec, "id" | "dir" | "capabilities">,
  ): Promise<CapabilitySession>;
  /** The system prompt section for the agent's capabilities; "" for none. */
  prompt(spec: Pick<AgentSpec, "capabilities">): string;
}
