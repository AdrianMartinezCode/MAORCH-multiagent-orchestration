// The items of a judged week (ADR 0227), each with how far it is: the week's
// sample and then the pairs that were stale when it ended.
import { type WeekItem, weekItems } from "../../domain/model/judge-week.ts";
import type { ListSamplePicksPort } from "../../ports/in/list-sample-picks.port.ts";
import type { ListWeekItemsPort } from "../../ports/in/list-week-items.port.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { RubricRepository } from "../../ports/out/rubric.repository.ts";
import { ListSamplePicksQuery } from "../list-sample-picks/list-sample-picks.query.ts";
import type { ListWeekItemsQuery } from "./list-week-items.query.ts";

export class ListWeekItemsUseCase implements ListWeekItemsPort {
  constructor(
    private readonly listSamplePicks: ListSamplePicksPort,
    private readonly judgedItems: Pick<JudgedItemReader, "realRows">,
    private readonly rubrics: RubricRepository,
  ) {}

  execute({ since, until }: ListWeekItemsQuery): WeekItem[] {
    const { picks, shas } = this.listSamplePicks.execute(
      new ListSamplePicksQuery(since, undefined, true, true, until),
    );
    // A server reads the rubric files on each call: here once each.
    for (const rubric of new Set(picks.map((p) => p.rubric))) {
      if (shas.has(rubric)) continue;
      const sha = this.rubrics.find(rubric)?.sha;
      if (sha !== undefined) shas.set(rubric, sha);
    }
    return weekItems(picks, this.judgedItems.realRows(), shas, until);
  }
}
