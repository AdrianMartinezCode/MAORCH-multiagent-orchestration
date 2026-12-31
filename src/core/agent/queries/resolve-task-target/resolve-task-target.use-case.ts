import type { Definitions } from "../../../../ports/definitions.ts";
import { teamsFor } from "../../../shared/teams-for.ts";
import { AgentNotFoundError } from "../../domain/errors/agent-not-found.error.ts";
import type { AgentId, TeamId } from "../../domain/model/agent-id.ts";
import { resolveTarget } from "../../domain/model/team-address.ts";
import type { ResolveTaskTargetPort } from "../../ports/in/resolve-task-target.port.ts";
import type { ResolveTaskTargetQuery } from "./resolve-task-target.query.ts";

export class ResolveTaskTargetUseCase implements ResolveTaskTargetPort {
  constructor(
    private readonly definitions: Pick<
      Definitions,
      "teams" | "teamsDir" | "hasAgent"
    >,
  ) {}

  execute({ agent: named }: ResolveTaskTargetQuery): {
    agent: AgentId;
    team?: TeamId;
  } {
    // `team:<id>` becomes the team's lead before anything looks at the target (ADR 0096).
    const target = resolveTarget(teamsFor(this.definitions, named), named);
    if ("error" in target) throw new AgentNotFoundError(target.error);
    if (!this.definitions.hasAgent(target.agent)) {
      throw new AgentNotFoundError(`unknown agent '${target.agent}'`);
    }
    return target;
  }
}
