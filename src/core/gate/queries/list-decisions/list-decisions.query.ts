import type { DecisionFilter } from "../../domain/model/decision-record.ts";

export class ListDecisionsQuery {
  constructor(readonly filter: DecisionFilter) {}
}
