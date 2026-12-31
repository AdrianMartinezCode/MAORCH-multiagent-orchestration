export class FindAffectedAgentsQuery {
  constructor(
    /** A rule by its name, or a predicate as `name/arity`. */
    readonly target: { rule?: string; pred?: string },
  ) {}
}
