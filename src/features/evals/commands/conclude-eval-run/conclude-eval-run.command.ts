export class ConcludeEvalRunCommand {
  constructor(
    readonly runId: string,
    readonly conclusions: string,
    /** The proposal this run re-checked, and what it decided. */
    readonly proposal?: { id: string; outcome: "confirmed" | "refuted" },
  ) {}
}
