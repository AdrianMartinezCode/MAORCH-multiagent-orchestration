# Patterns

One use case, "create a task", from the HTTP request to the commit. The samples come from a small version that was compiled with our `tsconfig.json` and tested with fakes; it leaves out the budget, the workspace and the duplicate check of the real one.

## Use case

One interface for all of them:

```ts
// core/shared/use-case.ts
/** The one contract of every command and query. `Output` is a Promise when the work waits. */
export interface UseCase<Input, Output> {
  execute(input: Input): Output;
}
```

- The input is always **one** object: a `Command` if it changes something (an audit row counts), a `Query` if it only reads.
- A use case throws a `DomainError` when it refuses. It never returns an error value.
- `Output` is a `Promise` only when the work waits for something.
- The in port gives this shape a name, so others depend on it and not on the class:

```ts
// core/task/ports/in/create-task.port.ts
export interface CreateTaskPort
  extends UseCase<CreateTaskCommand, Promise<Task>> {}
```

The implementation reads as the list of steps:

```ts
// core/task/commands/create-task/create-task.use-case.ts
export class CreateTaskUseCase implements CreateTaskPort {
  constructor(
    private readonly findAgent: FindAgentPort,
    private readonly authorizeAction: AuthorizeActionPort,
    private readonly postMessage: PostMessagePort,
    private readonly tasks: TaskRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: EventPublisher,
    private readonly ids: IdGenerator,
  ) {}

  async execute({ caller, agent, input }: CreateTaskCommand): Promise<Task> {
    const { id: to } = this.findAgent.execute(new FindAgentQuery(agent));
    const task = Task.create({
      id: this.ids.taskId(),
      agent: to,
      requestedBy: caller,
      input,
    });

    await this.authorizeAction.execute(
      new AuthorizeActionCommand(caller, { kind: "create_task", agent: to, input }),
    );

    const message = this.unitOfWork.run(() => {
      this.tasks.add(task);
      return this.postMessage.execute(
        new PostMessageCommand(Task.threadOf(task), caller, to, input),
      );
    });
    this.events.publish({ type: "message_queued", message });
    return task;
  }
}
```

### Common behaviour: wrap, do not inherit

There is no `BaseUseCase` class. Because every use case has the same `execute`, something common to all of them (timing, logging) is one wrapper that implements `UseCase` and calls the next one, added in `main`. A base class would tie each use case to a fixed order of steps and hide them from the reader.

`DomainError` is the exception: it is a base class, because the edge needs one type to catch.

## Calling another entity

Through its in port, with its command or query. Authorizing an action and finding an agent are use cases like any other:

```ts
// core/gate/ports/in/authorize-action.port.ts
/** Decides and writes the audit row. Throws ActionDeniedError unless allowed. */
export interface AuthorizeActionPort
  extends UseCase<AuthorizeActionCommand, Promise<void>> {}
```

```ts
// core/agent/ports/in/find-agent.port.ts
/** Throws AgentNotFoundError. */
export interface FindAgentPort extends UseCase<FindAgentQuery, Agent> {}
```

The tool calls an agent makes during a turn still go through the tool-call chain in `engine/`: they need the full decision (allow, deny, ask, a spent grant), not only yes or an error.

## Transactions and events

1. Everything that can wait or refuse comes first: finding, creating, authorizing.
2. All writes go in one `unitOfWork.run()`, which is **synchronous**: SQLite's transaction cannot span an `await`. A use case called inside it must be synchronous too.
3. State read before an `await` is read again inside the unit of work if the decision depends on it.
4. Events are published after the commit, never inside it ([ADR 0017](../decisions/0017-live-events.md)).

## Entities

A `readonly` type, plus an object of the same name with its functions. It stays plain data, so SQLite rows and JSON need no conversion, and new ones are made only with `create`, which checks the rules. The type system does not stop someone writing the object by hand, so review does:

```ts
// core/task/domain/model/task.ts
export type Task = {
  readonly id: string;
  readonly agent: string;
  readonly requestedBy: Caller;
  readonly input: string;
  readonly state: "submitted" | "working" | "completed";
};

export const Task = {
  /** Makes every new task, so the rules are checked in one place. */
  create(fields: Omit<Task, "state">): Task {
    if (!fields.input.trim()) throw new InvalidTaskError("input is empty");
    return { ...fields, state: "submitted" };
  },
  threadOf: (task: Task) => `task:${task.id}`,
};
```

The companion object holds the rules that need one entity and nothing else (`Task.isFinal`). A rule over several loaded things, such as a task and its children, is a plain exported function in a file named after its subject (`task-budget.ts`: `budgetLeft(parent, children)`). Neither ever receives a repository: the caller reads first and passes the data.

