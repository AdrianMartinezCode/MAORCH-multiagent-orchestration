import { DomainError } from "../../../../core/shared/domain.error.ts";
import type { GraphProblem } from "../model/graph-check-problem.ts";

/** A write of a shape was refused: every problem at once. */
export class ShapeRefusedError extends DomainError {
  constructor(
    readonly problems: readonly GraphProblem[],
    /** `conflict`: the shape changed since the caller read it. */
    readonly kind: "invalid" | "conflict" = "invalid",
  ) {
    super(problems.map((p) => `${p.at}: ${p.problem}`).join("\n"));
    this.name = "ShapeRefusedError";
  }
}
