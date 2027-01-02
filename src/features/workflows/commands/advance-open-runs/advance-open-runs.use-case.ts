import type { AdvanceOpenRunsPort } from "../../ports/in/advance-open-runs.port.ts";
import type { AdvanceRunPort } from "../../ports/in/advance-run.port.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";

export class AdvanceOpenRunsUseCase implements AdvanceOpenRunsPort {
  constructor(
    private readonly runs: Pick<RunRepository, "openRuns">,
    private readonly advance: AdvanceRunPort,
    private readonly log: (line: string) => void,
  ) {}

  async execute(_stopped: () => boolean = () => false): Promise<void> {
    throw new Error("not built");
  }
}
