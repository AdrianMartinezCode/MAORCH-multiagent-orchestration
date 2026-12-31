export class AddExternalCallerCommand {
  constructor(
    readonly name: string,
    readonly canApprove: boolean,
  ) {}
}
