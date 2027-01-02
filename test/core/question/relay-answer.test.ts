import { expect, it } from "vitest";
import { ConfirmAnswerCommand } from "../../../src/core/question/commands/confirm-answer/confirm-answer.command.ts";
import { ProposeAnswerCommand } from "../../../src/core/question/commands/propose-answer/propose-answer.command.ts";
import { RelayAnswerCommand } from "../../../src/core/question/commands/relay-answer/relay-answer.command.ts";
import { RelayAnswerUseCase } from "../../../src/core/question/commands/relay-answer/relay-answer.use-case.ts";
import type { CheckAnswerTrustPort } from "../../../src/core/question/ports/in/check-answer-trust.port.ts";
import type { ConfirmAnswerPort } from "../../../src/core/question/ports/in/confirm-answer.port.ts";
import type { ProposeAnswerPort } from "../../../src/core/question/ports/in/propose-answer.port.ts";
import { CheckAnswerTrustQuery } from "../../../src/core/question/queries/check-answer-trust/check-answer-trust.query.ts";
import { aQuestion } from "../fakes/a-question.ts";

const AT = "2030-01-01T00:00:00.000Z";
const CALLER = "external:term";

const proposed = aQuestion({
  proposal: { text: "yes", answer: "yes", by: CALLER, at: AT },
});
const applied = aQuestion({ status: "answered", answer: "yes" });

function setup(trusted: boolean) {
  const calls: (
    | ProposeAnswerCommand
    | CheckAnswerTrustQuery
    | ConfirmAnswerCommand
  )[] = [];
  const propose: ProposeAnswerPort = {
    execute: (command) => {
      calls.push(command);
      return { question: proposed, taskId: "t_1" };
    },
  };
  const trust: CheckAnswerTrustPort = {
    execute: (query) => {
      calls.push(query);
      return trusted;
    },
  };
  const confirm: ConfirmAnswerPort = {
    execute: (command) => {
      calls.push(command);
      return { question: applied };
    },
  };
  const useCase = new RelayAnswerUseCase(propose, trust, confirm);
  const relay = () =>
    useCase.execute(new RelayAnswerCommand(CALLER, "q1", { text: "yes" }));
  return { calls, relay };
}

const first = [
  new ProposeAnswerCommand(CALLER, "q1", { text: "yes" }),
  new CheckAnswerTrustQuery(CALLER),
];

it("leaves an untrusted caller's answer as a proposal", () => {
  const s = setup(false);
  expect(s.relay()).toEqual({
    question: proposed,
    taskId: "t_1",
    applied: false,
  });
  expect(s.calls).toEqual(first);
});

it("confirms a trusted caller's proposal at once", () => {
  const s = setup(true);
  expect(s.relay()).toEqual({
    question: applied,
    taskId: "t_1",
    applied: true,
  });
  expect(s.calls).toEqual([
    ...first,
    new ConfirmAnswerCommand("q1", AT, "trusted"),
  ]);
});
