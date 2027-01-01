import type { UseCase } from "../../../shared/use-case.ts";
import type { LogRow } from "../../domain/model/log-row.ts";
import type { ListLogQuery } from "../../queries/list-log/list-log.query.ts";

/** The log: messages, gate decisions and turns, oldest first. */
export interface ListLogPort extends UseCase<ListLogQuery, LogRow[]> {}
