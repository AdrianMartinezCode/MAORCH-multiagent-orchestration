import type { DecisionPage } from "../../domain/model/decision-record.ts";
import type { ListDecisionsPort } from "../../ports/in/list-decisions.port.ts";
import type { DecisionReader } from "../../ports/out/decision.reader.ts";
import type { ListDecisionsQuery } from "./list-decisions.query.ts";

export class ListDecisionsUseCase implements ListDecisionsPort {
  constructor(private readonly decisions: Pick<DecisionReader, "list">) {}

  execute({ filter }: ListDecisionsQuery): DecisionPage {
    return this.decisions.list(filter);
  }
}
