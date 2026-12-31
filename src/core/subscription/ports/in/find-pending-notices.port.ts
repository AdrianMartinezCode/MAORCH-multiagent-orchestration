import type { UseCase } from "../../../shared/use-case.ts";
import type { PendingNotices } from "../../domain/model/notice.ts";
import type { FindPendingNoticesQuery } from "../../queries/find-pending-notices/find-pending-notices.query.ts";

/** What the session has not been told yet; null when it follows nothing. */
export interface FindPendingNoticesPort
  extends UseCase<FindPendingNoticesQuery, PendingNotices | null> {}
