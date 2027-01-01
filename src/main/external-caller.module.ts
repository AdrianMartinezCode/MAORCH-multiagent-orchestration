// The outside caller's use cases (ADR 0206), built by hand over one store.

import type { Transactional } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { AddExternalCallerUseCase } from "../core/external-caller/commands/add-external-caller/add-external-caller.use-case.ts";
import { AuthenticateExternalCallerUseCase } from "../core/external-caller/commands/authenticate-external-caller/authenticate-external-caller.use-case.ts";
import { GrantApprovalsUseCase } from "../core/external-caller/commands/grant-approvals/grant-approvals.use-case.ts";
import { RemoveExternalCallerUseCase } from "../core/external-caller/commands/remove-external-caller/remove-external-caller.use-case.ts";
import { TrustAnswersUseCase } from "../core/external-caller/commands/trust-answers/trust-answers.use-case.ts";
import type { AddExternalCallerPort } from "../core/external-caller/ports/in/add-external-caller.port.ts";
import type { AuthenticateExternalCallerPort } from "../core/external-caller/ports/in/authenticate-external-caller.port.ts";
import type { FindExternalCallerPort } from "../core/external-caller/ports/in/find-external-caller.port.ts";
import type { GrantApprovalsPort } from "../core/external-caller/ports/in/grant-approvals.port.ts";
import type { ListExternalCallersPort } from "../core/external-caller/ports/in/list-external-callers.port.ts";
import type { RemoveExternalCallerPort } from "../core/external-caller/ports/in/remove-external-caller.port.ts";
import type { TrustAnswersPort } from "../core/external-caller/ports/in/trust-answers.port.ts";
import type { ExternalCallerRepository } from "../core/external-caller/ports/out/external-caller.repository.ts";
import { FindExternalCallerUseCase } from "../core/external-caller/queries/find-external-caller/find-external-caller.use-case.ts";
import { ListExternalCallersUseCase } from "../core/external-caller/queries/list-external-callers/list-external-callers.use-case.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";

export type ExternalCallerModule = {
  add: AddExternalCallerPort;
  remove: RemoveExternalCallerPort;
  /** For the CLI only, as `trustAnswers` (ADR 0093, 0146). */
  grantApprovals: GrantApprovalsPort;
  trustAnswers: TrustAnswersPort;
  authenticate: AuthenticateExternalCallerPort;
  list: ListExternalCallersPort;
  find: FindExternalCallerPort;
};

export function externalCallerModule({
  store,
  clock,
  ids,
}: {
  store: { externals: ExternalCallerRepository } & Transactional;
  clock: Clock;
  ids: IdGenerator;
}): ExternalCallerModule {
  const { externals } = store;
  const unitOfWork = new SqliteUnitOfWork(store);
  return {
    add: new AddExternalCallerUseCase(externals, ids, clock),
    remove: new RemoveExternalCallerUseCase(externals),
    grantApprovals: new GrantApprovalsUseCase(externals, unitOfWork),
    trustAnswers: new TrustAnswersUseCase(externals, unitOfWork),
    authenticate: new AuthenticateExternalCallerUseCase(
      externals,
      unitOfWork,
      clock,
    ),
    list: new ListExternalCallersUseCase(externals),
    find: new FindExternalCallerUseCase(externals),
  };
}
