import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ReadReactionsCommand } from "../../commands/read-reactions/read-reactions.command.ts";

/** Never rejects: a failure is a line in the log. */
export interface ReadReactionsPort
  extends UseCase<ReadReactionsCommand, Promise<void>> {}
