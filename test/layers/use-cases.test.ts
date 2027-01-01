// A use case and its test, and the use cases of the engine.
import { expect, it } from "vitest";
import { findViolations, missingTests } from "./rules.ts";
import { COMMAND, DEMO, importing, TASK, USE_CASE } from "./samples.ts";

it("a use case of the engine is a folder with its command and its port", () => {
  const folder = "src/core/engine/end-turn";
  const port = `${folder}/end-turn.port.ts`;
  const command = `${folder}/end-turn.command.ts`;
  const useCase = `${folder}/end-turn.use-case.ts`;
  const route = "src/adapters/in/http/turn/end-turn.route.ts";
  const files = {
    [port]:
      "export interface EndTurnPort extends UseCase<EndTurnCommand, void> {}",
    [command]: "export class EndTurnCommand {}",
    [useCase]: "export class EndTurnUseCase implements EndTurnPort {}",
    [route]: importing(route, [port, command, useCase]),
    "src/core/engine/other/end-turn.command.ts":
      "export class EndTurnCommand {}",
  };
  expect(findViolations(files)).toEqual([
    "folder: src/core/engine/other/end-turn.command.ts -> other",
    `import: ${route} -> ${useCase}`,
  ]);
  expect(missingTests(files, [])).toEqual([
    `untested: ${useCase} -> test/core/engine/end-turn.test.ts`,
  ]);
});

it("a use case without a test is reported", () => {
  const query = `${TASK}/queries/find-task/find-task.use-case.ts`;
  const files = { [USE_CASE]: "", [query]: "", [COMMAND]: "" };
  expect(missingTests(files, [])).toEqual([
    `untested: ${USE_CASE} -> test/core/task/create-task.test.ts`,
    `untested: ${query} -> test/core/task/find-task.test.ts`,
  ]);
});

it("a use case with a test under its entity is not reported", () => {
  const tests = ["test/core/task/create-task.test.ts"];
  expect(missingTests({ [USE_CASE]: "" }, tests)).toEqual([]);
});

it("a test in another entity's folder does not count", () => {
  const tests = ["test/core/gate/create-task.test.ts"];
  expect(missingTests({ [USE_CASE]: "" }, tests)).toEqual([
    `untested: ${USE_CASE} -> test/core/task/create-task.test.ts`,
  ]);
});

it("a feature's use case is tested under the feature's id", () => {
  const file = `${DEMO}/commands/run-demo/run-demo.use-case.ts`;
  expect(missingTests({ [file]: "" }, [])).toEqual([
    `untested: ${file} -> test/core/demo/run-demo.test.ts`,
  ]);
  const tests = ["test/core/demo/run-demo.test.ts"];
  expect(missingTests({ [file]: "" }, tests)).toEqual([]);
});
