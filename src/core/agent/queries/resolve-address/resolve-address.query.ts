export class ResolveAddressQuery {
  constructor(
    /** An agent id, or `team:<id>`. */
    readonly address: string,
  ) {}
}
