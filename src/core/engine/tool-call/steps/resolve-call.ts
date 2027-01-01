import { isFeatureAction, registry } from "../../../../features/registry.ts";
import { UnknownTeamError } from "../../../agent/domain/errors/unknown-team.error.ts";
import {
  addressedTo,
  addressOf,
  type Target,
} from "../../../agent/domain/model/team-address.ts";
import { ResolveAddressQuery } from "../../../agent/queries/resolve-address/resolve-address.query.ts";
import { toAction } from "../bus-tools.ts";
import type { Interceptor } from "../interceptor.ts";
import { runCapabilityTool } from "../run-capability-tool.ts";
import { runCodeTool } from "../run-code-tool.ts";
import { refusalAsError, stop } from "./stop.ts";

/** Parse the call; `team:<id>` becomes the team's lead before any check looks at the target (ADR 0096). */
export const resolveCall: Interceptor = {
  stage: "resolve",
  id: "core:resolve",
  core: true,
  async run(state, next) {
    const { call, ctx } = state;
    state.gateBase = { agent: ctx.spec.id, spec: ctx.spec, thread: ctx.thread };
    // The agent's code tools come before the bus tools (ADR 0082).
    const tool = ctx.tools?.get(call.name);
    if (tool) {
      state.action = { kind: "custom_tool", tool: tool.name, input: call.args };
      state.label = { action: `tool:${tool.name}`, args: call.args };
      state.handler = () => runCodeTool(tool, call, ctx);
      return next();
    }
    // Then the turn's capability tools, gated as Claude tools (ADR 0100).
    const session = ctx.capabilities;
    if (session?.has(call.name)) {
      state.action = { kind: "tool", tool: call.name, input: call.args };
      state.label = { action: `tool:${call.name}`, args: call.args };
      state.handler = () => runCapabilityTool(session, call);
      return next();
    }
    // Then a feature's tool, found by call name (ADR 0128).
    const feature = registry.tools.get(call.name);
    if (feature && feature.offered?.(ctx.spec) !== false) {
      const made = refusalAsError(() => feature.toAction(call));
      if ("error" in made) return stop(state, made.error);
      state.action = made.action;
      return next();
    }
    const parsed = refusalAsError(() => toAction(state.call));
    if ("error" in parsed) return stop(state, parsed.error);
    // A feature tool not offered to this agent still reaches the gate.
    if (isFeatureAction(parsed.action)) {
      state.action = parsed.action;
      return next();
    }
    const address = addressOf(parsed.action);
    if (address === undefined) {
      state.action = parsed.action;
      return next();
    }
    let target: Target;
    try {
      const query = new ResolveAddressQuery(address);
      target = ctx.agents.resolveAddress.execute(query);
    } catch (e) {
      if (!(e instanceof UnknownTeamError)) throw e;
      return stop(state, e.message);
    }
    state.action = addressedTo(parsed.action, target);
    if (target.team) state.team = target.team;
    await next();
  },
};
