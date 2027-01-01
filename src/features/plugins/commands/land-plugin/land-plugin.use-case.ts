// Runs every check of a landing again against the approved commit, then
// fast-forwards the checkout to it (ADR 0160). A refusal changes nothing.
import { resolve } from "node:path";
import { RefusedError } from "../../../../core/shared/refused.error.ts";
import { RecordTaskEventCommand } from "../../../../core/task/commands/record-task-event/record-task-event.command.ts";
import type { RecordTaskEventPort } from "../../../../core/task/ports/in/record-task-event.port.ts";
import {
  LANDING_CHECKS,
  type Landed,
  type LandingFact,
  landingRefusal,
} from "../../domain/model/landing.ts";
import type { LandPluginPort } from "../../ports/in/land-plugin.port.ts";
import type { PluginLandingGateway } from "../../ports/out/plugin-landing.gateway.ts";
import type { LandPluginCommand } from "./land-plugin.command.ts";

export class LandPluginUseCase implements LandPluginPort {
  constructor(
    private readonly gateway: PluginLandingGateway,
    private readonly recordTaskEvent: RecordTaskEventPort,
  ) {}

  execute(command: LandPluginCommand): Landed {
    const { agentId, threadId, checkout, branch, sha, taskId } = command;
    const source = this.gateway.taskBranch(agentId, threadId);
    let from = "";
    let fact: LandingFact | undefined;
    for (const check of LANDING_CHECKS) {
      if (check === "fast_forward") from = this.gateway.head(checkout);
      fact = this.gateway.read(check, { checkout, source, sha });
      const refusal = landingRefusal({ branch, checkout, sha, source }, fact);
      if (refusal !== null) throw new RefusedError(refusal, "invalid");
    }
    this.gateway.fastForward(checkout, sha);
    if (taskId !== undefined) {
      this.recordTaskEvent.execute(
        new RecordTaskEventCommand(taskId, "plugin.landed", {
          checkout: resolve(checkout),
          sha,
        }),
      );
    }
    const files =
      fact?.check === "paths" ? fact.changes.map((c) => c.path) : [];
    return { landed: sha, branch, from, files };
  }
}
