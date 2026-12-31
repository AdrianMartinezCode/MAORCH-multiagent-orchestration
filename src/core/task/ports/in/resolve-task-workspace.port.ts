import type { UseCase } from "../../../shared/use-case.ts";
import type { ResolveTaskWorkspaceQuery } from "../../queries/resolve-task-workspace/resolve-task-workspace.query.ts";

/** The workspace a new task gets, if any. Throws when the one asked for cannot be. */
export interface ResolveTaskWorkspacePort
  extends UseCase<ResolveTaskWorkspaceQuery, { workspace?: string }> {}
