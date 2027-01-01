import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { MemoryView } from "../../domain/model/agent-memory.ts";
import type { GetAgentMemoryQuery } from "../../queries/get-agent-memory/get-agent-memory.query.ts";

export interface GetAgentMemoryPort
  extends UseCase<GetAgentMemoryQuery, MemoryView> {}
