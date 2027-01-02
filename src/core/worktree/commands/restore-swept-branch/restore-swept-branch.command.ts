/** Puts back a branch a sweep removed: its name, a folder's or a saved ref. */
export class RestoreSweptBranchCommand {
  constructor(readonly name: string) {}
}
