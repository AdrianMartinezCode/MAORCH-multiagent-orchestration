import type { DecisionRecord } from "../../domain/model/decision-record.ts";
import type { FindDecisionPort } from "../../ports/in/find-decision.port.ts";
import type { DecisionReader } from "../../ports/out/decision.reader.ts";
import type { FindDecisionQuery } from "./find-decision.query.ts";

export class FindDecisionUseCase implements FindDecisionPort {
  constructor(private readonly decisions: Pick<DecisionReader, "find">) {}

  execute({ id }: FindDecisionQuery): DecisionRecord | null {
    return this.decisions.find(id);
  }
}
