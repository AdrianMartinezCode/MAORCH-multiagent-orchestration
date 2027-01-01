// The messages read, to read each once, cap the calls a day and measure the
// cost (ADR 0172).

import type { ReadResult } from "../../domain/model/feedback.ts";

export interface ReactionReadRepository {
  /**
   * Notes that the message `key` is being read; false when it already was, so
   * the caller skips it. `at` is the time, ISO, for tests and a pinned clock.
   */
  claim(
    key: string,
    session: string,
    taskId: string | null,
    at?: string,
  ): boolean;
  finish(key: string, result: ReadResult): void;
  /** Reads that called the reader on this UTC day (`YYYY-MM-DD`): every one but those with no candidate task. */
  callsToday(dayUtc: string): number;
}

declare module "../../../../ports/store/store.ts" {
  interface FeatureRepositories {
    readonly reactionReads: ReactionReadRepository;
  }
}
