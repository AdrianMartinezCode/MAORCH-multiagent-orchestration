// What a landing would land: the checkout (the task's stored workspace), the
// caller's task branch and its commit, which the approval then names.
import { RefusedError } from "../../../../core/shared/refused.error.ts";
import {
  type LandArgs,
  missingBranch,
  NO_WORKSPACE,
} from "../../domain/model/landing.ts";
import type { FindLandingPort } from "../../ports/in/find-landing.port.ts";
import type { PluginLandingGateway } from "../../ports/out/plugin-landing.gateway.ts";
import type { FindLandingQuery } from "./find-landing.query.ts";

export class FindLandingUseCase implements FindLandingPort {
  constructor(
    private readonly gateway: Pick<
      PluginLandingGateway,
      "taskBranch" | "branchHead"
    >,
  ) {}

  execute(query: FindLandingQuery): LandArgs {
    const { agentId, threadId, branch, checkout } = query;
    if (checkout === undefined) {
      throw new RefusedError(NO_WORKSPACE, "invalid");
    }
    const source = this.taskBranch(agentId, threadId);
    const sha = this.gateway.branchHead(checkout, source);
    if (sha === undefined) {
      throw new RefusedError(missingBranch(source, checkout), "invalid");
    }
    return { branch, checkout, sha };
  }

  private taskBranch(agentId: string, threadId: string): string {
    try {
      return this.gateway.taskBranch(agentId, threadId);
    } catch (e) {
      throw new RefusedError(`land_plugin: ${(e as Error).message}`, "invalid");
    }
  }
}
