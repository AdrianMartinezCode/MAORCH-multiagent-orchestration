// A runner's deps with the use case that runs one tool call, as main builds it.

import type { RunToolCallPort } from "../../src/core/engine/run-tool-call/run-tool-call.port.ts";
import {
  type RunToolCallDeps,
  RunToolCallUseCase,
} from "../../src/core/engine/run-tool-call/run-tool-call.use-case.ts";

export const withToolCalls = <D extends RunToolCallDeps>(
  deps: D,
): D & { runToolCall: RunToolCallPort } => ({
  ...deps,
  runToolCall: new RunToolCallUseCase(deps),
});
