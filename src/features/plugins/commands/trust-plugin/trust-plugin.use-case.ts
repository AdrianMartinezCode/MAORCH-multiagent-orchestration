// Pins the hash of the plugin's code (ADR 0154, decision 9) and returns what it
// covers. Not reachable from any HTTP route or agentbus tool: only the CLI.
import {
  entryOf,
  requireRepoToTrust,
  withEntry,
} from "../../domain/model/plugin.ts";
import type { TrustPluginPort } from "../../ports/in/trust-plugin.port.ts";
import type { PluginEntryRepository } from "../../ports/out/plugin-entry.repository.ts";
import type { PluginSourceReader } from "../../ports/out/plugin-source.reader.ts";
import type { TrustPluginCommand } from "./trust-plugin.command.ts";

export class TrustPluginUseCase implements TrustPluginPort {
  constructor(
    private readonly registry: PluginEntryRepository,
    private readonly source: Pick<PluginSourceReader, "exists" | "pinned">,
  ) {}

  execute({ id }: TrustPluginCommand) {
    const entry = entryOf(this.registry.read(), id);
    requireRepoToTrust(entry, this.source.exists(entry.path));
    const { files, hash } = this.source.pinned(entry.path);
    this.registry.write(
      withEntry(this.registry.read(), { ...entry, trustedHash: hash }),
    );
    return { id, files, hash };
  }
}
