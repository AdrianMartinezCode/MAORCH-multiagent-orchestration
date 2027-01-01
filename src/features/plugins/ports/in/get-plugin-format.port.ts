import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { PluginFormat } from "../../domain/model/format.ts";
import type { GetPluginFormatQuery } from "../../queries/get-plugin-format/get-plugin-format.query.ts";

export interface GetPluginFormatPort
  extends UseCase<GetPluginFormatQuery, PluginFormat> {}
