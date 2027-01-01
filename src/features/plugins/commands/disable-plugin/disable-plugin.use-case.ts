// Stops loading the plugin without forgetting it.
import {
  entryOf,
  type PluginEntry,
  withEntry,
} from "../../domain/model/plugin.ts";
import type { DisablePluginPort } from "../../ports/in/disable-plugin.port.ts";
import type { PluginEntryRepository } from "../../ports/out/plugin-entry.repository.ts";
import type { DisablePluginCommand } from "./disable-plugin.command.ts";

export class DisablePluginUseCase implements DisablePluginPort {
  constructor(private readonly registry: PluginEntryRepository) {}

  execute({ id }: DisablePluginCommand): PluginEntry {
    const entries = this.registry.read();
    const entry = { ...entryOf(entries, id), enabled: false };
    this.registry.write(withEntry(entries, entry));
    return entry;
  }
}
