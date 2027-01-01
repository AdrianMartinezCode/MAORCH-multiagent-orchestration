// The scorecards the route, the CLI and the evals team read (ADR 0162 §2): which
// targets exist, which profile scores each, and a scorecard per target. Answers
// at once, since a turn's tool cannot wait.

import type { ListAgentSpecsPort } from "../../../../core/agent/ports/in/list-agent-specs.port.ts";
import type { LoadTeamsPort } from "../../../../core/agent/ports/in/load-teams.port.ts";
import { ListAgentSpecsQuery } from "../../../../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import { LoadTeamsQuery } from "../../../../core/agent/queries/load-teams/load-teams.query.ts";
import {
  calibrationBasisLookup,
  calibrationLookup,
  calibrationRows,
} from "../../domain/model/calibration.ts";
import {
  buildScorecard,
  type Scorecard,
  type ScorecardsView,
  scopeOf,
} from "../../domain/model/scorecard.ts";
import {
  scorecardTargets,
  viewErrors,
} from "../../domain/model/scorecard-targets.ts";
import type { GetScorecardsPort } from "../../ports/in/get-scorecards.port.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { ProfileRepository } from "../../ports/out/profile.repository.ts";
import type { ScorecardReader } from "../../ports/out/scorecard.reader.ts";
import type { TargetHistoryReader } from "../../ports/out/target-history.reader.ts";
import type { GetScorecardsQuery } from "./get-scorecards.query.ts";

export class GetScorecardsUseCase implements GetScorecardsPort {
  constructor(
    private readonly listSpecs: ListAgentSpecsPort,
    private readonly loadTeams: LoadTeamsPort,
    private readonly profiles: Pick<ProfileRepository, "load">,
    private readonly history: Pick<TargetHistoryReader, "commits">,
    private readonly facts: ScorecardReader,
    private readonly labels: Pick<LabelRepository, "list">,
    private readonly judged: Pick<JudgedItemReader, "items">,
  ) {}

  execute({ request, histories }: GetScorecardsQuery): ScorecardsView {
    const specs = this.listSpecs.execute(new ListAgentSpecsQuery());
    const { teams } = this.loadTeams.execute(new LoadTeamsQuery());
    const { profiles, errors: loadErrors } = this.profiles.load();
    const wanted = scorecardTargets({ specs, teams }, request);
    const since = request.since ?? null;
    const from = since ?? undefined;
    const byName = new Map(profiles.map((p) => [p.name, p]));
    // Calibration and the eval tasks do not depend on the target: read them
    // once, not per target.
    const rows = calibrationRows(this.labels.list(), this.judged.items({}));
    const calibrations = {
      calibrated: calibrationLookup(rows),
      basisOf: calibrationBasisLookup(rows),
    };
    const evalTasks = this.facts.evalTaskIds();
    const scorecards: Scorecard[] = [];
    for (const { target, profile: name, dir } of wanted) {
      const profile = byName.get(name);
      if (!profile) continue;
      const versions =
        histories === "none"
          ? []
          : (histories?.get(dir) ?? this.history.commits(dir, from));
      const scope = scopeOf(target);
      const facts = this.facts.facts(scope, from, evalTasks);
      const grades = this.facts.sampledGrades(scope, from);
      scorecards.push(
        buildScorecard(target, profile, facts, versions, {
          grades,
          ...calibrations,
        }),
      );
    }
    const errors = viewErrors(loadErrors, specs, teams, profiles);
    return { since, bucket: "week", scorecards, errors };
  }
}
