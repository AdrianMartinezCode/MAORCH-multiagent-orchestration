import type { UseCase } from "../../../shared/use-case.ts";
import type { RestoreSweptBranchCommand } from "../../commands/restore-swept-branch/restore-swept-branch.command.ts";
import type { RestoredBranch } from "../../domain/model/restored-branch.ts";

export interface RestoreSweptBranchPort
  extends UseCase<RestoreSweptBranchCommand, Promise<RestoredBranch>> {}
