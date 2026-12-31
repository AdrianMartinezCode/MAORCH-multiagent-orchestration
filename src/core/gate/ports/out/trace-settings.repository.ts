import type { TraceSettings } from "../../domain/model/trace-settings.ts";

/** The setting that says which decisions keep a trace (ADR 0153). */
export interface TraceSettingsRepository {
  /** The stored setting, or the default when none (or an unreadable one) is stored. */
  get(): TraceSettings;
  /** Throws on an invalid setting and keeps the old one. */
  put(settings: TraceSettings): void;
}
