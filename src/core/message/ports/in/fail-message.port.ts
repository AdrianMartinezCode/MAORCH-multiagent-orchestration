import type { UseCase } from "../../../shared/use-case.ts";
import type { FailMessageCommand } from "../../commands/fail-message/fail-message.command.ts";

/** Fails one message, never claimed again. */
export interface FailMessagePort extends UseCase<FailMessageCommand, void> {}
