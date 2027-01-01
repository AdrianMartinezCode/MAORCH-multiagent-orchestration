export class FindTriagedFeedbackQuery {
  constructor(
    readonly id: string,
    /** The curator's thread: its task is the triage task. */
    readonly thread: string,
  ) {}
}
