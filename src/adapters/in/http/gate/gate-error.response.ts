// The gate's error answers: unlike the other entities' `{ error: message }`,
// `error` names the kind and `message` says what.
import { HTTPException } from "hono/http-exception";
import { ActionInputError } from "../../../../core/gate/domain/errors/action-input.error.ts";
import { DecisionNotFoundError } from "../../../../core/gate/domain/errors/decision-not-found.error.ts";
import { DecisionWithoutActionError } from "../../../../core/gate/domain/errors/decision-without-action.error.ts";
import { InvalidTraceSettingsError } from "../../../../core/gate/domain/errors/invalid-trace-settings.error.ts";
import { MatrixTooLargeError } from "../../../../core/gate/domain/errors/matrix-too-large.error.ts";
import { RulesLoadError } from "../../../../core/gate/domain/errors/rules-load.error.ts";
import { UnknownGateAgentError } from "../../../../core/gate/domain/errors/unknown-gate-agent.error.ts";

export type GateErrorResponse = {
  status: 400 | 404 | 409 | 503;
  body: { error: string; message?: string; column?: number };
};

const named = (
  status: GateErrorResponse["status"],
  error: string,
  e: Error,
): GateErrorResponse => ({ status, body: { error, message: e.message } });

/** The answer of one of the gate's errors, or null for any other. */
export function gateErrorResponse(e: Error): GateErrorResponse | null {
  if (e instanceof ActionInputError) return { status: 400, body: e.body };
  if (e instanceof MatrixTooLargeError) return named(400, "too_large", e);
  if (e instanceof UnknownGateAgentError) {
    return named(404, "unknown_agent", e);
  }
  if (e instanceof RulesLoadError) return named(503, "rules_error", e);
  if (e instanceof DecisionWithoutActionError) {
    return named(409, "no_action", e);
  }
  if (e instanceof InvalidTraceSettingsError) return named(400, "settings", e);
  if (e instanceof DecisionNotFoundError) {
    return { status: 404, body: { error: "not_found" } };
  }
  return null;
}

const thrown = ({ status, body }: GateErrorResponse) =>
  new HTTPException(status, { res: Response.json(body, { status }) });

/** A body of the wrong shape; a request's `parse` throws it. */
export const wrongGateBody = (message: string) =>
  thrown({ status: 400, body: { error: "body", message } });

/** For an id that is not a number, so it names no decision. */
export const noSuchDecision = () =>
  thrown({ status: 404, body: { error: "not_found" } });
