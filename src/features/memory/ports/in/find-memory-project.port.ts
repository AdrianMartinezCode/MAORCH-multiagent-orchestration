import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { FindMemoryProjectQuery } from "../../queries/find-memory-project/find-memory-project.query.ts";

/** The project a workspace's notes are kept under, or null when none is. */
export type MemoryProject = { readonly repo: string; readonly key: string };

export interface FindMemoryProjectPort
  extends UseCase<FindMemoryProjectQuery, MemoryProject | null> {}
