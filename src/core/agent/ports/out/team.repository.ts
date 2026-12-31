import type { TeamLoad } from "../../domain/model/team.ts";

/** The teams of the project and of its plugins, read fresh on every call (ADR 0096). */
export interface TeamRepository {
  /** The `teams/` folder, to tell which load error belongs to which team. */
  readonly dir: string;
  /** Every team that loads, and the errors of those that do not (ADR 0096). */
  all(): TeamLoad;
}
