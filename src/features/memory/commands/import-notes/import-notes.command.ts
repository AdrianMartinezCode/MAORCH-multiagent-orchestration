export class ImportNotesCommand {
  constructor(
    readonly memoryRoot: string,
    readonly options: {
      /** Only this agent's notes. */
      agent?: string;
      /** Plans and writes nothing. */
      dryRun: boolean;
    },
  ) {}
}
