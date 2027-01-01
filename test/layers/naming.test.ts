// What a file is called (naming.ts, suffixes.ts).
import { expect, it } from "vitest";
import { findViolations } from "./rules.ts";
import {
  COMMAND,
  DEMO,
  expectNames,
  GATE,
  IN,
  MODEL,
  OUT,
  SHARED,
  TASK,
  UC,
  USE_CASE,
} from "./samples.ts";

it("a suffix must be known and sit in its folder", () => {
  // [file, its export, the refused suffix or "" when the file is fine]
  expectNames("suffix", [
    ["src/core/shared/a.thing.ts", "", "thing"],
    ["src/core/shared/a.port.ts", "interface APort", "port"],
    ["src/core/shared/a.request.ts", "class ARequest", "request"],
    ["src/core/shared/a.mapper.ts", "", "mapper"],
    ["src/core/shared/a.process.ts", "class AProcess", "process"],
    [
      "src/core/shared/a.domain-service.ts",
      "class ADomainService",
      "domain-service",
    ],
    ["src/core/shared/a.module.ts", "const aModule = 1", "module"],
    ["src/core/engine/a.error.ts", "class AError", "error"],
    ["src/core/engine/a.route.ts", "", "route"],
    ["src/core/engine/a.routes.ts", "", "routes"],
    ["src/core/engine/a.use-case.ts", "class AUseCase", "use-case"],
    [
      `${TASK}/queries/create-task/create-task.command.ts`,
      "class CreateTaskCommand",
      "command",
    ],
    [
      `${TASK}/commands/find-task/find-task.query.ts`,
      "class FindTaskQuery",
      "query",
    ],
    [
      `${TASK}/queries/find-task/task.repository.ts`,
      "interface TaskRepository",
      "repository",
    ],
    ["src/adapters/out/sqlite/b.response.ts", "type BResponse = 1", "response"],
    ["src/core/shared/b.error.ts", "class BError", ""],
    ["src/core/shared/b.clock.ts", "interface BClock", ""],
    ["src/core/engine/b.process.ts", "class BProcess", ""],
    ["src/core/shared/c.registry.ts", "class CRegistry", "registry"],
    ["src/core/engine/c.registry.ts", "class CRegistry", ""],
    ["src/core/engine/b.gateway.ts", "interface BGateway", ""],
    [`${TASK}/domain/model/a.domain-service.ts`, "class ADomainService", ""],
    ["src/adapters/out/sqlite/a.repository.ts", "class ARepository", ""],
    ["src/adapters/out/sqlite/a.mapper.ts", "", ""],
    ["src/adapters/in/http/a.route.ts", "", ""],
    ["src/adapters/in/http/a.tool.ts", "", ""],
    ["src/adapters/in/http/a/a.routes.ts", "", ""],
    ["src/adapters/in/mcp/a/a.tools.ts", "", ""],
    ["src/adapters/in/http/a.cli.ts", "", ""],
    ["src/adapters/in/http/a.request.ts", "class ARequest", ""],
    ["src/adapters/in/http/a.response.ts", "type AResponse = 1", ""],
    ["src/main/task.module.ts", "const taskModule = 1", ""],
    ["src/main/demo.module.ts", "function demoModule() {}", ""],
    ["src/adapters/in/mcp/a.args.ts", "", ""],
    ["src/core/shared/a.args.ts", "", "args"],
    ["src/core/engine/a.response.ts", "type AResponse = 1", ""],
  ]);
});

it("a folder requires its kind of file, reported instead of the suffix", () => {
  // [file, its export, what the folder needs or "" when the file is fine]
  expectNames("folder", [
    [`${TASK}/ports/in/a.ts`, "", "port"],
    [`${TASK}/ports/in/b.repository.ts`, "interface BRepository", "port"],
    [`${TASK}/ports/out/a.ts`, "", "port kind"],
    [`${TASK}/ports/out/b.port.ts`, "interface BPort", "port kind"],
    [`${TASK}/domain/errors/a.ts`, "", "error"],
    [`${TASK}/domain/model/b.error.ts`, "class BError", "no suffix"],
    [`${TASK}/domain/model/c.thing.ts`, "", "no suffix"],
    [`${UC}/close-task.command.ts`, "class CloseTaskCommand", "create-task"],
    [
      `${UC}/other.use-case.ts`,
      "class OtherUseCase implements OtherPort {}",
      "create-task",
    ],
    [
      `${TASK}/queries/find-task/list-task.query.ts`,
      "class ListTaskQuery",
      "find-task",
    ],
    [`${TASK}/ports/out/unit-of-work.ts`, "interface UnitOfWork", ""],
    [`${TASK}/ports/out/clock.ts`, "interface Clock", ""],
    [`${TASK}/domain/errors/c.error.ts`, "class CError", ""],
    [MODEL, "", ""],
    [COMMAND, "class CreateTaskCommand", ""],
  ]);
});

it("a file exports the name its basename says", () => {
  const files = {
    [USE_CASE]: "export class CreateTask implements CreateTaskPort {}",
    [OUT]: "export class Other {}",
    [`${TASK}/ports/out/unit-of-work.ts`]: "export {};",
    [`${TASK}/domain/errors/a.error.ts`]: "export type AError = string;",
    "src/main/task.module.ts": "export class TaskModule {}",
    "src/adapters/in/http/a.route.ts": "export {};",
  };
  expect(findViolations(files)).toEqual(
    [
      `naming: ${USE_CASE} -> CreateTaskUseCase`,
      `naming: ${TASK}/domain/errors/a.error.ts -> AError`,
      `naming: ${OUT} -> TaskRepository`,
      `naming: ${TASK}/ports/out/unit-of-work.ts -> UnitOfWork`,
      "naming: src/main/task.module.ts -> taskModule",
    ].sort(),
  );
});

