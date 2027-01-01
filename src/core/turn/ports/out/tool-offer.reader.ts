/** Which tools one running turn is offered, beyond what its agent is. */
export interface ToolOfferReader {
  /** False only when the tool's owner keeps it out of this turn. */
  isOffered(tool: string, turn: { agent: string; thread: string }): boolean;
}
