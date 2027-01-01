import type { PluginRoot } from "../../../../core/plugin/domain/model/plugin-root.ts";
import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ListLoadableRootsQuery } from "../../queries/list-loadable-roots/list-loadable-roots.query.ts";

export interface ListLoadableRootsPort
  extends UseCase<ListLoadableRootsQuery, PluginRoot[]> {}
