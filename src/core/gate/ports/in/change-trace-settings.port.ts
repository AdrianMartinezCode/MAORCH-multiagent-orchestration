import type { UseCase } from "../../../shared/use-case.ts";
import type { ChangeTraceSettingsCommand } from "../../commands/change-trace-settings/change-trace-settings.command.ts";
import type { TraceSettings } from "../../domain/model/trace-settings.ts";

/**
 * Stores the settings and returns what is stored. Throws
 * InvalidTraceSettingsError, also for an unknown agent, and keeps the old ones.
 */
export interface ChangeTraceSettingsPort
  extends UseCase<ChangeTraceSettingsCommand, TraceSettings> {}
