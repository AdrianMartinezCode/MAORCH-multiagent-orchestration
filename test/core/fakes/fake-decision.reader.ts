import type {
  DecisionFilter,
  DecisionRecord,
} from "../../../src/core/gate/domain/model/decision-record.ts";
import type { GateDecision } from "../../../src/core/gate/domain/model/gate-result.ts";
import type { DecisionReader } from "../../../src/core/gate/ports/out/decision.reader.ts";

/** As SQLite's LIKE compares: ASCII case ignored. */
const lower = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

export class FakeDecisionReader implements DecisionReader {
  constructor(
    readonly rows: DecisionRecord[] = [],
    readonly files: Record<string, Record<string, string>> = {},
  ) {}

  list(f: DecisionFilter): { rows: DecisionRecord[]; next?: number } {
    const rule = f.rule;
    const matching = this.rows
      .filter(
        (r) =>
          (f.agent === undefined || r.agent === f.agent) &&
          (f.thread === undefined || r.threadId === f.thread) &&
          (!f.decisions?.length || f.decisions.includes(r.decision)) &&
          (rule === undefined ||
            r.rule === rule ||
            lower(r.rule).startsWith(lower(`${rule}/`))) &&
          (f.layer === undefined || r.layer === f.layer) &&
          (f.before === undefined || r.id < f.before),
      )
      .sort((a, b) => b.id - a.id);
    const rows = matching.slice(0, f.limit);
    if (matching.length <= f.limit) return { rows };
    return { rows, next: rows[rows.length - 1]?.id ?? 0 };
  }

  find(id: number): DecisionRecord | null {
    return this.rows.find((r) => r.id === id) ?? null;
  }

  rulesFiles(hash: string): Record<string, string> | null {
    return this.files[hash] ?? null;
  }

  changedBy(rule: string, since: string) {
    const out: Record<string, Partial<Record<GateDecision, number>>> = {};
    for (const r of this.rows) {
      const named = lower(r.rule);
      const matches =
        r.rule === rule ||
        named.endsWith(lower(`:${rule}`)) ||
        named.includes(lower(`:${rule}[`));
      if (!matches || r.at < since) continue;
      if (r.layer !== "team" && r.layer !== "agent") continue;
      const counts = out[r.agent] ?? {};
      counts[r.decision] = (counts[r.decision] ?? 0) + 1;
      out[r.agent] = counts;
    }
    return out;
  }
}
