import type { UseCase } from "../../../shared/use-case.ts";
import type { Target } from "../../domain/model/team-address.ts";
import type { ResolveAddressQuery } from "../../queries/resolve-address/resolve-address.query.ts";

/**
 * `team:<id>` becomes that team's lead; any other string is returned as the
 * agent id, unchecked. Throws UnknownTeamError.
 */
export interface ResolveAddressPort
  extends UseCase<ResolveAddressQuery, Target> {}
