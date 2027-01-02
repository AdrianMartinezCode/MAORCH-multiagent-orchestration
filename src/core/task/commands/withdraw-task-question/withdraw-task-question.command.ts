export class WithdrawTaskQuestionCommand {
  constructor(
    readonly taskId: string,
    /** Of the quiet question to take back. */
    readonly seq: number,
  ) {}
}
