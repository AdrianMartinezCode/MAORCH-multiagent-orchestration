export class RejectNoteChangeCommand {
  constructor(
    readonly id: string,
    readonly reason?: string,
  ) {}
}
