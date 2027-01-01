import type { EventPublisher } from "../../../../../core/shared/event.publisher.ts";
import type { PluginEntry } from "../../../domain/model/plugin.ts";
import type { PluginEntryRepository } from "../../../ports/out/plugin-entry.repository.ts";

/** A registry that says `plugins_changed` on the live events after each write (ADR 0154). */
export class PublishingPluginEntryRepository implements PluginEntryRepository {
  constructor(
    private readonly inner: PluginEntryRepository,
    private readonly events: EventPublisher,
  ) {}

  read(): PluginEntry[] {
    return this.inner.read();
  }

  write(entries: PluginEntry[]): void {
    this.inner.write(entries);
    this.events.publish({ type: "plugins_changed" });
  }
}
