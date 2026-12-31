import type { UseCase } from "../../../shared/use-case.ts";
import type { ExternalCaller } from "../../domain/model/external-caller.ts";
import type { FindExternalCallerQuery } from "../../queries/find-external-caller/find-external-caller.query.ts";

export interface FindExternalCallerPort
  extends UseCase<FindExternalCallerQuery, ExternalCaller | null> {}
