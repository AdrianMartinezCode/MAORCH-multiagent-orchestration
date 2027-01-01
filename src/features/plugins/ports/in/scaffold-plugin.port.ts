import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { Scaffold } from "../../domain/model/scaffold.ts";
import type { ScaffoldPluginQuery } from "../../queries/scaffold-plugin/scaffold-plugin.query.ts";

export interface ScaffoldPluginPort
  extends UseCase<ScaffoldPluginQuery, Scaffold> {}
