export class UnregisterPluginCommand {
  constructor(
    readonly id: string,
    /** Cancel the plugin's open tasks instead of refusing. */
    readonly force?: boolean,
  ) {}
}
