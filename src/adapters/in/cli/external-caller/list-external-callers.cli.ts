// `pnpm cli external list` (ADR 0066).
import type { ListExternalCallersPort } from "../../../../core/external-caller/ports/in/list-external-callers.port.ts";
import { ListExternalCallersQuery } from "../../../../core/external-caller/queries/list-external-callers/list-external-callers.query.ts";

export function listExternalCallersCli(
  listCallers: ListExternalCallersPort,
  out: (line: string) => void,
): void {
  const all = listCallers.execute(new ListExternalCallersQuery());
  if (all.length === 0) out("no outside callers");
  for (const e of all) {
    const grant = e.canApprove ? "  can approve" : "";
    const trust = e.trustsAnswers ? "  trusts answers" : "";
    out(
      `external:${e.name}  added ${e.createdAt}  last seen ${e.lastSeenAt ?? "never"}${grant}${trust}`,
    );
  }
}
