import type { UseCase } from "../../../shared/use-case.ts";
import type { UnsubscribeCommand } from "../../commands/unsubscribe/unsubscribe.command.ts";

/** Whether there was such a subscription; refuses a target the caller may not follow. */
export interface UnsubscribePort extends UseCase<UnsubscribeCommand, boolean> {}
