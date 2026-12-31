import { TraceSettings } from "../../../src/core/gate/domain/model/trace-settings.ts";
import type { TraceSettingsRepository } from "../../../src/core/gate/ports/out/trace-settings.repository.ts";

export class FakeTraceSettingsRepository implements TraceSettingsRepository {
  constructor(private stored: TraceSettings = TraceSettings.default) {}

  get(): TraceSettings {
    return this.stored;
  }

  put(settings: TraceSettings): void {
    this.stored = TraceSettings.parse(settings);
  }
}
