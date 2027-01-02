import type { UseCase } from "../../../shared/use-case.ts";
import type { ClaimSubscriptionsCommand } from "../../commands/claim-subscriptions/claim-subscriptions.command.ts";
import type { ClaimResult } from "../../domain/model/subscription.ts";

/**
 * Moves what a session did through a bridge that sent no session id onto
 * that session (ADR 0124). Targets the caller may not follow are skipped.
 */
export interface ClaimSubscriptionsPort
  extends UseCase<ClaimSubscriptionsCommand, ClaimResult> {}
