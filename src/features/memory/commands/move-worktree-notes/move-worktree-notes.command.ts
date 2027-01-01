export class MoveWorktreeNotesCommand {
  constructor(
    readonly memoryRoot: string,
    readonly options: {
      /** Plans and writes nothing. */
      dryRun: boolean;
      /** Where the affected folders are copied before the first write. */
      backupDir: string;
      /** Only this agent's folders. */
      agent?: string;
      /** Only these: an agent id, a folder key, `agent/key` or a worktree path. */
      only: string[];
      /** Not these, named the same way. */
      skip: string[];
    },
  ) {}
}
