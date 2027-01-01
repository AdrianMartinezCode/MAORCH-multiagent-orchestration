import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { PluginView } from "../../domain/model/plugin-view.ts";
import type { ListRegisteredPluginsQuery } from "../../queries/list-registered-plugins/list-registered-plugins.query.ts";

export interface ListRegisteredPluginsPort
  extends UseCase<ListRegisteredPluginsQuery, PluginView[]> {}
