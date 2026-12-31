import type { UseCase } from "../../../shared/use-case.ts";
import type { NameKind } from "../../domain/model/model-name.ts";
import type { FindModelKindQuery } from "../../queries/find-model-kind/find-model-kind.query.ts";

/** What a configured name is; undefined for an unknown one. */
export interface FindModelKindPort
  extends UseCase<FindModelKindQuery, NameKind | undefined> {}
