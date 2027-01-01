// Loads the plugin again; its trust is untouched.
import {
  entryOf,
  type PluginEntry,
  withEntry,
} from "../../domain/model/plugin.ts";
import type { EnablePluginPort } from "../../ports/in/enable-plugin.port.ts";
import type { PluginEntryRepository } from "../../ports/out/plugin-entry.repository.ts";
import type { EnablePluginCommand } from "./enable-plugin.command.ts";

export class EnablePluginUseCase implements EnablePluginPort {
  constructor(private readonly registry: PluginEntryRepository) {}

  execute({ id }: EnablePluginCommand): PluginEntry {
    const entry = { ...entryOf(this.registry.read(), id), enabled: true };
    this.registry.write(withEntry(this.registry.read(), entry));
    return entry;
  }
}
