// The weekly sample (ADR 0162 §5): reads the candidates, judges the picks and
// writes each grade as a row of no run (`case_id` "real"). `stale` judges the
// stale pairs alone, `since` the sample of that period alone; with neither, the
// last week's sample and then the stale pairs, under one cap.
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import { isLabeller } from "../../domain/model/eval-item.ts";
import { profileOf } from "../../domain/model/eval-role.ts";
import {
  type ItemPick,
  judgeUnderCaps,
  mergePicks,
  periodPicks,
  SAMPLE_MAX_ITEMS,
  SAMPLE_REQUESTER,
  type SampleReport,
  sampleSince,
  stalePicks,
} from "../../domain/model/judge-sample.ts";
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
    const find = (agent: string) =>
      this.findAgent.execute(new FindAgentQuery(agent));
    const labeller = (agent: string) => isLabeller(agent, find(agent));
    // The profile files are read once per call.
    let loaded: Profile[] | undefined;
    const profile = (agent: string): Profile | null => {
      const spec = find(agent);
      if (!spec) return null;
      loaded ??= this.profiles.all();
      const name = profileOf(spec);
      return loaded.find((p) => p.name === name) ?? null;
    };
    const period = staleAlone
      ? []
      : periodPicks(
          this.judgedItems.candidates(since, target),
          since,
          profile,
          labeller,
        );
    const stale =
      staleAlone || asked === undefined
        ? stalePicks(
            this.judgedItems.realRows(),
            () => this.judgedItems.candidates("", target),
            labeller,
            (rubric) => this.rubrics.find(rubric)?.sha ?? null,
          )
        : [];
    return judgeUnderCaps(
      mergePicks(period, stale),
      { parallel: this.parallel, maxItems: maxItems ?? SAMPLE_MAX_ITEMS },
      (pick, leftUsd) => this.judgeOne(pick, leftUsd),
    );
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
