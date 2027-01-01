// The query string of `GET /api/threads`.
import { z } from "zod";
import { ListThreadsQuery } from "../../../../core/message/queries/list-threads/list-threads.query.ts";
import { wrongShape } from "../error.mapper.ts";

const schema = z.coerce
  .number()
  .refine((n) => Number.isInteger(n) && n > 0 && n <= 1000);

export class ListThreadsRequest {
  private constructor(private readonly limit: number) {}

  static parse(limit: string | undefined): ListThreadsRequest {
    const parsed = schema.safeParse(limit ?? 100);
    if (!parsed.success) {
      throw wrongShape("limit must be an integer from 1 to 1000");
    }
    return new ListThreadsRequest(parsed.data);
  }

  toQuery(): ListThreadsQuery {
    return new ListThreadsQuery(this.limit);
  }
}
