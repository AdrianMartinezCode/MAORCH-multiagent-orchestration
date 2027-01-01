import type { UseCase } from "../../../shared/use-case.ts";
import type { AgentListing } from "../../domain/model/agent-listing.ts";
import type { FindAgentListingQuery } from "../../queries/find-agent-listing/find-agent-listing.query.ts";

/** One agent folder, or null when there is none. Loads no other agent. */
export interface FindAgentListingPort
  extends UseCase<FindAgentListingQuery, AgentListing | null> {}
