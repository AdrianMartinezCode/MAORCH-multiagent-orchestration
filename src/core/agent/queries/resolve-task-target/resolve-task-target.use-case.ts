import { AgentNotFoundError } from "../../domain/errors/agent-not-found.error.ts";
import { UnknownTeamError } from "../../domain/errors/unknown-team.error.ts";
import type { Target } from "../../domain/model/team-address.ts";
import type { ResolveAddressPort } from "../../ports/in/resolve-address.port.ts";
import type { ResolveTaskTargetPort } from "../../ports/in/resolve-task-target.port.ts";
import type { AgentRepository } from "../../ports/out/agent.repository.ts";
import { ResolveAddressQuery } from "../resolve-address/resolve-address.query.ts";
import type { ResolveTaskTargetQuery } from "./resolve-task-target.query.ts";

export class ResolveTaskTargetUseCase implements ResolveTaskTargetPort {
  constructor(
    private readonly agents: Pick<AgentRepository, "has">,
    private readonly resolveAddress: ResolveAddressPort,
  ) {}

  execute({ agent: named }: ResolveTaskTargetQuery): Target {
    // `team:<id>` becomes the team's lead before anything looks at the target (ADR 0096).
    const target = this.addressed(named);
    if (!this.agents.has(target.agent)) {
      throw new AgentNotFoundError(`unknown agent '${target.agent}'`);
    }
    return target;
  }

  /** For a task, an unknown team is as much "not found" as an unknown agent. */
  private addressed(address: string): Target {
    try {
      return this.resolveAddress.execute(new ResolveAddressQuery(address));
    } catch (e) {
      if (e instanceof UnknownTeamError) {
        throw new AgentNotFoundError(e.message);
      }
      throw e;
    }
  }
}
