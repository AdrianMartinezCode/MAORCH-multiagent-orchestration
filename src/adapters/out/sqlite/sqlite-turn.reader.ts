import type Database from "better-sqlite3";
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import type { AgentActivity } from "../../../core/turn/domain/model/agent-activity.ts";
import type { TurnMetrics } from "../../../core/turn/domain/model/turn-metrics.ts";
import type { TurnStep } from "../../../core/turn/domain/model/turn-step.ts";
import type { TurnReader } from "../../../core/turn/ports/out/turn.reader.ts";
import type { TurnRepository } from "../../../core/turn/ports/out/turn.repository.ts";
import {
  type AuditRow,
  type MessageRow,
  toAuditEntry,
  toStored,
} from "./rows.ts";

export class SqliteTurnReader implements TurnReader {
  constructor(
    private readonly db: Database.Database,
    private readonly turns: Pick<TurnRepository, "steps">,
  ) {}

  activity(agent: AgentId, turnLimit = 20): AgentActivity {
    return agentActivity(this.db, agent, turnLimit);
  }

  lastAnswer(thread: string, agent: AgentId): string | undefined {
    const turn = this.db
      .prepare(
        `SELECT t.output_text FROM turns t JOIN messages m ON m.id = t.message_id
         WHERE m.thread = ? AND t.agent = ? ORDER BY t.created_at DESC, m.seq DESC LIMIT 1`,
      )
      .get(thread, agent) as { output_text: string } | undefined;
    return turn?.output_text;
  }

  turnSteps(agent: AgentId, messageId: string): TurnStep[] | undefined {
    const turn = this.db
      .prepare("SELECT 1 FROM turns WHERE message_id = ? AND agent = ?")
      .get(messageId, agent);
    return turn ? this.turns.steps(messageId) : undefined;
  }
}

function agentActivity(
  db: Database.Database,
  agent: AgentId,
  turnLimit: number,
): AgentActivity {
  const sessions = (
    db
      .prepare(
        "SELECT thread, session_id, prompt_hash, updated_at FROM sessions WHERE agent = ? ORDER BY updated_at DESC",
      )
      .all(agent) as {
      thread: string;
      session_id: string;
      prompt_hash: string | null;
      updated_at: string;
    }[]
  ).map((r) => ({
    thread: r.thread,
    sessionId: r.session_id,
    promptHash: r.prompt_hash,
    updatedAt: r.updated_at,
  }));

  const pending = (
    db
      .prepare(
        "SELECT * FROM messages WHERE to_agent = ? AND status IN ('queued', 'claimed') ORDER BY seq",
      )
      .all(agent) as MessageRow[]
  ).map(toStored);

  const auditFor = db.prepare(
    "SELECT * FROM audit WHERE message_id = ? ORDER BY seq",
  );
  const countSteps = db.prepare(
    "SELECT COUNT(*) AS n FROM turn_steps WHERE message_id = ?",
  );
  const turns = (
    db
      .prepare(
        `SELECT t.message_id, t.output_text, t.created_at, t.metrics_json, m.thread, m.from_agent, m.body
         FROM turns t JOIN messages m ON m.id = t.message_id
         WHERE t.agent = ? ORDER BY t.created_at DESC, m.seq DESC LIMIT ?`,
      )
      .all(agent, turnLimit) as {
      message_id: string;
      output_text: string;
      created_at: string;
      metrics_json: string | null;
      thread: string;
      from_agent: string;
      body: string;
    }[]
  ).map((r) => ({
    messageId: r.message_id,
    thread: r.thread,
    from: r.from_agent,
    trigger: r.body,
    output: r.output_text,
    at: r.created_at,
    stepCount: (countSteps.get(r.message_id) as { n: number }).n,
    audit: (auditFor.all(r.message_id) as AuditRow[]).map(toAuditEntry),
    ...(r.metrics_json && {
      metrics: JSON.parse(r.metrics_json) as TurnMetrics,
    }),
  }));

  return { sessions, pending, turns };
}
