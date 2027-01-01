// What a landing would land: the checkout (the task's stored workspace), the
// caller's task branch and its commit, which the approval then names.
import { LandingGitError } from "../../domain/errors/landing-git.error.ts";
import { MissingLandingBranchError } from "../../domain/errors/missing-landing-branch.error.ts";
import { NoLandingWorkspaceError } from "../../domain/errors/no-landing-workspace.error.ts";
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
      throw new NoLandingWorkspaceError(NO_WORKSPACE);
    }
    const source = this.taskBranch(agentId, threadId);
    const sha = this.gateway.branchHead(checkout, source);
    if (sha === undefined) {
      throw new MissingLandingBranchError(missingBranch(source, checkout));
    }
    return { branch, checkout, sha };
  }

  private taskBranch(agentId: string, threadId: string): string {
    try {
      return this.gateway.taskBranch(agentId, threadId);
    } catch (e) {
      throw new LandingGitError(`land_plugin: ${(e as Error).message}`);
    }
  }
}
