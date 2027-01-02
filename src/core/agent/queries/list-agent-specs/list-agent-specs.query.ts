export class ListAgentSpecsQuery {
  constructor(
    /** Leaves out plugin agents whose repo does not hold this folder (ADR 0164). */
    readonly workspace?: string,
  ) {}
}
