import type Database from "better-sqlite3";
import type { Facts } from "../../../core/metrics/domain/model/metrics-facts.ts";
import type { MetricsScope } from "../../../core/metrics/domain/model/metrics-scope.ts";
import type { MetricsReader } from "../../../core/metrics/ports/out/metrics.reader.ts";
import { readFacts } from "./queries/metrics-facts.ts";

export class SqliteMetricsReader implements MetricsReader {
  constructor(private readonly db: Database.Database) {}

  read(
    scope: MetricsScope,
    since?: string,
    newest?: { limit: number; thread?: string },
  ): Facts {
    return readFacts(this.db, scope, since, newest);
  }
}
