export class ListTurnStepsQuery {
  constructor(
    readonly agent: string,
    readonly messageId: string,
  ) {}
}
