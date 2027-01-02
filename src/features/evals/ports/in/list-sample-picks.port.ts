import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ItemPick } from "../../domain/model/judge-sample.ts";
import type { ListSamplePicksQuery } from "../../queries/list-sample-picks/list-sample-picks.query.ts";

export type SamplePicks = {
  picks: ItemPick[];
  /** The current version of each rubric of the stale pairs that has a file. */
  shas: Map<string, string>;
};

export interface ListSamplePicksPort
  extends UseCase<ListSamplePicksQuery, SamplePicks> {}
