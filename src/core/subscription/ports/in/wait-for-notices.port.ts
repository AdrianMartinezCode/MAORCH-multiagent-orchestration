import type { UseCase } from "../../../shared/use-case.ts";
import type { WaitForNoticesCommand } from "../../commands/wait-for-notices/wait-for-notices.command.ts";
import type { WaitResult } from "../../domain/model/notice.ts";

/** Waits for a notice that wakes, then delivers every pending one. */
export interface WaitForNoticesPort
  extends UseCase<WaitForNoticesCommand, Promise<WaitResult>> {}
