export class ListLogQuery {
  constructor(readonly filter: { thread?: string; limit?: number }) {}
}
