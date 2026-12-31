import type { UseCase } from "../../../shared/use-case.ts";
import type { AgentSpec } from "../../domain/model/agent-spec.ts";
import type { ListAgentSpecsQuery } from "../../queries/list-agent-specs/list-agent-specs.query.ts";

/** Every agent spec that loads. */
export interface ListAgentSpecsPort
  extends UseCase<ListAgentSpecsQuery, AgentSpec[]> {}
