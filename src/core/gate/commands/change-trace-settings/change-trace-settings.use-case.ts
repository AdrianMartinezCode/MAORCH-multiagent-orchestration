import { InvalidTraceSettingsError } from "../../domain/errors/invalid-trace-settings.error.ts";
import { TraceSettings } from "../../domain/model/trace-settings.ts";
import type { ChangeTraceSettingsPort } from "../../ports/in/change-trace-settings.port.ts";
import type { RuleReader } from "../../ports/out/rule.reader.ts";
import type { TraceSettingsRepository } from "../../ports/out/trace-settings.repository.ts";
import type { ChangeTraceSettingsCommand } from "./change-trace-settings.command.ts";

export class ChangeTraceSettingsUseCase implements ChangeTraceSettingsPort {
  constructor(
    private readonly traceSettings: Pick<
      TraceSettingsRepository,
      "get" | "put"
    >,
    /** Null without the engine: then no agent id is checked. */
    private readonly rules: Pick<RuleReader, "agentIds"> | null,
  ) {}

  execute({ settings }: ChangeTraceSettingsCommand): TraceSettings {
    const parsed = TraceSettings.parse(settings);
    const known: readonly string[] | undefined = this.rules?.agentIds();
    for (const id of Object.keys(parsed.agents)) {
      if (known && !known.includes(id)) {
        throw new InvalidTraceSettingsError(`unknown agent '${id}'`);
      }
    }
    this.traceSettings.put(parsed);
    return this.traceSettings.get();
  }
}
