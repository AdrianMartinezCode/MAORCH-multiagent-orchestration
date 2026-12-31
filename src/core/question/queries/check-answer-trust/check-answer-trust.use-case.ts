import type { ExternalCallerRepository } from "../../../external-caller/ports/out/external-caller.repository.ts";
import { externalName } from "../../../shared/external-name.ts";
import type { CheckAnswerTrustPort } from "../../ports/in/check-answer-trust.port.ts";
import type { CheckAnswerTrustQuery } from "./check-answer-trust.query.ts";

export class CheckAnswerTrustUseCase implements CheckAnswerTrustPort {
  constructor(
    private readonly externals: Pick<ExternalCallerRepository, "get">,
  ) {}

  execute({ caller }: CheckAnswerTrustQuery): boolean {
    const name = externalName(caller);
    if (name === null) return false;
    return this.externals.get(name)?.trustsAnswers === true;
  }
}
