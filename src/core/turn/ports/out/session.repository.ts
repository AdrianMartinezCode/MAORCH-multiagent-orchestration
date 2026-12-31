import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type {
  Session,
  SessionTotals,
} from "../../domain/model/claude-session.ts";

export interface SessionRepository {
  /** The Claude Code session id for an agent's thread, if one was saved. */
  getSession(agent: AgentId, thread: string): Session | null;
  /** Saves the id and prompt hash; the totals are kept (they name their session). */
  saveSession(agent: AgentId, thread: string, session: Session): void;
  /** Saves the running totals of the thread's saved session. */
  saveSessionTotals(
    agent: AgentId,
    thread: string,
    totals: SessionTotals,
  ): void;
  clearSession(agent: AgentId, thread: string): void;
}
