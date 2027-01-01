// `pnpm cli external remove <name>` (ADR 0066).
import { rmSync } from "node:fs";
import { RemoveExternalCallerCommand } from "../../../../core/external-caller/commands/remove-external-caller/remove-external-caller.command.ts";
import type { RemoveExternalCallerPort } from "../../../../core/external-caller/ports/in/remove-external-caller.port.ts";
import { tokenFile } from "../bridge-command.ts";

export function removeExternalCallerCli(
  removeCaller: RemoveExternalCallerPort,
  name: string,
  out: (line: string) => void,
): void {
  rmSync(tokenFile(name), { force: true });
  out(
    removeCaller.execute(new RemoveExternalCallerCommand(name))
      ? `removed external:${name}; its token no longer works`
      : `no external:${name}`,
  );
}
