// Forgets the pinned hash: the plugin's code stays off until trusted again.
import { entryOf, withEntry } from "../../domain/model/plugin.ts";
import type { UntrustPluginPort } from "../../ports/in/untrust-plugin.port.ts";
import type { PluginEntryRepository } from "../../ports/out/plugin-entry.repository.ts";
import type { UntrustPluginCommand } from "./untrust-plugin.command.ts";

export class UntrustPluginUseCase implements UntrustPluginPort {
  constructor(private readonly registry: PluginEntryRepository) {}

  execute({ id }: UntrustPluginCommand): void {
    const entries = this.registry.read();
    const entry = { ...entryOf(entries, id), trustedHash: "" };
    this.registry.write(withEntry(entries, entry));
  }
}
