import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { GetMemorySectionQuery } from "../../queries/get-memory-section/get-memory-section.query.ts";

/** The `## Memory` section of an agent's context, or "" when there is none. */
export interface GetMemorySectionPort
  extends UseCase<GetMemorySectionQuery, string> {}
