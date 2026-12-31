export class PostHumanMessageCommand {
  constructor(
    /** An agent id, or `team:<id>` for the team's lead (ADR 0096). */
    readonly to: string,
    readonly body: string,
    /** A new thread when absent or empty. */
    readonly thread?: string | undefined,
  ) {}
}
