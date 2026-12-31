import type Database from "better-sqlite3";
import { SUBAGENT_TOOLS } from "../../../core/turn/domain/model/subagent.ts";
import type { TurnRecord } from "../../../core/turn/domain/model/turn.ts";
import type { TurnStep } from "../../../core/turn/domain/model/turn-step.ts";
import type { TurnRepository } from "../../../core/turn/ports/out/turn.repository.ts";
import { now } from "./rows.ts";

export class SqliteTurnRepository implements TurnRepository {
  constructor(private readonly db: Database.Database) {}

  /** The steps before the turn, both in the caller's transaction. */
  save(turn: TurnRecord, steps: TurnStep[]): void {
    const insert = this.db.prepare(
      "INSERT INTO turn_steps (message_id, seq, kind, data_json) VALUES (?, ?, ?, ?)",
    );
    steps.forEach((step, seq) => {
      const { kind, ...data } = step;
      insert.run(turn.messageId, seq, kind, JSON.stringify(data));
    });
    this.db
      .prepare(
        `INSERT OR REPLACE INTO turns (message_id, agent, output_text, tool_calls_json, created_at, metrics_json)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        turn.messageId,
        turn.agent,
        turn.outputText,
        JSON.stringify(turn.toolCalls),
        now(),
        turn.metrics ? JSON.stringify(turn.metrics) : null,
      );
  }

  steps(messageId: string): TurnStep[] {
    const rows = this.db
      .prepare(
        "SELECT kind, data_json FROM turn_steps WHERE message_id = ? ORDER BY seq",
      )
      .all(messageId) as { kind: TurnStep["kind"]; data_json: string }[];
    return rows.map((r) => ({ kind: r.kind, ...JSON.parse(r.data_json) }));
  }

  subagentSteps(messageId: string): TurnStep[] {
    const marks = SUBAGENT_TOOLS.map(() => "?").join(", ");
    const rows = this.db
      .prepare(
        `SELECT kind, data_json FROM turn_steps WHERE message_id = ? AND (
           (kind = 'tool_call' AND json_extract(data_json, '$.name') IN (${marks}))
           OR json_extract(data_json, '$.parent') IS NOT NULL
         ) ORDER BY seq`,
      )
      .all(messageId, ...SUBAGENT_TOOLS) as {
      kind: TurnStep["kind"];
      data_json: string;
    }[];
    return rows.map((r) => ({ kind: r.kind, ...JSON.parse(r.data_json) }));
  }
}
