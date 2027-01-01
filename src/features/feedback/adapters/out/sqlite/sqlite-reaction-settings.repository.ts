// The reactions setting in the `settings` table (ADR 0172), as the gate's trace
// setting is.
import type Database from "better-sqlite3";
import { now } from "../../../../../adapters/out/sqlite/rows.ts";
import type { ReactionSettings } from "../../../domain/model/feedback-values.ts";
import {
  DEFAULT_REACTION_SETTINGS,
  parseReactionSettings,
} from "../../../domain/model/feedback-values.ts";
import type { ReactionSettingsRepository } from "../../../ports/out/reaction-settings.repository.ts";

const SETTINGS_KEY = "feedback.reactions";

export class SqliteReactionSettingsRepository
  implements ReactionSettingsRepository
{
  constructor(private readonly db: Database.Database) {}

  get(): ReactionSettings {
    try {
      const row = this.db
        .prepare("SELECT value_json FROM settings WHERE key = ?")
        .get(SETTINGS_KEY) as { value_json: string } | undefined;
      return row
        ? parseReactionSettings(JSON.parse(row.value_json))
        : DEFAULT_REACTION_SETTINGS;
    } catch (err) {
      // A bad value must not turn reading on: fall back to the default (off).
      process.stderr.write(
        `feedback: reaction_error: settings: ${String(err)}\n`,
      );
      return DEFAULT_REACTION_SETTINGS;
    }
  }

  put(settings: ReactionSettings): void {
    const valid = parseReactionSettings(settings);
    this.db
      .prepare(
        `INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run(SETTINGS_KEY, JSON.stringify(valid), now());
  }
}
