import type { UseCase } from "../../../shared/use-case.ts";
import type { TraceSettingsReport } from "../../domain/model/trace-settings.ts";
import type { GetTraceSettingsQuery } from "../../queries/get-trace-settings/get-trace-settings.query.ts";

/** The trace settings and what the store holds. */
export interface GetTraceSettingsPort
  extends UseCase<GetTraceSettingsQuery, TraceSettingsReport> {}
