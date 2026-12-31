// The query string of `GET /api/tasks`.
import { z } from "zod";
import { ListRecentTasksQuery } from "../../../../core/task/queries/list-recent-tasks/list-recent-tasks.query.ts";
import { wrongShape } from "../error.mapper.ts";

// `refine` and not `int()`, which refuses integers above the safe range.
const schema = z.coerce.number().refine((n) => Number.isInteger(n) && n > 0);

export class ListTasksRequest {
  private constructor(private readonly limit: number) {}

  static parse(limit: string | undefined): ListTasksRequest {
    const parsed = schema.safeParse(limit ?? 100);
    if (!parsed.success) throw wrongShape("limit must be a positive integer");
    return new ListTasksRequest(parsed.data);
  }

  toQuery(): ListRecentTasksQuery {
    return new ListRecentTasksQuery(this.limit);
  }
}
