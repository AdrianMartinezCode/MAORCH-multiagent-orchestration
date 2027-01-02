// The run of an investigation, as the workflows of the server make it.

export type InvestigationRunAsk = {
  readonly agent: string;
  readonly task: string;
  readonly parameters: Readonly<Record<string, string>>;
};

/** The first step, for the task's opening message to hold. */
export type InvestigationOpening = {
  readonly body: string;
  /** Records the message that gave the step. */
  delivered(messageId: string): void;
};

export interface InvestigationRunGateway {
  /** Whether the server offers the `workflow` tool to the agent. */
  offered(agent: string): boolean;
  /** Starts the run in the task; a refusal or failure leaves nothing behind. */
  start(
    ask: InvestigationRunAsk,
  ): InvestigationOpening | { readonly problem: string };
}
