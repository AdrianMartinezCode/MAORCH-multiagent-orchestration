import type { Definitions } from "../../ports/definitions.ts";
import type { Ids } from "../../ports/ids.ts";
import type { MessageQueue } from "../../ports/store/queue.ts";
import { resolveTarget } from "../agent/domain/model/team-address.ts";
import type { Envelope } from "../domain/message.ts";
import { teamsFor } from "../shared/teams-for.ts";
import type { EntityDeps } from "./act.ts";

export class UnknownAgentError extends Error {}

/** A short id for a new thread. */
export const newThread = (ids: Ids) => `t-${ids.shortId()}`;

/**
 * Enqueues a message from the human, used by the CLI `send` and `POST /api/messages`.
 * `to` is an agent id or `team:<id>`, which goes to the team's lead (ADR 0096).
 * Throws `UnknownAgentError` when there is no such agent (`<to>/agent.md` in
 * `definitions.agentsDir`) or team.
 */
export function postFromHuman(
  store: Pick<MessageQueue, "enqueue">,
  deps: { definitions: Definitions } & EntityDeps,
  msg: { to: string; body: string; thread?: string | undefined },
  ids: Ids,
): Envelope {
  const defs = deps.definitions;
  const target = resolveTarget(teamsFor(defs, msg.to), msg.to);
  if ("error" in target) throw new UnknownAgentError(target.error);
  const { agent, team } = target;
  if (!defs.hasAgent(agent)) {
    throw new UnknownAgentError(
      `unknown agent '${agent}' (no ${agent}/agent.md in ${defs.agentsDir})`,
    );
  }
  if (!msg.body.trim()) throw new Error("message body is empty");
  return store.enqueue({
    thread: msg.thread || newThread(ids),
    from: "human",
    to: agent,
    kind: "tell",
    body: msg.body,
    hops: 0,
    ...(team && { team }),
  });
}
