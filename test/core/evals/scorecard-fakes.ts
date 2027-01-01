import type { Profile } from "../../../src/features/evals/domain/model/profile.ts";
import type { VersionMarker } from "../../../src/features/evals/domain/model/scorecard.ts";
import type {
  SampledGrade,
  ScorecardFact,
  ScorecardScope,
} from "../../../src/features/evals/domain/model/scorecard-fact.ts";
import type { ScorecardReader } from "../../../src/features/evals/ports/out/scorecard.reader.ts";
import type { TargetHistoryReader } from "../../../src/features/evals/ports/out/target-history.reader.ts";

/** A scope as a scorecard target: an agent id or `team:<id>`. */
const targetOf = (scope: ScorecardScope) =>
  scope.kind === "team" ? `team:${scope.id}` : scope.id;

/** Facts and grades by target; records what it was asked. */
export class FakeFacts implements ScorecardReader {
  readonly factsAsked: Parameters<ScorecardReader["facts"]>[] = [];
  idsRead = 0;

  constructor(
    private readonly rows: Record<string, ScorecardFact[]> = {},
    private readonly grades: Record<string, SampledGrade[]> = {},
  ) {}

  facts(...asked: Parameters<ScorecardReader["facts"]>): ScorecardFact[] {
    this.factsAsked.push(asked);
    return this.rows[targetOf(asked[0])] ?? [];
  }

  evalTaskIds(): string[] {
    this.idsRead += 1;
    return ["t_eval"];
  }

  sampledGrades(scope: ScorecardScope): SampledGrade[] {
    return this.grades[targetOf(scope)] ?? [];
  }
}

export const aMarker = (sha: string): VersionMarker => ({
  sha,
  date: "2026-03-01T00:00:00.000Z",
  subject: `commit ${sha}`,
});

/** One commit per folder, its sha the folder; records what it was asked. */
export class FakeHistory implements TargetHistoryReader {
  readonly commitsAsked: [string, string | undefined][] = [];
  readonly commitsOfAsked: [readonly string[], string | undefined][] = [];
  readonly answered = new Map<string, VersionMarker[]>();

  commits(dir: string, since?: string): VersionMarker[] {
    this.commitsAsked.push([dir, since]);
    return [aMarker(dir)];
  }

  async commitsOf(
    dirs: readonly string[],
    since?: string,
  ): Promise<ReadonlyMap<string, VersionMarker[]>> {
    this.commitsOfAsked.push([dirs, since]);
    return this.answered;
  }
}

export const aProfile = (over: Partial<Profile> = {}): Profile => ({
  name: "default",
  description: "a profile",
  scorecard: ["success"],
  dimensions: [],
  rubrics: [],
  ...over,
});

export const aFact = (over: Partial<ScorecardFact> = {}): ScorecardFact => ({
  id: "t_1",
  agent: "worker",
  state: "completed",
  createdAt: "2026-03-17T10:00:00.000Z",
  updatedAt: "2026-03-17T11:00:00.000Z",
  costUsd: 0,
  rating: null,
  autoRating: null,
  check: null,
  denials: 0,
  timeouts: 0,
  stalls: 0,
  retries: 0,
  turns: 1,
  toolCalls: 0,
  treeSize: 1,
  depthSum: 0,
  maxDepth: 0,
  rework: 0,
  questions: 0,
  approvals: 0,
  ...over,
});
