import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { Topic } from "../../domain/model/topic.ts";
import type { ListScopeTopicsQuery } from "../../queries/list-scope-topics/list-scope-topics.query.ts";

export type ScopeTopics = {
  /** Where the scope's notes are; null for the project scope with no project. Equal folders hold the same notes. */
  folder: string | null;
  topics: Topic[];
};

export interface ListScopeTopicsPort
  extends UseCase<ListScopeTopicsQuery, ScopeTopics> {}
