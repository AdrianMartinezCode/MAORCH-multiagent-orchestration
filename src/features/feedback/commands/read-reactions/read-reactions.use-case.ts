// Reading the human's messages for a rating (ADR 0172): the setting, the daily
// cap and the dedupe, then one call to the reader and, when it finds a rating,
// a stored reaction. It never rejects, as its caller runs it in the background:
// a failure is one line in the log.

import type { Caller } from "../../../../core/shared/caller.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import { DomainError } from "../../../../core/shared/domain.error.ts";
import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { GetTaskPort } from "../../../../core/task/ports/in/get-task.port.ts";
import { GetTaskQuery } from "../../../../core/task/queries/get-task/get-task.query.ts";
import type { ReadOutcome } from "../../domain/model/feedback-values.ts";
import {
  candidatesAmong,
  capReached,
  type ReactionMessage,
  reactionIn,
  readKey,
  utcDay,
} from "../../domain/model/reaction-candidates.ts";
import type { Reading } from "../../domain/model/reaction-reading.ts";
import type { ReadReactionsPort } from "../../ports/in/read-reactions.port.ts";
import type { RecordReactionPort } from "../../ports/in/record-reaction.port.ts";
import type { ReactionReadRepository } from "../../ports/out/reaction-read.repository.ts";
import type { ReactionReaderGateway } from "../../ports/out/reaction-reader.gateway.ts";
import type { ReactionSettingsRepository } from "../../ports/out/reaction-settings.repository.ts";
import { RecordReactionCommand } from "../record-reaction/record-reaction.command.ts";
import type { ReadReactionsCommand } from "./read-reactions.command.ts";

export class ReadReactionsUseCase implements ReadReactionsPort {
  /** The day the cap was already reported for, so it is said once a day. */
  private capReportedOn: string | undefined;

  constructor(
    private readonly settings: Pick<ReactionSettingsRepository, "get">,
    private readonly reads: ReactionReadRepository,
    private readonly getTask: GetTaskPort,
    private readonly reader: ReactionReaderGateway,
    private readonly recordReaction: RecordReactionPort,
    private readonly clock: Pick<Clock, "now">,
    private readonly log: (line: string) => void,
  ) {}

  async execute(command: ReadReactionsCommand): Promise<void> {
    for (const m of command.messages) {
      try {
        await this.readOne(command, m);
      } catch (e) {
        this.log(`feedback: reaction_error: ${String(e)}`);
      }
    }
  }

  private async readOne(
    { caller, session, tasks }: ReadReactionsCommand,
    m: ReactionMessage,
  ): Promise<void> {
    const settings = this.settings.get();
    if (!settings.enabled) return;
    const now = this.clock.now();
    const at = new Date(now).toISOString();
    const day = utcDay(now);
    if (this.reads.callsToday(day) >= settings.dailyCap) {
      if (this.capReportedOn !== day) {
        this.capReportedOn = day;
        this.log(capReached(settings.dailyCap));
      }
      return;
    }
    const key = readKey(session, m.uuid);
    // Claimed before the call: a message is never read twice, even after a crash.
    if (!this.reads.claim(key, session, null, at)) return;
    try {
      const candidates = candidatesAmong(this.readable(caller, tasks), m);
      if (candidates.length === 0) {
        this.reads.finish(key, {
          rating: null,
          costUsd: null,
          outcome: "no_candidate",
        });
        return;
      }
      const { reading, costUsd } = await this.reader.read({
        text: m.text,
        candidates,
        model: settings.model,
      });
      const outcome = this.record(caller, reading);
      this.reads.finish(key, {
        taskId: reading?.task ?? null,
        rating: reading?.rating ?? null,
        costUsd,
        outcome,
      });
    } catch (e) {
      this.log(`feedback: reaction_error: ${key}: ${String(e)}`);
      try {
        this.reads.finish(key, {
          rating: null,
          costUsd: null,
          outcome: "error",
        });
      } catch {
        // The row stays as claimed, and counts as a call.
      }
    }
  }

  /** The tasks of the list that `caller` may read. */
  private readable(caller: Caller, ids: string[]): Task[] {
    const tasks: Task[] = [];
    for (const id of new Set(ids)) {
      try {
        tasks.push(this.getTask.execute(new GetTaskQuery(caller, id, 0)).task);
      } catch (e) {
        // Not readable by the caller, or gone.
        if (!(e instanceof DomainError)) throw e;
      }
    }
    return tasks;
  }

  private record(caller: Caller, reading: Reading | null): ReadOutcome {
    const reaction = reactionIn(reading);
    if (typeof reaction === "string") return reaction;
    const kept = this.recordReaction.execute(
      new RecordReactionCommand(caller, reaction),
    );
    return kept ? "rated" : "kept";
  }
}
