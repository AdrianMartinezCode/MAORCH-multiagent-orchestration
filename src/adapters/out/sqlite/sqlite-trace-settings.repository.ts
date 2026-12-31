// The one setting that says which decisions keep a trace (ADR 0153).

import type Database from "better-sqlite3";
import { TraceSettings } from "../../../core/gate/domain/model/trace-settings.ts";
import type { TraceSettingsRepository } from "../../../core/gate/ports/out/trace-settings.repository.ts";
import { now } from "./rows.ts";

const KEY = "gate-traces";

export class SqliteTraceSettingsRepository implements TraceSettingsRepository {
  constructor(private readonly db: Database.Database) {}

  get(): TraceSettings {
    try {
      const row = this.db
        .prepare("SELECT value_json FROM settings WHERE key = ?")
        .get(KEY) as { value_json: string } | undefined;
      return row
        ? TraceSettings.parse(JSON.parse(row.value_json))
        : TraceSettings.default;
    } catch (err) {
      // Evidence settings never stop a decision: fall back to the default.
      process.stderr.write(`gate: trace_error: settings: ${String(err)}\n`);
      return TraceSettings.default;
    }
  }

  put(settings: TraceSettings): void {
    const valid = TraceSettings.parse(settings);
    this.db
      .prepare(
        `INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run(KEY, JSON.stringify(valid), now());
  }
}
