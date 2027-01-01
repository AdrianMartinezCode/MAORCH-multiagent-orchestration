export class GrantApprovalsCommand {
  constructor(
    readonly name: string,
    /** False takes the grant back. */
    readonly on: boolean,
  ) {}
}
