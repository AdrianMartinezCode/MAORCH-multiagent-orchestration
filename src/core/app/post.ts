import type { Definitions } from "../../ports/definitions.ts";
import type { Ids } from "../../ports/ids.ts";
import type { MessageQueue } from "../../ports/store/queue.ts";
import { UnknownTeamError } from "../agent/domain/errors/unknown-team.error.ts";
import type { Target } from "../agent/domain/model/team-address.ts";
import { CheckAgentExistsQuery } from "../agent/queries/check-agent-exists/check-agent-exists.query.ts";
import { ResolveAddressQuery } from "../agent/queries/resolve-address/resolve-address.query.ts";
import type { Envelope } from "../domain/message.ts";
import type { AgentUseCases } from "./act.ts";

export class UnknownAgentError extends Error {}

/** A short id for a new thread. */
export const newThread = (ids: Ids) => `t-${ids.shortId()}`;

/** What posting a message asks of the agents. */
export type PostDeps = {
  definitions: Definitions;
  agents: Pick<AgentUseCases, "resolveAddress" | "exists">;
  /** The `agents/` folder, named in the error. */
  agentsDir: string;
};

/** The agent `to` names, with its team; an unknown team is an unknown agent. */
function addressee({ agents }: PostDeps, to: string): Target {
  try {
    return agents.resolveAddress.execute(new ResolveAddressQuery(to));
  } catch (e) {
    if (!(e instanceof UnknownTeamError)) throw e;
    throw new UnknownAgentError(e.message);
  }
}

/**
 * Enqueues a message from the human, used by the CLI `send` and `POST /api/messages`.
 * `to` is an agent id or `team:<id>`, which goes to the team's lead (ADR 0096).
 * Throws `UnknownAgentError` when there is no such agent (`<to>/agent.md` in
 * `agentsDir`) or team.
 */
export function postFromHuman(
  store: Pick<MessageQueue, "enqueue">,
  deps: PostDeps,
  msg: { to: string; body: string; thread?: string | undefined },
  ids: Ids,
): Envelope {
  const { agent, team } = addressee(deps, msg.to);
  if (!deps.agents.exists.execute(new CheckAgentExistsQuery(agent))) {
    throw new UnknownAgentError(
      `unknown agent '${agent}' (no ${agent}/agent.md in ${deps.agentsDir})`,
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
