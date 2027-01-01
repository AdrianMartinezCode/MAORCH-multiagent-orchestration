// A runner's deps with the use cases about tool calls, as main builds them.

import type { DecideToolUsePort } from "../../src/core/engine/decide-tool-use/decide-tool-use.port.ts";
import type { RunToolCallPort } from "../../src/core/engine/run-tool-call/run-tool-call.port.ts";
import {
  type RunToolCallDeps,
  RunToolCallUseCase,
} from "../../src/core/engine/run-tool-call/run-tool-call.use-case.ts";
import {
  type DecideToolUseModuleDeps,
  decideToolUseModule,
} from "../../src/main/engine.module.ts";

export const withToolUse = <D extends DecideToolUseModuleDeps>(
  deps: D,
): D & { decideToolUse: DecideToolUsePort } => ({
  ...deps,
  ...decideToolUseModule(deps),
});

export const withToolCalls = <D extends RunToolCallDeps>(
  deps: D,
): D & { runToolCall: RunToolCallPort } => ({
  ...deps,
  runToolCall: new RunToolCallUseCase(deps),
});
