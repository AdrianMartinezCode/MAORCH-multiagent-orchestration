// A plugin agent's code that does not run because it is not trusted (ADR 0154).
import { AgentConfigError } from "../../../shared/agent-config.error.ts";

export const untrustedCodeText = (plugin: string): string =>
  `its code is not trusted: run \`plugins trust ${plugin}\` after reading it`;

export const staleCodeText = (plugin: string): string =>
  `its code changed since it was trusted (stale hash): read it and run \`plugins trust ${plugin}\` again`;

/** The load error of such an agent; `code` tells it from the others. */
export class CodeOffError extends AgentConfigError {
  readonly code = "code_off";
}
