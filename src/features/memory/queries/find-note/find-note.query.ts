export class FindNoteQuery {
  constructor(
    readonly memoryRoot: string,
    readonly agent: string,
    readonly noteId: string,
  ) {}
}
