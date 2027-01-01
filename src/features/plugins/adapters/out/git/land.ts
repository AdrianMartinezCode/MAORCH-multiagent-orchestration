// `land_plugin` (ADR 0160): the onboarder's commit on its task branch becomes
// the checkout's HEAD by fast-forward, after every check runs again at the
// moment of the merge. `prepare` names the checkout, the branch and the commit,
// so the approval covers that commit only; `execute` refuses, with its cause and
// without changing anything, unless the diff is only plain files below
// `.agentbus/` that the trust hash does not pin. The rules are
// `domain/model/landing.ts`, git is `git-plugin-landing.gateway.ts`.
import type { Exec } from "../../../../../adapters/out/system/self-update.ts";
import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import {
  LANDING_CHECKS,
  type LandArgs,
  type Landed,
  type LandingFact,
  landingRefusal,
  missingBranch,
  NO_WORKSPACE,
} from "../../../domain/model/landing.ts";
import { bad } from "../../in/mcp/args.ts";
import { GitPluginLandingGateway } from "./git-plugin-landing.gateway.ts";

export type { LandArgs };

/**
 * Resolves the checkout (the task's stored workspace), the caller's task branch
 * and its commit, or says why not. The result is the action's arguments.
 */
export function prepareLand(
  args: Record<string, unknown>,
  ctx: ChainContext,
  exec?: Exec,
): LandArgs | { error: string } {
  const checkout = ctx.task?.workspace;
  if (checkout === undefined) return { error: NO_WORKSPACE };
  const gateway = new GitPluginLandingGateway(exec);
  let source: string;
  try {
    source = gateway.taskBranch(ctx.agentId, ctx.thread.id);
  } catch (e) {
    return { error: `land_plugin: ${(e as Error).message}` };
  }
  const sha = gateway.branchHead(checkout, source);
  if (sha === undefined) return { error: missingBranch(source, checkout) };
  return { branch: String(args.branch), checkout, sha };
}

/**
 * Runs every check again against `args.sha`, then fast-forwards the checkout to
 * it. Throws a `RefusedError` naming the cause and changes nothing when a check fails.
 */
export function land(args: LandArgs, ctx: ChainContext, exec?: Exec): Landed {
  const { branch, checkout, sha } = args;
  const gateway = new GitPluginLandingGateway(exec);
  const source = gateway.taskBranch(ctx.agentId, ctx.thread.id);
  let from = "";
  let fact: LandingFact | undefined;
  for (const check of LANDING_CHECKS) {
    if (check === "fast_forward") from = gateway.head(checkout);
    fact = gateway.read(check, { checkout, source, sha });
    const refusal = landingRefusal({ branch, checkout, sha, source }, fact);
    if (refusal !== null) bad(refusal);
  }
  gateway.fastForward(checkout, sha);
  const files = fact?.check === "paths" ? fact.changes.map((c) => c.path) : [];
  return { landed: sha, branch, from, files };
}
