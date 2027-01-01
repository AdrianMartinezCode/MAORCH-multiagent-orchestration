import { expect, it } from "vitest";
import { UnclaimTurnCommand } from "../../../src/core/engine/unclaim-turn/unclaim-turn.command.ts";
import { UnclaimTurnUseCase } from "../../../src/core/engine/unclaim-turn/unclaim-turn.use-case.ts";
import type { StoredMessage } from "../../../src/core/message/domain/model/message.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { aMessage } from "../fakes/a-message.ts";

const unclaim = (stored: StoredMessage | null) => {
  const log: unknown[][] = [];
  const unitOfWork: UnitOfWork = {
    run: (work) => {
      log.push(["begin"]);
      const result = work();
      log.push(["end"]);
      return result;
    },
  };
  const queue = {
    get: (id: string) => {
      log.push(["get", id]);
      return stored;
    },
    unclaim: (id: string) => {
      log.push(["unclaim", id]);
    },
  };
  new UnclaimTurnUseCase(unitOfWork, queue).execute(
    new UnclaimTurnCommand("m1"),
  );
  return log;
};

it("unclaims a claimed message, checked and written in one unit of work", () => {
  expect(unclaim(aMessage({ status: "claimed" }))).toStrictEqual([
    ["begin"],
    ["get", "m1"],
    ["unclaim", "m1"],
    ["end"],
  ]);
});

it.each([
  ["cancelled meanwhile", aMessage({ status: "failed" })],
  ["gone", null],
])("leaves a message %s as it is", (_what, stored) => {
  expect(unclaim(stored)).toStrictEqual([["begin"], ["get", "m1"], ["end"]]);
});
