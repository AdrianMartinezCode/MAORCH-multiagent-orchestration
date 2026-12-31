/** Whom each agent can reach, by message and by task. */
export class ListReachableAgentsQuery {
  constructor(
    /** Ask for this map alone; the other comes back empty and is not read. */
    readonly only?: "messages",
  ) {}
}
