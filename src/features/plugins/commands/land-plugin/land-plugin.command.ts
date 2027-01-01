export class LandPluginCommand {
  constructor(
    readonly agentId: string,
    readonly threadId: string,
    /** The three the approval named: see `find-landing`. */
    readonly checkout: string,
    readonly branch: string,
    readonly sha: string,
    /** The task it runs for, when there is one: `plugin.landed` is recorded on it. */
    readonly taskId?: string,
  ) {}
}
