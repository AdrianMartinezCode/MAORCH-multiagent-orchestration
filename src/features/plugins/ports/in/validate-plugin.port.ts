import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { Validation } from "../../domain/model/validation.ts";
import type { ValidatePluginQuery } from "../../queries/validate-plugin/validate-plugin.query.ts";

export interface ValidatePluginPort
  extends UseCase<ValidatePluginQuery, Validation> {}
