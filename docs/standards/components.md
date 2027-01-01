# Component kinds

Every class or port is one of these. The kind is the last word of its name. If nothing fits, the design is probably unclear: ask what the thing is responsible for before adding a kind.

## Out ports: what the core needs

| Kind | Responsible for | Not for | Examples |
| --- | --- | --- | --- |
| **Repository** | Storing and finding one entity with what belongs to it (a task and its events), like a collection: `add`, `get`, `save`, and the reads and counts the use cases need ([Fowler](https://martinfowler.com/eaaCatalog/repository.html)) | Business decisions, other entities, sending anything | `TaskRepository` |
| **Reader** | Answering a read that crosses entities or is shaped for a screen | Writing | `ThreadReader`, `MetricsReader` |
| **Queue** | Work waiting for one consumer: enqueue, claim, complete, retry | Telling many listeners | `MessageQueue` |
| **Publisher** | Announcing that something happened, to any number of listeners. The sender expects nothing back | Asking for work to be done, durable work | `EventPublisher` |
| **Subscriber** | Listening to what a publisher announces, for as long as the listener lives | Work that must be done once (queue) | `EventSubscriber` |
| **Gateway** | Talking to an external system in our words ([Fowler](https://martinfowler.com/articles/gateway-pattern.html)) | Our own database | `ModelGateway`, `WorkspaceGateway` |
| **Runner** | Executing a whole agent turn and reporting how it ended | One call to a system (that is a Gateway) | `AgentRunner` |
| **Policy** | Answering "is this allowed?" with a decision and a reason | Acting on the answer | `ActionPolicy` |
| **Log** | Appending facts that are never changed | State that changes | `AuditLog` |
| **UnitOfWork** | Making several writes commit together or not at all ([Fowler](https://martinfowler.com/eaaCatalog/unitOfWork.html)) | Waiting on anything | `UnitOfWork` |
| **Clock**, **Generator** | Time, timers; fresh ids and secrets | | `Clock`, `IdGenerator` |
| **Factory** | Building a port when the choice is made at run time, or a value that only an adapter can build | Plain wiring (that is `main`) | `ModelGatewayFactory`, `ActionKeyFactory` |

**Repository, queue or publisher?** Keep it and find it again: repository. Someone must do it once: queue. Something happened and whoever cares may listen: publisher.

## Inside the core

| Kind | Responsible for | Example |
| --- | --- | --- |
| **Entity / value** | Data plus the rules that are always true of it. No suffix | `Task`, `TaskState` |
| **DomainError** | One reason a rule refused | `InvalidTaskError` |
| **DomainService** | A pure rule that belongs to no single entity | `DelegationLimitsDomainService` |
| **Command / Query** | The input of one use case | `CreateTaskCommand`, `FindAgentQuery` |
| **Port** (in) | The use case as others see it | `CreateTaskPort` |
| **UseCase** | One thing the application does: the steps, in order | `CreateTaskUseCase` |
| **Process** | Something that runs until stopped. Only in `engine/` | `DispatcherProcess`, `WatchdogProcess` |
| **Registry** | What is alive in this process now, in memory, gone after a restart. Only in `engine/`, but for `EvalRunRegistry` (below) | `RunningTurnRegistry`, `OpenTurnRegistry` |
| **Tracker** | Adds up what one turn reports while it runs. Its runner makes it and drops it; nobody shares it, and the time comes in as a function. Only for a turn | `MetricsTracker` |

One written exception: evals is the one feature that runs work of its own beyond a call (a suite run goes on after its start has answered), so its registry, `EvalRunRegistry`, lives with the command that fills it, `features/evals/commands/start-eval-run/eval-run.registry.ts`. No other registry outside `engine/`.

## In the adapters

| Kind | Responsible for | Example |
| --- | --- | --- |
| **Route / Tool / Cli** | One entry point: read the input, call one use case, write the answer | `create-task.route.ts` |
| **Request** | The input contract of an entry point, validated | `CreateTaskRequest` |
| **Response** | The output contract, when it differs from the entity | `TaskResponse` |
| **Mapper** | Translating between two shapes, when it takes more than a line or two | `SqliteTaskMapper` |
| Implementation of a port | Technology + the port's name | `SqliteTaskRepository`, `PrologActionPolicy` |

An implementation of a port is always in `adapters/out/`, never in `main`, also when what it asks is the feature registry (`adapters/out/registry/`). One exception: `NativeRunner` and `CodeRunner` are our own agent loop, so they are core and sit in `engine/runners/`.

## Names we do not use

- `Starter`, `Manager`, `Helper`, `Util`, `Processor`, `Handler`: they say that it does something, not what it is.
- `Store`: it hides whether the thing is a repository, a reader, a queue or a log.
- `Service` alone: say `UseCase` or `DomainService`.
- `I` prefix or `Impl` suffix: the port has the plain name and the implementation names its technology.

## Today's ports under these names

| Today | Kind | Name |
| --- | --- | --- |
| `TaskStore`, `ApprovalStore`, `QuestionStore`, `StepStore`, `ScheduleStore`, `ExternalStore`, `SubscriptionStore`, `SessionRepo`, `TurnRepo` | Repository | `TaskRepository`, `ApprovalRepository`, ... |
| `MessageQueue` | Queue | unchanged |
| `ThreadQueries`, `MetricsQueries`, `LogQueries`, `GateQueries`, `AgentDetailsQueries`, `DbBrowser` | Reader | `ThreadReader`, `MetricsReader`, ... |
| `EventPublisher` | Publisher | `publish()` instead of `emit()`; listening becomes its own port |
| `AuditLog` | Log | unchanged |
| `Transactional` | UnitOfWork | `UnitOfWork` |
| `Gate` | Policy | `ActionPolicy` |
| `ModelAdapter`, `ModelFactory` | Gateway, Factory | `ModelGateway`, `ModelGatewayFactory` |
| `Workspace`, `CapabilityHost` | Gateway | `WorkspaceGateway`, `CapabilityGateway` |
| `AgentRunner`, `Clock` | Runner, Clock | unchanged |
| `Ids` | Generator | `IdGenerator` |
| `Definitions` | Repository, read-only | split: `AgentRepository`, `TeamRepository`, `PluginRepository`, `WorkflowRepository` |
