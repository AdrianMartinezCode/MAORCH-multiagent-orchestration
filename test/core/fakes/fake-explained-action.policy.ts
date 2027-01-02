import type {
  ExplainRequest,
  Explanation,
  Matrix,
  MatrixRequest,
} from "../../../src/core/gate/domain/model/explanation.ts";
import type { ExplainedActionPolicy } from "../../../src/core/gate/ports/out/explained-action.policy.ts";
import { aTrace } from "./a-decision.ts";

export class FakeExplainedActionPolicy implements ExplainedActionPolicy {
  explanation: Explanation = {
    decision: "allow",
    rule: "can_message/2",
    trace: aTrace(),
  };
  matrix: Matrix = { rulesVersion: "v1", columns: [], rows: [] };
  /** Thrown by both methods when set. */
  failure: Error | null = null;
  readonly requests: ExplainRequest[] = [];
  readonly matrixRequests: Required<MatrixRequest>[] = [];

  explain(request: ExplainRequest): Explanation {
    this.requests.push(request);
    if (this.failure) throw this.failure;
    return this.explanation;
  }

  compare(request: Required<MatrixRequest>): Matrix {
    this.matrixRequests.push(request);
    if (this.failure) throw this.failure;
    return this.matrix;
  }
}
