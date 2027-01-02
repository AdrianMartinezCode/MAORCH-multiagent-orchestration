// What a landing asks of git and of a task's checkout.
import type { LandingCheck, LandingFact } from "../../domain/model/landing.ts";

export interface PluginLandingGateway {
  /** The task branch of an agent's thread; throws when there is none to name. */
  taskBranch(agentId: string, threadId: string): string;
  /** The commit `branch` points at in `checkout`, or undefined when there is no such branch. */
  branchHead(checkout: string, branch: string): string | undefined;
  /** The checkout's HEAD commit. */
  head(checkout: string): string;
  /** Reads what one check looks at; a git failure is a `LandingGitError` that names it. */
  read(
    check: LandingCheck,
    at: { checkout: string; source: string; sha: string },
  ): LandingFact;
  fastForward(checkout: string, sha: string): void;
}
