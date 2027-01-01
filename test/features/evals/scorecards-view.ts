// `get-scorecards` over what a test gives, without an agents folder or git.
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { Team } from "../../../src/core/agent/domain/model/team.ts";
import type { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import type { Profile } from "../../../src/features/evals/domain/model/profile.ts";
import type {
  Scorecard,
  ScorecardsView,
} from "../../../src/features/evals/domain/model/scorecard.ts";
import type { ScorecardsRequest } from "../../../src/features/evals/domain/model/scorecard-targets.ts";
import type { JudgedItemReader } from "../../../src/features/evals/ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../../src/features/evals/ports/out/label.repository.ts";
import type { ScorecardReader } from "../../../src/features/evals/ports/out/scorecard.reader.ts";
import type { TargetHistoryReader } from "../../../src/features/evals/ports/out/target-history.reader.ts";
import { GetScorecardsQuery } from "../../../src/features/evals/queries/get-scorecards/get-scorecards.query.ts";
import { GetScorecardsUseCase } from "../../../src/features/evals/queries/get-scorecards/get-scorecards.use-case.ts";

/** The repositories a scorecard reads, under the store's names. */
export type ScorecardRepositories = {
  scorecardFacts: ScorecardReader;
  evalLabels: Pick<LabelRepository, "list">;
  judgedItems: Pick<JudgedItemReader, "items">;
};

export type ViewInput = ScorecardRepositories & {
  specs: AgentSpec[];
  teams: Team[];
  profiles: Profile[];
  profileLoadErrors: AgentConfigError[];
  versions: Pick<TargetHistoryReader, "commits">;
};

/** The view of `request` over `input`. */
export const scorecardsView = (
  input: ViewInput,
  request: ScorecardsRequest = {},
): ScorecardsView =>
  new GetScorecardsUseCase(
    { execute: () => input.specs },
    { execute: () => ({ teams: input.teams, errors: [] }) },
    {
      load: () => ({
        profiles: input.profiles,
        errors: input.profileLoadErrors,
      }),
    },
    input.versions,
    input.scorecardFacts,
    input.evalLabels,
    input.judgedItems,
  ).execute(new GetScorecardsQuery(request));

/** The scorecard of one agent or `team:<id>` that `profile` scores. */
export function scorecardOf(
  repos: ScorecardRepositories,
  target: string,
  profile: Profile,
  request: Pick<ScorecardsRequest, "since"> = {},
): Scorecard {
  const team = target.startsWith("team:");
  const view = scorecardsView(
    {
      scorecardFacts: repos.scorecardFacts,
      evalLabels: repos.evalLabels,
      judgedItems: repos.judgedItems,
      specs: team
        ? []
        : [
            {
              id: target,
              dir: target,
              evalProfile: profile.name,
            } as unknown as AgentSpec,
          ],
      teams: team
        ? [
            {
              id: target.slice("team:".length),
              dir: target,
              fields: { evalProfile: profile.name },
            } as unknown as Team,
          ]
        : [],
      profiles: [profile],
      profileLoadErrors: [],
      versions: { commits: () => [] },
    },
    { ...request, target },
  );
  const card = view.scorecards[0];
  if (!card) throw new Error(`no scorecard for ${target}`);
  return card;
}
