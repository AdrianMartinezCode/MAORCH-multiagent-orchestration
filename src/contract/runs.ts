// `/api/workflow-runs`: what the routes of workflow runs answer.
import type {
  RunList,
  SentRunRecord,
} from "../features/workflows/domain/model/run-record.ts";

/** `GET /api/workflow-runs?task=&shape=&before=&limit=`. */
export type RunListResponse = RunList;

/** `GET /api/workflow-runs/:id`, and what `…/decide` answers. */
export type RunResponse = SentRunRecord;

/** `POST /api/workflow-runs/:id/cancel`; `canceled` is false for a run that was over. */
export type CancelRunResponse = {
  readonly canceled: boolean;
  readonly run: SentRunRecord;
};
