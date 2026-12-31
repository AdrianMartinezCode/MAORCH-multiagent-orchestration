import { systemClock } from "../../src/adapters/out/system/clock.ts";
import { systemIds } from "../../src/adapters/out/system/ids.ts";
import { ExternalCaller } from "../../src/core/external-caller/domain/model/external-caller.ts";
import type { ExternalCallerRepository } from "../../src/core/external-caller/ports/out/external-caller.repository.ts";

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
