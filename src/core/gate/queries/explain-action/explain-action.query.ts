import type { ExplainRequest } from "../../domain/model/explanation.ts";

export class ExplainActionQuery {
  constructor(readonly request: ExplainRequest) {}
}
