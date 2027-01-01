/** The agents of this server's own `agents/` folder. */
export interface CoreAgentReader {
  /** Their ids, sorted; for the overlap warning of `validate` (ADR 0165). */
  ids(): string[];
}
