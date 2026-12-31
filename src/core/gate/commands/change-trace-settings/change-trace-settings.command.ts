export class ChangeTraceSettingsCommand {
  constructor(
    /** As the caller gave it; `TraceSettings.parse` says whether it makes sense. */
    readonly settings: unknown,
  ) {}
}
