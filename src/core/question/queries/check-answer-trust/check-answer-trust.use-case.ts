import type { FindExternalCallerPort } from "../../../external-caller/ports/in/find-external-caller.port.ts";
import { FindExternalCallerQuery } from "../../../external-caller/queries/find-external-caller/find-external-caller.query.ts";
import { externalName } from "../../../shared/external-name.ts";
import type { CheckAnswerTrustPort } from "../../ports/in/check-answer-trust.port.ts";
import type { CheckAnswerTrustQuery } from "./check-answer-trust.query.ts";

export class CheckAnswerTrustUseCase implements CheckAnswerTrustPort {
  constructor(private readonly findExternalCaller: FindExternalCallerPort) {}

  execute({ caller }: CheckAnswerTrustQuery): boolean {
    const name = externalName(caller);
    if (name === null) return false;
    const found = this.findExternalCaller.execute(
      new FindExternalCallerQuery(name),
    );
    return found?.trustsAnswers === true;
  }
}
