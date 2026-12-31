// What a turn used (ADR 0053): context, tokens, cost, time, and for Claude
// turns the memory and CPU of the `claude` process.

export type TurnMetrics = {
  /** The model that answered the latest call, by its name in config/models.json (ADR 0062). */
  model?: string;
  /** Tokens in the model's context after the latest reply (all input, cached or not). */
  contextTokens?: number;
  /** The model's context window, when the source says. */
  contextWindow?: number;
  /** Input tokens not read from or written to the cache, over the turn. */
  inputTokens: number;
  /** Input tokens read from or written to the prompt cache, over the turn. */
  cachedTokens: number;
  outputTokens: number;
  /** US dollars, when the source reports it. */
  costUsd?: number;
  /** From the turn's start to now, or to its end. */
  durationMs: number;
  /** Highest resident memory of the `claude` process seen (Claude turns). */
  peakRssBytes?: number;
  /** Latest resident memory of the `claude` process (Claude turns). */
  rssBytes?: number;
  /** CPU time the `claude` process used (Claude turns). */
  cpuSeconds?: number;
};
