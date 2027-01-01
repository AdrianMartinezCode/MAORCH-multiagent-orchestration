import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ImportNotesCommand } from "../../commands/import-notes/import-notes.command.ts";
import type { ImportPlan } from "../../domain/model/memory-import.ts";

/** One entry per agent with an old MEMORY.md; none when no agent has one. */
export interface ImportNotesPort
  extends UseCase<ImportNotesCommand, { agent: string; plan: ImportPlan }[]> {}
