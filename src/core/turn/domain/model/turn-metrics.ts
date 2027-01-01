// What a turn used (ADR 0053): context, tokens, cost, time, and for Claude
// turns the memory and CPU of the `claude` process.

export type TurnMetrics = {
  /** The model that answered the latest call, by its name in config/models.json (ADR 0062). */
  readonly model?: string;
  /** Tokens in the model's context after the latest reply (all input, cached or not). */
  readonly contextTokens?: number;
  /** The model's context window, when the source says. */
  readonly contextWindow?: number;
  /** Input tokens not read from or written to the cache, over the turn. */
  readonly inputTokens: number;
  /** Input tokens read from or written to the prompt cache, over the turn. */
  readonly cachedTokens: number;
  readonly outputTokens: number;
  /** US dollars, when the source reports it. */
  readonly costUsd?: number;
  /** From the turn's start to now, or to its end. */
  readonly durationMs: number;
  /** Highest resident memory of the `claude` process seen (Claude turns). */
  readonly peakRssBytes?: number;
  /** Latest resident memory of the `claude` process (Claude turns). */
  readonly rssBytes?: number;
  /** CPU time the `claude` process used (Claude turns). */
  readonly cpuSeconds?: number;
};