## Validation: two places, two questions

| Where | Question | With |
| --- | --- | --- |
| Request, in the adapter | Is the **shape** right? Types, required fields, formats | zod |
| Entity, in the domain | Does it make **sense**? Business rules | `create()`, throwing a `DomainError` |

The core does not import zod. A rule stays in the domain even if zod could express it, because MCP, the CLI and other use cases do not pass through the HTTP request.

A request is a class with a static factory, `parse`. Its constructor is private, so a `CreateTaskRequest` that exists is valid:

```ts
// adapters/in/http/task/create-task.request.ts
const schema = z.object({
  agent: z.string().min(1),
  input: z.string(),
});

export class CreateTaskRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): CreateTaskRequest {
    return new CreateTaskRequest(schema.parse(body));
  }

  toCommand(caller: Caller): CreateTaskCommand {
    return new CreateTaskCommand(caller, this.data.agent, this.data.input);
  }
}
```

When clients already know a 400's text, `parse` keeps it: it uses `safeParse` and throws `wrongShape(text)` from `error.mapper.ts`. The contract golden records those texts.

`toCommand` is on the request, not `CreateTaskCommand.from(request)`: the adapter knows the core, never the other way round. `caller` is a parameter because it comes from authentication, never from the body.

MCP tools use the same idea; `z.toJSONSchema()` gives the tool's input schema, so it is not written twice.

## Entry point

Parse, execute, answer. No `try`/`catch`:

```ts
// adapters/in/http/task/create-task.route.ts
export function createTaskRoute(app: Hono, createTask: CreateTaskPort) {
  app.post("/api/tasks", async (c) => {
    const body = await c.req.json().catch(() => null);
    const command = CreateTaskRequest.parse(body).toCommand("human");
    return c.json(await createTask.execute(command), 201);
  });
}
```

Errors become statuses in one place:

```ts
// core/shared/domain.error.ts
export type ErrorKind = "invalid" | "denied" | "not_found" | "conflict";

export abstract class DomainError extends Error {
  abstract readonly kind: ErrorKind;
}
```

```ts
// adapters/in/http/error.mapper.ts
const STATUS = { invalid: 400, denied: 403, not_found: 404, conflict: 409 } as const;

/** Every route's errors, in one place. */
export function mapErrors(app: Hono) {
  app.onError((e, c) => {
    if (e instanceof ZodError) return c.json({ error: z.prettifyError(e) }, 400);
    if (e instanceof DomainError) return c.json({ error: e.message }, STATUS[e.kind]);
    if (e instanceof HTTPException) return e.getResponse();
    console.error(e);
    return c.text("Internal Server Error", 500);
  });
}
```

## Dependency injection

By constructor, wired by hand: `main/` has one module per entity, and it is the only code that uses `new` on a use case or an adapter. A feature brings its own module, its `index.ts`, so that it can be added or removed whole.

```ts
// main/task.module.ts
export type TaskModuleDeps = {
  findAgent: FindAgentPort;
  authorizeAction: AuthorizeActionPort;
  postMessage: PostMessagePort;
  tasks: TaskRepository;
  unitOfWork: UnitOfWork;
  events: EventPublisher;
  ids: IdGenerator;
};

export function taskModule(d: TaskModuleDeps): { createTask: CreateTaskPort } {
  return {
    createTask: new CreateTaskUseCase(
      d.findAgent, d.authorizeAction, d.postMessage,
      d.tasks, d.unitOfWork, d.events, d.ids,
    ),
  };
}
```

**No decorators and no container.** `@injectable()` works by reading constructor types at run time, which needs `emitDecoratorMetadata`. We run TypeScript with `tsx`, built on esbuild, and [esbuild does not support it](https://esbuild.github.io/content-types/). Even with another compiler, our dependencies are interfaces, which do not exist at run time, so each one would need `@inject(TOKEN)`. We would replace one checked line per use case with tokens that fail only when the program starts, and put a framework inside the core.

Reconsider if the modules in `main/` become a real burden. The first candidate is then a container without decorators, such as [Awilix](https://github.com/jeffijoe/awilix), which stays inside `main/`.

## Tests

A use case is tested through its in port, with small fakes of its out ports: no database, server or mocking library. An adapter is tested against the real thing it adapts.

A fake is a typed class that implements its port, such as `InMemoryTaskRepository implements TaskRepository`, so it stops compiling when the port changes. No `any` in tests: a port the use case takes narrow (`Pick<Clock, "now">`) needs a small fake only.