it("banned words are reported in files, folders and exported types", () => {
  const files = {
    "src/core/shared/task-manager.ts": "",
    "src/core/shared/utils.ts": "",
    "src/core/shared/helpers/a.ts": "",
    "src/core/shared/handlers/task-handler.ts": "export class TaskHandler {}",
    "src/adapters/out/sqlite/task-store.ts": "",
    [SHARED]: [
      "export class TaskStarter {}",
      "export interface GateProcessor {}",
      "export type TaskServiceImpl = string;",
      "export interface ITaskRepository {}",
      "export class IdGenerator {}", // no I prefix
      "export class LimitsDomainService {}", // a domain service
    ].join("\n"),
  };
  expect(findViolations(files)).toEqual(
    [
      "banned: src/adapters/out/sqlite/task-store.ts -> store",
      `banned: ${SHARED} -> I prefix`,
      `banned: ${SHARED} -> impl`,
      `banned: ${SHARED} -> processor`,
      `banned: ${SHARED} -> service`,
      `banned: ${SHARED} -> starter`,
      "banned: src/core/shared/handlers/task-handler.ts -> handler",
      "banned: src/core/shared/helpers/a.ts -> helper",
      "banned: src/core/shared/task-manager.ts -> manager",
      "banned: src/core/shared/utils.ts -> util",
    ].sort(),
  );
});

it("a class in commands, queries or engine needs a kind suffix", () => {
  expectNames("suffix", [
    [`${UC}/create-task.ts`, "class CreateTask {}", "none"],
    ["src/core/engine/dispatcher.ts", "class Dispatcher {}", "none"],
    [
      `${TASK}/queries/find-task/find-task.ts`,
      "default abstract class {}",
      "none",
    ],
    [`${DEMO}/commands/run-demo/run-demo.ts`, "class RunDemo {}", "none"],
    [`${UC}/a.ts`, "function run() {}", ""],
    ["src/core/engine/b.ts", "type B = string", ""],
    [`${TASK}/queries/find-task/c.ts`, "const c = 1", ""],
  ]);
});

it("an entity folder in core is singular", () => {
  const files = {
    "src/core/tasks/domain/model/a.ts": "",
    "src/core/metrics/domain/model/a.ts": "", // the exception
    "src/core/access/domain/model/a.ts": "", // ends in ss
    "src/core/task/domain/model/a.ts": "",
  };
  expect(findViolations(files)).toEqual([
    "folder: src/core/tasks/domain/model/a.ts -> singular",
  ]);
});

it("a port in ports/out names no technology", () => {
  const sqlite = `${TASK}/ports/out/sqlite-task.repository.ts`;
  const openai = `${TASK}/ports/out/model.gateway.ts`;
  const prolog = `${GATE}/ports/out/prolog.gateway.ts`;
  const files = {
    "src/adapters/out/sqlite/a.ts": "",
    "src/adapters/out/openai/a.ts": "",
    [sqlite]: "export interface SqliteTaskRepository {}",
    [openai]:
      "export interface ModelGateway {}\nexport type OpenAiOptions = string;",
    [prolog]: "export interface PrologGateway {}",
    [OUT]: "export interface TaskRepository {}",
    // `memory` is the feature's name too.
    "src/adapters/out/memory/a.ts": "",
    "src/features/memory/ports/out/memory-change.repository.ts":
      "export interface MemoryChangeRepository {}",
    // An adapter may name its technology.
    "src/adapters/out/sqlite/sqlite-task.repository.ts":
      "export class SqliteTaskRepository {}",
  };
  expect(findViolations(files)).toEqual(
    [
      `banned: ${sqlite} -> sqlite`,
      `banned: ${openai} -> openai`,
      `banned: ${prolog} -> prolog`,
    ].sort(),
  );
});

it("a use case implements its in port", () => {
  expectNames("implements", [
    [USE_CASE, "class CreateTaskUseCase {}", "Port"],
    [
      `${TASK}/commands/drop-task/drop-task.use-case.ts`,
      "class DropTaskUseCase implements Disposable {}",
      "Port",
    ],
    [
      `${TASK}/commands/close-task/close-task.use-case.ts`,
      "class CloseTaskUseCase implements CloseTaskPort {}",
      "",
    ],
    [
      `${TASK}/queries/find-task/find-task.use-case.ts`,
      "class FindTaskUseCase\n  implements\n    FindTaskPort\n{}",
      "",
    ],
  ]);
});

it("an in port extends UseCase of a command or a query", () => {
  const port = (name: string) => `${TASK}/ports/in/${name}.port.ts`;
  expectNames("extends", [
    [IN, "interface CreateTaskPort {}", "UseCase"],
    [
      port("drop-task"),
      "interface DropTaskPort extends UseCase<string, void> {}",
      "UseCase",
    ],
    [
      port("close-task"),
      "interface CloseTaskPort extends UseCase<CloseTaskCommand, void> {}",
      "",
    ],
    [
      port("find-task"),
      "interface FindTaskPort extends UseCase<FindTaskQuery, Task> {}",
      "",
    ],
    [
      port("list-tasks"),
      "interface ListTasksPort\n  extends UseCase<\n    ListTasksQuery,\n    Task[]\n  > {}",
      "",
    ],
  ]);
});
