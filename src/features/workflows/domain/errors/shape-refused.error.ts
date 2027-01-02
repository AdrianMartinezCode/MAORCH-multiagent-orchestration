import { DomainError } from "../../../../core/shared/domain.error.ts";
import type { GraphProblem } from "../model/graph-check-problem.ts";

/** A write of a shape was refused: every problem at once. */
export class ShapeRefusedError extends DomainError {
  readonly kind = "invalid";

  constructor(readonly problems: readonly GraphProblem[]) {
    super(problems.map((p) => `${p.at}: ${p.problem}`).join("\n"));
    this.name = "ShapeRefusedError";
  }
}
