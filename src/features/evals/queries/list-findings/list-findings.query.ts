export class ListFindingsQuery {
  constructor(
    readonly filter: {
      target?: string;
      label?: string;
      /** An ISO time. */
      since?: string;
      limit?: number;
    },
  ) {}
}
