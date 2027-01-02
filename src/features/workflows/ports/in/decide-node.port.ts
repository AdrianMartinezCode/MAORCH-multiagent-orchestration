import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { DecideNodeCommand } from "../../commands/decide-node/decide-node.command.ts";
import type { Decided } from "../../domain/model/engine-decide.ts";

export interface DecideNodePort extends UseCase<DecideNodeCommand, Decided> {}
