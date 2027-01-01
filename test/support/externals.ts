import { systemIds } from "../../src/adapters/out/system/ids.ts";
import { systemClock } from "../../src/adapters/out/system/system-clock.ts";
import { GrantApprovalsCommand } from "../../src/core/external-caller/commands/grant-approvals/grant-approvals.command.ts";
import { TrustAnswersCommand } from "../../src/core/external-caller/commands/trust-answers/trust-answers.command.ts";
import { ExternalCaller } from "../../src/core/external-caller/domain/model/external-caller.ts";
import type { ExternalCallerRepository } from "../../src/core/external-caller/ports/out/external-caller.repository.ts";
import { externalCallerApi } from "./tasks.ts";

/** As `pnpm cli external grant|revoke <name>` does. */
export function grantExternal(store: CallerStore, name: string, on: boolean) {
  externalCallerApi(store).grantApprovals.execute(
    new GrantApprovalsCommand(name, on),
  );
}

/** As `pnpm cli external trust-answers|untrust-answers <name>` does. */
export function trustExternal(store: CallerStore, name: string, on: boolean) {
  externalCallerApi(store).trustAnswers.execute(
    new TrustAnswersCommand(name, on),
  );
}

type CallerStore = Parameters<typeof externalCallerApi>[0];

/** Registers the outside caller `external:<name>`, as `pnpm cli external add` does. */
export function addExternal(
  externals: Pick<ExternalCallerRepository, "add">,
  name: string,
  opts: { canApprove?: boolean } = {},
): { external: ExternalCaller; token: string } {
  const external = ExternalCaller.create({
    ...opts,
    name,
    at: new Date(systemClock.now()).toISOString(),
  });
  const token = systemIds.token();
  externals.add(external, token);
  return { external, token };
}
