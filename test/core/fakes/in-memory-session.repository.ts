import type { SessionInfo } from "../../../src/core/turn/domain/model/agent-activity.ts";
import type {
  Session,
  SessionTotals,
} from "../../../src/core/turn/domain/model/claude-session.ts";
import type { SessionRepository } from "../../../src/core/turn/ports/out/session.repository.ts";

type Row = {
  agent: string;
  thread: string;
  session: Session;
  updatedAt: string;
};

const key = (agent: string, thread: string) => JSON.stringify([agent, thread]);

/** Behaves as the SQLite one: see test/turn-repositories.contract.test.ts. */
export class InMemorySessionRepository implements SessionRepository {
  private readonly rows = new Map<string, Row>();

  find(agent: string, thread: string): Session | null {
    const row = this.rows.get(key(agent, thread));
    return row ? structuredClone(row.session) : null;
  }

  save(agent: string, thread: string, session: Session): void {
    const totals = this.rows.get(key(agent, thread))?.session.totals;
    this.rows.set(key(agent, thread), {
      agent,
      thread,
      session: {
        id: session.id,
        promptHash: session.promptHash,
        ...(totals && { totals }),
      },
      updatedAt: new Date().toISOString(),
    });
  }

  saveTotals(agent: string, thread: string, totals: SessionTotals): void {
    const row = this.rows.get(key(agent, thread));
    if (row) row.session = { ...row.session, totals: structuredClone(totals) };
  }

  clear(agent: string, thread: string): void {
    this.rows.delete(key(agent, thread));
  }

  /** The agent's sessions, newest first; for the reader fake. */
  list(agent: string): SessionInfo[] {
    return [...this.rows.values()]
      .filter((r) => r.agent === agent)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((r) => ({
        thread: r.thread,
        sessionId: r.session.id,
        promptHash: r.session.promptHash,
        updatedAt: r.updatedAt,
      }));
  }
}
