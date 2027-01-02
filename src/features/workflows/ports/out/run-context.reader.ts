// What a look at a run reads beside its own tables.

import type { StepWorld } from "../../domain/model/run-record.ts";
import type { ShapeVersionRef } from "../../domain/model/shape.ts";

export interface RunContextReader extends StepWorld {
  /** The name of the shape, or its id when it does not read. */
  workflow(shape: ShapeVersionRef): string;
  /** What the task cost by now. */
  costUsd(taskId: string): number | undefined;
}
