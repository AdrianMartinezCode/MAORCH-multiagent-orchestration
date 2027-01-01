import { resolve } from "node:path";
import {
  requireTarget,
  type Validation,
  validationOf,
} from "../domain/model/validation.ts";
import type { PluginsDeps } from "./deps.ts";

export type { Validation };

/**
 * What loading the plugin of a registered id or a repo path would say, without
 * registering anything. Code the human has not trusted shows as an error, as it
 * does once registered.
 */
export function validate(deps: PluginsDeps, target: string): Validation {
  const entry = deps.registry.read().find((e) => e.id === target);
  const path = entry?.path ?? resolve(target);
  requireTarget(target, entry !== undefined || deps.source.exists(path));
  const trustedHash = entry?.trustedHash ?? "";
  const found = deps.source.inspect(path, deps.serverRoot, trustedHash);
  return validationOf(
    path,
    found,
    deps.coreAgents(),
    deps.source.exists(path) ? deps.source.trustOf(path, trustedHash) : null,
  );
}
