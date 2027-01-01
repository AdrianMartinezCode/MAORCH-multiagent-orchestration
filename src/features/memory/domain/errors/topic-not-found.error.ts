import { DomainError } from "../../../../core/shared/domain.error.ts";
import type { MemoryScope } from "../model/topic.ts";

export class TopicNotFoundError extends DomainError {
  readonly kind = "not_found";

  /** With `topics`, the names the scope does have are listed. */
  constructor(scope: MemoryScope, topic: string, topics?: string[]) {
    const names = topics && `; topics: ${topics.join(", ") || "none"}`;
    super(`no ${scope} topic '${topic}'${names ?? ""}`);
  }
}
