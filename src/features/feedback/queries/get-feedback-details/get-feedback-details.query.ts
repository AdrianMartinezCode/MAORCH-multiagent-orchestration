export class GetFeedbackDetailsQuery {
  constructor(
    readonly feedbackId: string,
    readonly memoryRoot: string,
  ) {}
}
