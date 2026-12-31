import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { CountQueuedMessagesQuery } from "../../queries/count-queued-messages/count-queued-messages.query.ts";

/** Queued messages per receiver; receivers with none are absent. */
export interface CountQueuedMessagesPort
  extends UseCase<CountQueuedMessagesQuery, Record<AgentId, number>> {}
