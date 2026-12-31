import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { AuditEntry } from "../../domain/model/audit-entry.ts";
import type {
  GateDecision,
  GateDetail,
} from "../../domain/model/gate-result.ts";

export interface AuditLog {
  audit(entry: AuditEntry): void;
}
