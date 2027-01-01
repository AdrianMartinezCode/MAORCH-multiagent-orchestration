export class StartEvalRunCommand {
  constructor(
    /** An agent id or `team:<id>`. */
    readonly target: string,
    /** Who started it: `human`, an agent or `external:<name>`. */
    readonly createdBy: string,
    /** `regression` by default. Anything else than a suite is refused. */
    readonly suite?: string,
    /** Trials per case, instead of each case's own. */
    readonly trials?: number,
    /** The most the whole run may spend; 5 USD by default. */
    readonly budgetUsd?: number,
    /** A git ref of the server repository to read the target's cases from. */
    readonly ref?: string,
    /** The thread to tell when the run ends; nobody is told without one. */
    readonly replyThread?: string,
  ) {}
}
