import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { JudgeItemCommand } from "../../commands/judge-item/judge-item.command.ts";
import type { JudgeGrade } from "../../domain/model/judge.ts";

export interface JudgeItemPort
  extends UseCase<JudgeItemCommand, Promise<JudgeGrade>> {}
