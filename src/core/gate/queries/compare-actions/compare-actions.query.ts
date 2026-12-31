import type { MatrixRequest } from "../../domain/model/explanation.ts";

export class CompareActionsQuery {
  constructor(readonly request: MatrixRequest) {}
}
