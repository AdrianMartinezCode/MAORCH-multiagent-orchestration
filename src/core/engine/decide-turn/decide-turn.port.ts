import type { GateResult } from "../../gate/domain/model/gate-result.ts";
import type { UseCase } from "../../shared/use-case.ts";
import type { DecideTurnCommand } from "./decide-turn.command.ts";

/** Asks the gate whether a turn may run (`turn_limit/1`, ADR 0035). */
export interface DecideTurnPort
  extends UseCase<DecideTurnCommand, Promise<GateResult>> {}
