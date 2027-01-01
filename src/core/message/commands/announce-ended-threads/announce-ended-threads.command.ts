import type { EndedThread } from "../../domain/model/ended-thread.ts";

export class AnnounceEndedThreadsCommand {
  constructor(readonly ended: readonly EndedThread[]) {}
}
