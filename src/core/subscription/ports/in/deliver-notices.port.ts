import type { UseCase } from "../../../shared/use-case.ts";
import type { DeliverNoticesCommand } from "../../commands/deliver-notices/deliver-notices.command.ts";

/** Marks everything pending as told and returns its lines. */
export interface DeliverNoticesPort
  extends UseCase<DeliverNoticesCommand, string[]> {}
