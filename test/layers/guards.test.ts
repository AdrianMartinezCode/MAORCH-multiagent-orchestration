// Who may import what beyond the layer table, and where an entry point sits
// (guards.ts).
import { posix } from "node:path";
import { expect, it } from "vitest";
import { applyOldNames } from "./old-names.ts";
import { findViolations } from "./rules.ts";
import { importing, TASK } from "./samples.ts";

const STORE_PORT = "src/main/store.ts";

it("an entry point in an entity folder imports no store", () => {
  const route = "src/adapters/in/http/task/a.ts";
  const tool = "src/adapters/in/mcp/task/b.ts";
  const reader = "src/adapters/in/http/task/c.ts";
  const flat = "src/adapters/in/http/x-route.ts";
  const files = {
    [route]: importing(route, [STORE_PORT]),
    [tool]: importing(tool, [STORE_PORT]),
    [reader]: importing(reader, ["src/core/shared/clock.ts"]),
    [flat]: importing(flat, [STORE_PORT]),
  };
  expect(storeViolations(files)).toEqual([
    `store: ${route} -> ${STORE_PORT}`,
    `store: ${tool} -> ${STORE_PORT}`,
  ]);
});

/** Without the `import:` line an adapter also gets for naming `main`. */
const storeViolations = (files: Record<string, string>) =>
  findViolations(files).filter((v) => !v.startsWith("import:"));

it("a store import can be listed as an old name until it is gone", () => {
  const file = "src/adapters/in/http/task/a.ts";
  const listed = { [file]: [`store: ${STORE_PORT}`] };
  const using = { [file]: importing(file, [STORE_PORT]) };
  expect(applyOldNames(storeViolations(using), listed)).toEqual([]);
  expect(applyOldNames(findViolations({ [file]: "" }), listed)).toEqual([
    `old-name-gone: ${file} -> store: ${STORE_PORT}`,
  ]);
});

it("only main and adapters/out import an adapter's repository", () => {
  const repository = "src/adapters/out/definitions/fs-agent.repository.ts";
  const from = (file: string) =>
    findViolations({ [file]: importing(file, [repository]) }).filter((v) =>
      v.startsWith("repository:"),
    );
  for (const file of [
    "src/adapters/in/cli/gate/gate.commands.ts",
    "src/features/evals/adapters/in/cli/cli.ts",
  ]) {
    expect(from(file)).toEqual([`repository: ${file} -> ${repository}`]);
  }
  expect(from("src/main/agent.module.ts")).toEqual([]);
  expect(from("src/adapters/out/definitions/agents.ts")).toEqual([]);
});

it("no mcp file answers a question as the human", () => {
  const question = "src/core/question";
  const files3 = (useCase: string) => [
    `${question}/ports/in/${useCase}.port.ts`,
    `${question}/commands/${useCase}/${useCase}.command.ts`,
    `${question}/commands/${useCase}/${useCase}.use-case.ts`,
  ];
  const refused = [
    ...files3("answer-question"),
    ...files3("confirm-answer"),
  ].sort();
  const mcp = "src/adapters/in/mcp/question/a.ts";
  const typed = "src/adapters/in/mcp/b.ts";
  const http = "src/adapters/in/http/question/a.ts";
  const files = {
    [mcp]: importing(mcp, [...refused, ...files3("relay-answer")]),
    [typed]: refused
      .map((target) => {
        const rel = posix.relative(posix.dirname(typed), target);
        return `import type { A } from "./${rel}";`;
      })
      .join("\n"),
    [http]: importing(http, refused),
  };
  // A use case import already breaks the `import` rule; not asserted here.
  const got = findViolations(files).filter(
    (line) => !(line.startsWith("import: ") && line.endsWith(".use-case.ts")),
  );
  expect(got).toEqual(
    [mcp, typed]
      .flatMap((file) =>
        refused.map((target) => `outside-answer: ${file} -> ${target}`),
      )
      .sort(),
  );
});

