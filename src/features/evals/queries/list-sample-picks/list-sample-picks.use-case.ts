// The pairs a sample judges: the picks of a period, then the stale pairs, over
// the profiles and labellers of the candidates' agents. The hand-made sample and
// the weekly judging ask it.
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import { isLabeller } from "../../domain/model/eval-item.ts";
import { profileOf } from "../../domain/model/eval-role.ts";
import {
  type ItemPick,
  judgedPairs,
  mergePicks,
  periodPicks,
  stalePicks,
} from "../../domain/model/judge-sample.ts";
import type { SampleCandidate } from "../../domain/model/judged-item.ts";
import type { Profile } from "../../domain/model/profile.ts";
import type {
  ListSamplePicksPort,
  SamplePicks,
} from "../../ports/in/list-sample-picks.port.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { ProfileRepository } from "../../ports/out/profile.repository.ts";
import type { RubricRepository } from "../../ports/out/rubric.repository.ts";
import type { ListSamplePicksQuery } from "./list-sample-picks.query.ts";

export class ListSamplePicksUseCase implements ListSamplePicksPort {
  constructor(
    private readonly judgedItems: Pick<
      JudgedItemReader,
      "candidates" | "realRows"
    >,
    private readonly rubrics: RubricRepository,
    private readonly profiles: Pick<ProfileRepository, "all">,
    private readonly findAgent: FindAgentPort,
  ) {}

  execute(query: ListSamplePicksQuery): SamplePicks {
    const { since, target, until } = query;
    // Each agent's spec is read once per call.
    const specs = new Map<string, AgentSpec | null>();
    const shas = new Map<string, string>();
    const period = query.period
      ? this.period(
          this.judgedItems.candidates(since, target),
          since,
          specs,
          until,
        )
      : [];
    const stale = query.stale ? this.stale(target, specs, shas, until) : [];
    return { picks: mergePicks(period, stale), shas };
  }

  private period(
    candidates: readonly SampleCandidate[],
    since: string,
    specs: Map<string, AgentSpec | null>,
    until: string | undefined,
  ): ItemPick[] {
    const labellers = this.labellers(candidates, specs);
    // The profile files are read once, when a candidate's agent exists.
    let loaded: Profile[] | undefined;
    const profiles = new Map<string, Profile>();
    for (const { agent } of candidates) {
      const spec = specs.get(agent);
      if (!spec) continue;
      loaded ??= this.profiles.all();
      const name = profileOf(spec);
      const profile = loaded.find((p) => p.name === name);
      if (profile) profiles.set(agent, profile);
    }
    return periodPicks(candidates, since, profiles, labellers, until);
  }

  /** Fills `shas` with the current version of each judged rubric. */
  private stale(
    target: string | undefined,
    specs: Map<string, AgentSpec | null>,
    shas: Map<string, string>,
    until: string | undefined,
  ): ItemPick[] {
    const all = this.judgedItems.realRows();
    const rows =
      until === undefined ? all : all.filter((r) => r.createdAt < until);
    const every = this.judgedItems.candidates("", target);
    const candidates =
      until === undefined ? every : every.filter((c) => c.createdAt < until);
    const pairs = judgedPairs(
      rows,
      candidates,
      this.labellers(candidates, specs),
    );
    for (const rubric of new Set(pairs.map((p) => p.rubric))) {
      const sha = this.rubrics.find(rubric)?.sha;
      if (sha !== undefined) shas.set(rubric, sha);
    }
    return stalePicks(pairs, shas);
  }

  /** Which of the candidates' agents label judged items; reads the specs into `specs`. */
  private labellers(
    candidates: readonly SampleCandidate[],
    specs: Map<string, AgentSpec | null>,
  ): Set<string> {
    const labellers = new Set<string>();
    for (const { agent } of candidates) {
      let spec = specs.get(agent);
      if (spec === undefined) {
        spec = this.findAgent.execute(new FindAgentQuery(agent));
        specs.set(agent, spec);
      }
      if (isLabeller(agent, spec)) labellers.add(agent);
    }
    return labellers;
  }
}
