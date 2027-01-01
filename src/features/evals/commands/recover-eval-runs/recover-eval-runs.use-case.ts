// At server start (ADR 0162 §6, ADR 0198): marks the runs of this host whose
// process is gone, then tells the starter of every wait left. Each wait is from a
// server that is gone, because one process works a database, so its run is over
// whatever its pid says now.
import type { Clock } from "../../../../core/shared/clock.ts";
import { type EvalRun, isDeadRun } from "../../domain/model/eval-run.ts";
import { lostRunMessage } from "../../domain/model/run-end.ts";
import type { RecoverEvalRunsPort } from "../../ports/in/recover-eval-runs.port.ts";
import type { TellRunEndPort } from "../../ports/in/tell-run-end.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { RunProcessGateway } from "../../ports/out/run-process.gateway.ts";
import type { EvalRunRegistry } from "../start-eval-run/eval-run.registry.ts";
import { TellRunEndCommand } from "../tell-run-end/tell-run-end.command.ts";
import type { RecoverEvalRunsCommand } from "./recover-eval-runs.command.ts";

export class RecoverEvalRunsUseCase implements RecoverEvalRunsPort {
  constructor(
    private readonly evalRuns: Pick<
      EvalRunRepository,
      "running" | "interrupt" | "waits" | "get"
    >,
    private readonly process: RunProcessGateway,
    private readonly registry: EvalRunRegistry,
    private readonly tellRunEnd: TellRunEndPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(_command: RecoverEvalRunsCommand): void {
    const endedAt = this.now();
    for (const run of this.evalRuns.running()) {
      if (this.registry.get(run.id) || !this.isDead(run)) continue;
      this.evalRuns.interrupt(run.id, endedAt);
    }
    for (const { runId } of this.evalRuns.waits()) {
      if (this.registry.get(runId)) continue;
      this.evalRuns.interrupt(runId, this.now());
      this.tellRunEnd.execute(
        new TellRunEndCommand(
          runId,
          lostRunMessage(runId, this.evalRuns.get(runId)),
        ),
      );
    }
  }

  private isDead(run: EvalRun): boolean {
    const { pid } = run;
    const alive = pid !== null && this.process.alive(pid);
    return isDeadRun(run, {
      host: this.process.host,
      pid: this.process.pid,
      alive,
      startedAt: alive ? this.process.startedAt(pid) : null,
    });
  }

  private now(): string {
    return new Date(this.clock.now()).toISOString();
  }
}
