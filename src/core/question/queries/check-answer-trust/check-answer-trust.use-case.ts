import type { ExternalStore } from "../../../../ports/store/external.ts";
import type { CheckAnswerTrustPort } from "../../ports/in/check-answer-trust.port.ts";
import type { CheckAnswerTrustQuery } from "./check-answer-trust.query.ts";

export class CheckAnswerTrustUseCase implements CheckAnswerTrustPort {
  constructor(private readonly externals: Pick<ExternalStore, "get">) {}

  execute({ caller }: CheckAnswerTrustQuery): boolean {
    if (!caller.startsWith("external:")) return false;
    const name = caller.slice("external:".length);
    return this.externals.get(name)?.trustsAnswers === true;
  }
}
