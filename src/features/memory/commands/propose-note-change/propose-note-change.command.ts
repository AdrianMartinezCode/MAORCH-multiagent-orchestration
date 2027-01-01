export class ProposeNoteChangeCommand {
  constructor(
    readonly memoryRoot: string,
    readonly proposedBy: string,
    readonly agent: string,
    readonly noteId: string,
    readonly change: { op: "delete" } | { op: "edit"; text: string },
  ) {}
}
