// `pnpm cli external trust-answers|untrust-answers <name>`: the only way to set
// the trust (ADR 0146), no route or tool does. Per name, so there is no wildcard.
import { TrustAnswersCommand } from "../../../../core/external-caller/commands/trust-answers/trust-answers.command.ts";
import type { TrustAnswersPort } from "../../../../core/external-caller/ports/in/trust-answers.port.ts";

export function trustAnswersCli(
  trustAnswers: TrustAnswersPort,
  name: string,
  on: boolean,
  out: (line: string) => void,
): void {
  if (!trustAnswers.execute(new TrustAnswersCommand(name, on))) {
    throw new Error(`no external:${name}`);
  }
  out(
    on
      ? `external:${name}'s relayed answers now reach the agent at once, without Confirm on the page`
      : `external:${name}'s relayed answers wait for Confirm on the page again`,
  );
}
