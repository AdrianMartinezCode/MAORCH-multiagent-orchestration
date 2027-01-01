export class GetSelfMeasuresQuery {
  constructor(
    /** An ISO time; without it, everything recorded. */
    readonly since?: string,
  ) {}
}
