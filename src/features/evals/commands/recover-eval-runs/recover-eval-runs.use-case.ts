// At server start (ADR 0162 §6, ADR 0198): marks the runs of this host whose
// process is gone, then tells the starter of every wait left. Each wait is from a
// server that is gone, because one process works a database, so its run is over
// whatever its pid says now.
import type { Clock } from "../../../../core/shared/clock.ts";
import { isDeadRun } from "../../domain/model/eval-run.ts";
import { lostRunMessage } from "../../domain/model/run-end.ts";
import type { RecoverEvalRunsPort } from "../../ports/in/recover-eval-runs.port.ts";
import type { TellRunStarterPort } from "../../ports/in/tell-run-starter.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { RunProcessGateway } from "../../ports/out/run-process.gateway.ts";
import type { EvalRunRegistry } from "../start-eval-run/eval-run.registry.ts";
import { TellRunStarterCommand } from "../tell-run-starter/tell-run-starter.command.ts";

export class RecoverEvalRunsUseCase implements RecoverEvalRunsPort {
  constructor(
    private readonly evalRuns: Pick<
      EvalRunRepository,
      "running" | "interrupt" | "waits" | "get"
    >,
    private readonly process: RunProcessGateway,
    private readonly registry: EvalRunRegistry,
    private readonly tellRunStarter: TellRunStarterPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(): void {
    const endedAt = this.now();
    for (const run of this.evalRuns.running()) {
      if (this.registry.get(run.id) || !isDeadRun(run, this.process)) continue;
      this.evalRuns.interrupt(run.id, endedAt);
    }
    for (const { runId } of this.evalRuns.waits()) {
      if (this.registry.get(runId)) continue;
      this.evalRuns.interrupt(runId, this.now());
      this.tellRunStarter.execute(
        new TellRunStarterCommand(
          runId,
          lostRunMessage(runId, this.evalRuns.get(runId)),
        ),
      );
    }
  }

  private now(): string {
    return new Date(this.clock.now()).toISOString();
  }
}