it("only the cli and main change who an outside caller is", () => {
  const entity = "src/core/external-caller";
  const files3 = (useCase: string) => [
    `${entity}/ports/in/${useCase}.port.ts`,
    `${entity}/commands/${useCase}/${useCase}.command.ts`,
    `${entity}/commands/${useCase}/${useCase}.use-case.ts`,
  ];
  const refused = [
    "grant-approvals",
    "trust-answers",
    "add-external-caller",
    "remove-external-caller",
  ]
    .flatMap(files3)
    .sort();
  const anyone = [
    `${entity}/ports/in/find-external-caller.port.ts`,
    `${entity}/queries/find-external-caller/find-external-caller.query.ts`,
    ...files3("authenticate-external-caller"),
  ];
  const http = "src/adapters/in/http/external-caller/a.ts";
  const mcp = "src/adapters/in/mcp/external-caller/b.ts";
  const cli = "src/adapters/in/cli/external-caller/c.ts";
  const main = "src/main/a.ts";
  const own = `${entity}/commands/grant-approvals/grant-approvals.use-case.ts`;
  const [ownPort = "", ownCommand = ""] = files3("grant-approvals");
  const others = files3("trust-answers").slice(0, 2);
  const files = {
    [http]: importing(http, [...refused, ...anyone]),
    [mcp]: importing(mcp, [...refused, ...anyone]),
    [cli]: importing(cli, refused),
    [main]: importing(main, refused),
    [own]: `${importing(own, [ownPort, ownCommand, ...others])}\nexport class GrantApprovalsUseCase implements GrantApprovalsPort {}`,
  };
  // A use case import already breaks the `import` rule; not asserted here.
  const got = findViolations(files).filter(
    (line) => !(line.startsWith("import: ") && line.endsWith(".use-case.ts")),
  );
  expect(got).toEqual(
    [
      ...[http, mcp].flatMap((file) =>
        refused.map((target) => `outside-grant: ${file} -> ${target}`),
      ),
      ...others.map((target) => `outside-grant: ${own} -> ${target}`),
    ].sort(),
  );
});

it("an entry point sits in the folder of the entity that owns it", () => {
  const http = "src/adapters/in/http";
  const mcp = "src/adapters/in/mcp";
  const cli = "src/adapters/in/cli";
  // [entry point, its owner when it sits elsewhere, "" when it is fine]
  const rows: [string, string][] = [
    [`${http}/task/list-agents.route.ts`, "agent"],
    [`${mcp}/agent/list-agents.tool.ts`, ""],
    // The use case of that name wins over the word `task`.
    [`${mcp}/agent/resolve-task-target.tool.ts`, ""],
    [`${http}/agent/stream-task.route.ts`, "task"],
    [`${http}/task/stream-task.route.ts`, ""],
    [`${http}/agent/stream-tasks.route.ts`, "task"],
    [`${http}/agent/task.routes.ts`, "task"],
    [`${mcp}/task/agent.tools.ts`, "agent"],
    [`${cli}/task/list-agents.cli.ts`, "agent"],
    [`${http}/agent/health.route.ts`, ""], // names no entity
    [`${http}/gate/agent-task.route.ts`, ""], // names two: undecided
  ];
  const request = `${http}/task/list-agents.request.ts`; // no entry point
  const files: Record<string, string> = {
    [`${TASK}/queries/list-tasks/a.ts`]: "",
    "src/core/agent/queries/list-agents/a.ts": "",
    "src/core/agent/queries/resolve-task-target/a.ts": "",
    [request]: "export class ListAgentsRequest {}",
  };
  for (const [file] of rows) files[file] = "";
  const expected = rows.flatMap(([file, owner]) =>
    owner ? [`entity: ${file} -> ${owner}`] : [],
  );
  expect(findViolations(files)).toEqual(expected.sort());
});
