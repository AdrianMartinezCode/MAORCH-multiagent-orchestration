import type { UseCase } from "../../shared/use-case.ts";
import type { ToolSpec } from "../../turn/domain/model/tool-call.ts";
import type { ListTurnToolsQuery } from "./list-turn-tools.query.ts";

/** The tools one turn lists, capabilities apart. */
export interface ListTurnToolsPort
  extends UseCase<ListTurnToolsQuery, ToolSpec[]> {}
