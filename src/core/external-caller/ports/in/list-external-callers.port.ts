import type { UseCase } from "../../../shared/use-case.ts";
import type { ExternalCaller } from "../../domain/model/external-caller.ts";
import type { ListExternalCallersQuery } from "../../queries/list-external-callers/list-external-callers.query.ts";

/** Every caller, by name. */
export interface ListExternalCallersPort
  extends UseCase<ListExternalCallersQuery, ExternalCaller[]> {}
