// One tick of the engine: every open run, the oldest first, one after another.
// An error in one does not keep the others from advancing. They are counted in
// memory, and after five in a row the run is given up.
import { UnreadableRunError } from "../../domain/errors/unreadable-run.error.ts";
import type { AdvanceOpenRunsPort } from "../../ports/in/advance-open-runs.port.ts";
import type { AdvanceRunPort } from "../../ports/in/advance-run.port.ts";
import type { ExpireShapesPort } from "../../ports/in/expire-shapes.port.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import { AdvanceRunCommand } from "../advance-run/advance-run.command.ts";
import { ExpireShapesCommand } from "../expire-shapes/expire-shapes.command.ts";
import { AdvanceOpenRunsCommand } from "./advance-open-runs.command.ts";

const MOST_ERRORS = 5;

export class AdvanceOpenRunsUseCase implements AdvanceOpenRunsPort {
  private readonly errors = new Map<string, number>();
  private readonly unreadable = new Set<string>();

  constructor(
    private readonly runs: Pick<RunRepository, "openRuns">,
    private readonly advance: AdvanceRunPort,
    private readonly log: (line: string) => void,
    /** What the same tick expires once the runs are advanced. */
    private readonly expire?: ExpireShapesPort,
  ) {}

  async execute({ stopped } = new AdvanceOpenRunsCommand()): Promise<void> {
    for (const { id } of this.runs.openRuns()) {
      if (stopped()) return;
      await this.one(id);
    }
    if (stopped()) return;
    try {
      this.expire?.execute(new ExpireShapesCommand());
    } catch (e) {
      this.log(`workflow shapes: ${e instanceof Error ? e.message : e}`);
    }
  }

  private async one(id: string): Promise<void> {
    const giveUp = (this.errors.get(id) ?? 0) >= MOST_ERRORS;
    try {
      await this.advance.execute(new AdvanceRunCommand(id, giveUp));
      this.errors.delete(id);
    } catch (e) {
      const line = `workflow run ${id}: ${e instanceof Error ? e.message : e}`;
      if (e instanceof UnreadableRunError) {
        if (!this.unreadable.has(id)) this.log(line);
        this.unreadable.add(id);
        return;
      }
      this.log(line);
      const count = (this.errors.get(id) ?? 0) + 1;
      this.errors.set(id, count);
      if (count === MOST_ERRORS) await this.one(id);
    }
  }
}
