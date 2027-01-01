// `pnpm cli evals self`: how the evals team does (ADR 0162 §7).
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import { ScorecardsError } from "../../../domain/errors/scorecards.error.ts";
import type { SelfMeasures } from "../../../domain/model/self-measures.ts";
import { parseSince } from "../../../domain/model/since.ts";
import { GetSelfMeasuresQuery } from "../../../queries/get-self-measures/get-self-measures.query.ts";
import { type Ctx, one } from "./flags.cli.ts";
import { num, percent, usd } from "./format.cli.ts";

/** The evals team's self-measures as text lines. */
export function selfMeasuresLines(m: SelfMeasures): string[] {
  const { proposals, findings } = m;
  const share =
    proposals.share === null
      ? "-"
      : `${percent(proposals.share)}%${proposals.interval ? ` [${percent(proposals.interval.low)}-${percent(proposals.interval.high)}%]` : ""}`;
  return [
    `proposals confirmed   ${proposals.confirmed}/${proposals.confirmed + proposals.refuted} ${share}`,
    `findings -> cases     ${findings.becameCases}/${findings.total}`,
    ...(m.judge.length === 0
      ? ["judge agreement      no judged items"]
      : m.judge.map(
          (j) =>
            `judge agreement      ${j.rubric}@${j.rubricSha.slice(0, 7)} ${j.judgeModel || "-"} n=${j.n} kappa=${num(j.kappa, 2)}`,
        )),
    ...(m.spend.length === 0
      ? ["eval spend           no runs"]
      : m.spend.map((w) => `eval spend           ${w.week} ${usd(w.costUsd)}`)),
  ];
}

export function selfCommand(ctx: Ctx, args: string[]): number {
  if (args.length > 0) throw new UsageError("evals self takes no arguments");
  let since: string | null;
  try {
    since = parseSince(one(ctx.flags, "since"), Date.now());
  } catch (e) {
    if (e instanceof ScorecardsError) throw new UsageError(e.message);
    throw e;
  }
  const measures = ctx.features.evals.scorecards.getSelfMeasures.execute(
    new GetSelfMeasuresQuery(since ?? undefined),
  );
  if (ctx.json) {
    ctx.out(JSON.stringify(measures, null, 2));
    return 0;
  }
  for (const line of selfMeasuresLines(measures)) ctx.out(line);
  return 0;
}
