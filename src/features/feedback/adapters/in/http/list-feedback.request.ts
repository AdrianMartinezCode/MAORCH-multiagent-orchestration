// The query string of `GET /api/feedback`.
import { z } from "zod";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import type { Caller } from "../../../../../core/shared/caller.ts";
import { ListFeedbackQuery } from "../../../queries/list-feedback/list-feedback.query.ts";

// `refine` and not `int()`, which refuses integers above the safe range.
const schema = z.coerce.number().refine((n) => Number.isInteger(n) && n > 0);

export class ListFeedbackRequest {
  private constructor(
    private readonly limit: number,
    private readonly params: Record<string, string>,
  ) {}

  static parse(params: Record<string, string>): ListFeedbackRequest {
    const limit = schema.safeParse(params.limit ?? 50);
    if (!limit.success) throw wrongShape("limit must be a positive integer");
    return new ListFeedbackRequest(limit.data, params);
  }

  toQuery(caller: Caller): ListFeedbackQuery {
    const { task, agent, status } = this.params;
    return new ListFeedbackQuery(caller, {
      limit: this.limit,
      ...(task && { taskId: task }),
      ...(agent && { agent }),
      ...(status && { status }),
    });
  }
}
