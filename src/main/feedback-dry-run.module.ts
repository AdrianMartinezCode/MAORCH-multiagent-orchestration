import Database from "better-sqlite3";
import { SqliteTaskRepository } from "../adapters/out/sqlite/sqlite-task.repository.ts";
import type { TryReactionReaderPort } from "../features/feedback/ports/in/try-reaction-reader.port.ts";
import type { ReactionReaderGateway } from "../features/feedback/ports/out/reaction-reader.gateway.ts";
import { TryReactionReaderUseCase } from "../features/feedback/queries/try-reaction-reader/try-reaction-reader.use-case.ts";
import { taskReadsModule } from "./task-lifecycle.module.ts";

/** What `feedback reactions dry-run` reads with: the database read only, with no migration. */
export function feedbackDryRunModule(
  file: string,
  reader: ReactionReaderGateway,
): { tryReader: TryReactionReaderPort; close: () => void } {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  return {
    tryReader: new TryReactionReaderUseCase(
      taskReadsModule(new SqliteTaskRepository(db)).findTaskChain,
      reader,
    ),
    close: () => db.close(),
  };
}
