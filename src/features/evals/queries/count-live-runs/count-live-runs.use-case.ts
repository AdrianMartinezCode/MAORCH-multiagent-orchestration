// Why a restart waits: the runs this process works on. A run of another
// process, such as `pnpm cli evals run`, survives the restart.
import type { CountLiveRunsPort } from "../../ports/in/count-live-runs.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { RunProcessGateway } from "../../ports/out/run-process.gateway.ts";
import type { CountLiveRunsQuery } from "./count-live-runs.query.ts";

export class CountLiveRunsUseCase implements CountLiveRunsPort {
  constructor(
    private readonly evalRuns: Pick<EvalRunRepository, "running">,
    private readonly process: Pick<RunProcessGateway, "pid" | "host">,
  ) {}

  execute(_query: CountLiveRunsQuery): number {
    const { pid, host } = this.process;
    return this.evalRuns
      .running()
      .filter((run) => run.host === host && run.pid === pid).length;
  }
}
