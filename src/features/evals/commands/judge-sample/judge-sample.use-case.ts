// The weekly sample (ADR 0162 §5): reads the candidates, judges the picks and
// writes each grade as a row of no run (`case_id` "real"). `stale` judges the
// stale pairs alone, `since` the sample of that period alone; with neither, the
// last week's sample and then the stale pairs, under one cap.
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import { isLabeller } from "../../domain/model/eval-item.ts";
import { profileOf } from "../../domain/model/eval-role.ts";
import {
  capReached,
  EMPTY_SAMPLE,
  type ItemPick,
  judgedPairs,
  leftForJudge,
  mergePicks,
  periodPicks,
  SAMPLE_MAX_ITEMS,
  SAMPLE_REQUESTER,
  type SampleReport,
  sampleSince,
  stalePicks,
  withGrade,
} from "../../domain/model/judge-sample.ts";
import type { SampleCandidate } from "../../domain/model/judged-item.ts";
import type { Profile } from "../../domain/model/profile.ts";
import type { JudgeItemPort } from "../../ports/in/judge-item.port.ts";
import type { JudgeSamplePort } from "../../ports/in/judge-sample.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { ProfileRepository } from "../../ports/out/profile.repository.ts";
import type { RubricRepository } from "../../ports/out/rubric.repository.ts";
import { JudgeItemCommand } from "../judge-item/judge-item.command.ts";
import type { JudgeSampleCommand } from "./judge-sample.command.ts";

export class JudgeSampleUseCase implements JudgeSamplePort {
  constructor(
    private readonly judgedItems: Pick<
      JudgedItemReader,
      "candidates" | "realRows"
    >,
    private readonly evalRuns: Pick<EvalRunRepository, "addResult">,
    private readonly judgeItem: JudgeItemPort,
    private readonly rubrics: RubricRepository,
    private readonly profiles: Pick<ProfileRepository, "all">,
    private readonly findAgent: FindAgentPort,
    private readonly clock: Pick<Clock, "now">,
    private readonly ids: Pick<IdGenerator, "shortId">,
    /** Judge tasks running at once (ADR 0168 §7). */
    private readonly parallel: number,
  ) {}

  async execute({
    target,
    since: asked,
    stale: staleAlone,
    maxItems,
  }: JudgeSampleCommand): Promise<SampleReport> {
    const since = sampleSince(asked, this.clock.now());
    // Each agent's spec is read once per call.
    const specs = new Map<string, AgentSpec | null>();
    const period = staleAlone
      ? []
      : this.period(this.judgedItems.candidates(since, target), since, specs);
    const stale =
      staleAlone || asked === undefined ? this.stale(target, specs) : [];
    return this.judgeAll(
      mergePicks(period, stale),
      maxItems ?? SAMPLE_MAX_ITEMS,
    );
  }

  private period(
    candidates: readonly SampleCandidate[],
    since: string,
    specs: Map<string, AgentSpec | null>,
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
    return periodPicks(candidates, since, profiles, labellers);
  }

  private stale(
    target: string | undefined,
    specs: Map<string, AgentSpec | null>,
  ): ItemPick[] {
    const rows = this.judgedItems.realRows();
    const candidates = this.judgedItems.candidates("", target);
    const pairs = judgedPairs(
      rows,
      candidates,
      this.labellers(candidates, specs),
    );
    const shas = new Map<string, string>();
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

  /** Judges the picks, up to `parallel` at a time, until a cap forbids one more. */
  private async judgeAll(
    picks: readonly ItemPick[],
    maxItems: number,
  ): Promise<SampleReport> {
    let report: SampleReport = { ...EMPTY_SAMPLE };
    let inflight = 0;
    let next = 0;
    let stopped = false;
    const waiting: (() => void)[] = [];
    const wake = () => {
      for (const w of waiting.splice(0)) w();
    };
    const worker = async () => {
      while (!stopped && next < picks.length) {
        const cap = capReached(report, inflight, maxItems);
        if (cap !== null) {
          // A running judge may yet free room: wait for one to answer.
          if (inflight === 0) {
            report = { ...report, [cap]: true };
            stopped = true;
            wake();
            return;
          }
          await new Promise<void>((resolve) => waiting.push(resolve));
          continue;
        }
        const pick = picks[next++] as ItemPick;
        inflight++;
        try {
          const grade = await this.judgeOne(
            pick,
            leftForJudge(report, inflight),
          );
          report = withGrade(report, grade);
        } finally {
          inflight--;
          wake();
        }
      }
    };
    const workers = Math.max(1, Math.floor(this.parallel));
    await Promise.all(Array.from({ length: workers }, worker));
    return report;
  }

  private async judgeOne({ task, rubric, dim }: ItemPick, leftUsd: number) {
    const g = await this.judgeItem.execute(
      new JudgeItemCommand(
        task.id,
        task.result,
        rubric,
        dim,
        SAMPLE_REQUESTER,
        leftUsd,
      ),
    );
    this.evalRuns.addResult({
      id: `er_${this.ids.shortId()}`,
      runId: null,
      caseId: "real",
      trial: 0,
      taskId: task.id,
      dimension: g.dim,
      verdict: g.verdict,
      value: g.value ?? null,
      grader: g.grader,
      reason: g.reason,
      createdAt: new Date(this.clock.now()).toISOString(),
      judgeModel: g.judgeModel,
      resultHash: g.resultHash,
    });
    return g;
  }
}
