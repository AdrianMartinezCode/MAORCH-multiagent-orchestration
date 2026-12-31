import type { UseCase } from "../../../shared/use-case.ts";
import type { ChargeTaskCommand } from "../../commands/charge-task/charge-task.command.ts";

/** Adds what a run cost to the thread's task and every task above it (ADR 0067). */
export interface ChargeTaskPort extends UseCase<ChargeTaskCommand, void> {}
