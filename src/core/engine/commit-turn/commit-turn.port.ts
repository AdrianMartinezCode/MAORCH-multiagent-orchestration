import type { Message } from "../../message/domain/model/message.ts";
import type { UseCase } from "../../shared/use-case.ts";
import type { CommitTurnCommand } from "./commit-turn.command.ts";

/** Ends a turn in one transaction. Returns the messages it queued. */
export interface CommitTurnPort extends UseCase<CommitTurnCommand, Message[]> {}
