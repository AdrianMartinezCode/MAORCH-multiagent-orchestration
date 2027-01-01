import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { JudgeSampleCommand } from "../../commands/judge-sample/judge-sample.command.ts";
import type { SampleReport } from "../../domain/model/judge-sample.ts";

export interface JudgeSamplePort
  extends UseCase<JudgeSampleCommand, Promise<SampleReport>> {}
