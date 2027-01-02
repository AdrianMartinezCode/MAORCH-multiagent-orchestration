import type Database from "better-sqlite3";
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import type {
  Session,
  SessionTotals,
} from "../../../core/turn/domain/model/claude-session.ts";
import type { SessionRepository } from "../../../core/turn/ports/out/session.repository.ts";
import { now } from "./rows.ts";

/** Claude Code session ids per agent and thread (ADR 0025, 0029). */
export class SqliteSessionRepository implements SessionRepository {
  constructor(private readonly db: Database.Database) {}

  find(agent: AgentId, thread: string): Session | null {
    const row = this.db
      .prepare(
        "SELECT session_id, prompt_hash, totals_json FROM sessions WHERE agent = ? AND thread = ?",
      )
      .get(agent, thread) as
      | {
          session_id: string;
          prompt_hash: string | null;
          totals_json: string | null;
        }
      | undefined;
    if (!row) return null;
    return {
      id: row.session_id,
      promptHash: row.prompt_hash,
      ...(row.totals_json && {
        totals: JSON.parse(row.totals_json) as SessionTotals,
      }),
    };
  }

  save(agent: AgentId, thread: string, session: Session): void {
    this.db
      .prepare(
        `INSERT INTO sessions (agent, thread, session_id, prompt_hash, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (agent, thread) DO UPDATE SET session_id = excluded.session_id,
                                                   prompt_hash = excluded.prompt_hash,
                                                   updated_at = excluded.updated_at`,
      )
      .run(agent, thread, session.id, session.promptHash, now());
  }

  /** The running totals of a session (ADR 0175); a no-op when none is saved. */
  saveTotals(agent: AgentId, thread: string, totals: SessionTotals): void {
    this.db
      .prepare(
        "UPDATE sessions SET totals_json = ? WHERE agent = ? AND thread = ?",
      )
      .run(JSON.stringify(totals), agent, thread);
  }

  clear(agent: AgentId, thread: string): void {
    this.db
      .prepare("DELETE FROM sessions WHERE agent = ? AND thread = ?")
      .run(agent, thread);
  }
}
