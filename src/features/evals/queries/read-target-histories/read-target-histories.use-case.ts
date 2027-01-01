// The git history of the targets a scorecards request names, read before the
// scorecards are built so the event loop is free meanwhile (ADR 0171).

import type { ListAgentSpecsPort } from "../../../../core/agent/ports/in/list-agent-specs.port.ts";
import type { LoadTeamsPort } from "../../../../core/agent/ports/in/load-teams.port.ts";
import { ListAgentSpecsQuery } from "../../../../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import { LoadTeamsQuery } from "../../../../core/agent/queries/load-teams/load-teams.query.ts";
import type { VersionMarker } from "../../domain/model/scorecard.ts";
import { scorecardTargets } from "../../domain/model/scorecard-targets.ts";
import type { ReadTargetHistoriesPort } from "../../ports/in/read-target-histories.port.ts";
import type { TargetHistoryReader } from "../../ports/out/target-history.reader.ts";
import type { ReadTargetHistoriesQuery } from "./read-target-histories.query.ts";

export class ReadTargetHistoriesUseCase implements ReadTargetHistoriesPort {
  constructor(
    private readonly listSpecs: ListAgentSpecsPort,
    private readonly loadTeams: LoadTeamsPort,
    private readonly history: Pick<TargetHistoryReader, "commitsOf">,
  ) {}

  async execute({
    request,
  }: ReadTargetHistoriesQuery): Promise<ReadonlyMap<string, VersionMarker[]>> {
    const targets = scorecardTargets(
      {
        specs: this.listSpecs.execute(new ListAgentSpecsQuery()),
        teams: this.loadTeams.execute(new LoadTeamsQuery()).teams,
      },
      request,
    );
    return this.history.commitsOf(
      targets.map((t) => t.dir),
      request.since ?? undefined,
    );
  }
}
