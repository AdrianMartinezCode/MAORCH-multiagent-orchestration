export class FindModelKindQuery {
  constructor(
    /** A model, chain, router or inline chain (`a > b`). */
    readonly name: string,
  ) {}
}
