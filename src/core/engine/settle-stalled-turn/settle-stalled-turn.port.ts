import type { EndedThread } from "../../message/domain/model/ended-thread.ts";
import type { Message } from "../../message/domain/model/message.ts";
import type { UseCase } from "../../shared/use-case.ts";
import type { SettleStalledTurnCommand } from "./settle-stalled-turn.command.ts";

/** What is left to announce once the stall is written. */
export type SettledStall = { notice: Message | null; ended: EndedThread[] };

/** Resumes or fails one stalled message; null when it ended meanwhile. */
export interface SettleStalledTurnPort
  extends UseCase<SettleStalledTurnCommand, SettledStall | null> {}
