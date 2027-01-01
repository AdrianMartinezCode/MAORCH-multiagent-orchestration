export class RegisterPluginCommand {
  constructor(
    readonly path: string,
    readonly workspaces?: string[],
    /** The task it runs for, when there is one: `plugin.registered` is recorded on it. */
    readonly taskId?: string,
  ) {}
}
