import type { UseCase } from "../../../shared/use-case.ts";
import type { AgentListing } from "../../domain/model/agent-listing.ts";
import type { ListAgentListingsQuery } from "../../queries/list-agent-listings/list-agent-listings.query.ts";

/** Every agent folder, broken ones included, in the repository's order. */
export interface ListAgentListingsPort
  extends UseCase<ListAgentListingsQuery, AgentListing[]> {}
