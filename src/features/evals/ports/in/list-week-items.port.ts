import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { WeekItem } from "../../domain/model/judge-week.ts";
import type { ListWeekItemsQuery } from "../../queries/list-week-items/list-week-items.query.ts";

export interface ListWeekItemsPort
  extends UseCase<ListWeekItemsQuery, WeekItem[]> {}
