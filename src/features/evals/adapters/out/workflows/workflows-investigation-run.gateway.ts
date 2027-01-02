// The run of an investigation is the workflows' server start of the default
// `eval-investigate`. Its own transaction nests in the caller's, so a failure
// leaves no run and keeps the report.
import type { UnitOfWork } from "../../../../../core/shared/unit-of-work.ts";
import { ServerStartRunCommand } from "../../../../workflows/commands/start-run/start-run.command.ts";
import type { StartServerRunPort } from "../../../../workflows/ports/in/start-server-run.port.ts";
import type {
  InvestigationOpening,
  InvestigationRunAsk,
  InvestigationRunGateway,
} from "../../../ports/out/investigation-run.gateway.ts";

const SHAPE = "eval-investigate";

export class WorkflowsInvestigationRunGateway
  implements InvestigationRunGateway
{
  constructor(
    private readonly startRun: StartServerRunPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly offers: (agent: string) => boolean,
    private readonly log: (line: string) => void,
  ) {}

  offered(agent: string): boolean {
    return this.offers(agent);
  }

  start({
    agent,
    task,
    parameters,
  }: InvestigationRunAsk): InvestigationOpening | { problem: string } {
    try {
      return this.unitOfWork.run(() => {
        const answer = this.startRun.execute(
          new ServerStartRunCommand({ agent, task }, SHAPE, parameters),
        );
        if (answer.kind === "started" && answer.opening) return answer.opening;
        // Thrown, so that a run with no first step is not left behind.
        throw new Error(
          answer.kind === "refused"
            ? answer.problems.map((p) => `${p.at}: ${p.problem}`).join(" ")
            : "the run has no first step for its owner",
        );
      });
    } catch (e) {
      const problem = e instanceof Error ? e.message : String(e);
      this.log(
        `investigation ${task}: no run of ${SHAPE}, a plain task instead: ${problem}`,
      );
      return { problem };
    }
  }
}
