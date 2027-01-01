export class ChangeReactionSettingsCommand {
  constructor(
    /** The keys to change, unchecked. */
    readonly change: {
      enabled?: unknown;
      dailyCap?: unknown;
      model?: unknown;
    },
  ) {}
}
