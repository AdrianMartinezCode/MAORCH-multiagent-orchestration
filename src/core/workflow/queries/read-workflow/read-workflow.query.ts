export class ReadWorkflowQuery {
  constructor(
    /** The workflows attached to the agent that asks. */
    readonly attached:
      | readonly { name: string; dir?: string | undefined }[]
      | undefined,
    /** A workflow name, or a path of sub-workflow names. */
    readonly workflow: string,
    readonly file?: string,
  ) {}
}
