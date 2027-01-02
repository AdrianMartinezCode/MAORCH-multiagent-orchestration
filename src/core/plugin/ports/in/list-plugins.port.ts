import type { UseCase } from "../../../shared/use-case.ts";
import type { PluginLoad } from "../../domain/model/plugin-manifest.ts";
import type { ListPluginsQuery } from "../../queries/list-plugins/list-plugins.query.ts";

/** The plugins whose manifest loaded, and an error per root that did not (ADR 0154). */
export interface ListPluginsPort
  extends UseCase<ListPluginsQuery, PluginLoad> {}
