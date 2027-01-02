import { isMemoryless, isToolless } from "../../../features/context.ts";
import { registry } from "../../../features/registry.ts";
import type { FeatureAction } from "../../../features/types.ts";
import type { AgentSpec } from "../../agent/domain/model/agent-spec.ts";
import type { Action } from "../../gate/domain/model/action.ts";
import type { ToolCall, ToolSpec } from "../../turn/domain/model/tool-call.ts";
import type { ToolOfferReader } from "../../turn/ports/out/tool-offer.reader.ts";

/**
 * The built-in tools every native agent has; Claude agents get them through
 * agentbus. Feature tools follow them (ADR 0128).
 */
export const TOOL_SPECS: ToolSpec[] = [
  {
    name: "send_message",
    description:
      "Send a message to another agent, or to a team as `team:<id>` (its lead receives it). Only agents listed as reachable will receive it.",
    parameters: {
      type: "object",
      properties: {
        to: {
          type: "string",
          description: "Id of the receiving agent, or team:<id>",
        },
        body: { type: "string", description: "Message text (markdown)" },
      },
      required: ["to", "body"],
    },
  },
];

/**
 * Every tool an agent is offered besides its capabilities: the built-in ones,
 * the feature tools offered to it (ADR 0128), and its code tools (ADR 0082).
 */
export function agentToolSpecs(spec: AgentSpec): ToolSpec[] {
  // A tool that a server option or the turn hands out is no agent's by itself:
  // only a turn that it is offered in lists it.
  return specsOf(spec).filter((t) => {
    const tool = registry.tools.get(t.name);
    return !tool?.optIn && !tool?.offeredIn;
  });
}

/** `agentToolSpecs` and the opt-in tools the agent could be given. */
export function possibleToolSpecs(spec: AgentSpec): ToolSpec[] {
  return specsOf(spec);
}

function specsOf(spec: AgentSpec): ToolSpec[] {
  // An agent that answers in text only: offered no tool, a model cannot turn
  // its answer into a call to a tool that does not exist.
  if (isToolless(spec)) return [];
  // The feature tools this agent is offered (ADR 0128).
  const memoryless = isMemoryless(spec);
  const offered = [...registry.tools.values()].filter(
    (t) =>
      !t.retired &&
      !(memoryless && t.memory) &&
      t.offered?.(spec) !== false,
  );
  const specOf = ({ name, description, inputSchema }: (typeof offered)[0]) => ({
    name,
    description,
    parameters: inputSchema,
  });
  return [...TOOL_SPECS, ...offered.map(specOf), ...modelTools(spec)];
}

/** The tools one turn lists: the agent's, less those this turn is not offered. */
export function turnToolSpecs(
  spec: AgentSpec,
  thread: string,
  offers: ToolOfferReader,
): ToolSpec[] {
  const turn = { agent: spec.id, thread };
  return possibleToolSpecs(spec).filter((t) => offers.isOffered(t.name, turn));
}

/** Why a call to a name that is no tool of this turn is refused. */
export const unknownTool = (name: string): string => `unknown tool '${name}'`;

/** An agent's code tools as the model sees them, without `risky` (ADR 0082). */
export function modelTools(spec: AgentSpec): ToolSpec[] {
  return (spec.tools ?? []).map(({ name, description, parameters }) => ({
    name,
    description,
    parameters,
  }));
}

const nonEmpty = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

/** Turns a model tool call into an `Action`, or explains why it cannot. */
export function toAction(
  call: ToolCall,
): { action: Action | FeatureAction } | { error: string } {
  const { to, body } = call.args;
  switch (call.name) {
    case "send_message":
      if (!nonEmpty(to) || !nonEmpty(body)) {
        return {
          error:
            "send_message needs non-empty string arguments 'to' and 'body'",
        };
      }
      return { action: { kind: "send_message", to: to.trim(), body } };
    default:
      // A feature's tool, by call name (ADR 0128).
      return (
        registry.tools.get(call.name)?.toAction(call) ?? {
          error: unknownTool(call.name),
        }
      );
  }
}
