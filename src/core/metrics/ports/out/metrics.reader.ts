import type { Facts } from "../../domain/model/metrics-facts.ts";
import type { MetricsScope } from "../../domain/model/metrics-scope.ts";

export interface MetricsReader {
  /**
   * The facts of `scope` since a time. With `newest`, only its `limit` latest
   * turns and `limit` latest failures (of one thread when it names one), and no
   * tasks: what a list of the newest turns needs.
   */
  read(
    scope: MetricsScope,
    since?: string,
    newest?: { limit: number; thread?: string },
  ): Facts;
}
