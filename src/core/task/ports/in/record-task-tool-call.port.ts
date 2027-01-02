import type { UseCase } from "../../../shared/use-case.ts";
import type { RecordTaskToolCallCommand } from "../../commands/record-task-tool-call/record-task-tool-call.command.ts";

/** Stores a tool call made in a task's thread as a `tool.called` event. */
export interface RecordTaskToolCallPort
  extends UseCase<RecordTaskToolCallCommand, void> {}
