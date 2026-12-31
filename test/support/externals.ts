import type { ExternalCallerRepository } from "../../src/core/external-caller/ports/out/external-caller.repository.ts";

/** Registers the outside caller `external:<name>`, as `pnpm cli external add` does. */
export function addExternal(
  externals: Pick<ExternalCallerRepository, "add">,
  name: string,
  opts: { canApprove?: boolean } = {},
): ReturnType<ExternalCallerRepository["add"]> {
  return externals.add(name, opts);
}
