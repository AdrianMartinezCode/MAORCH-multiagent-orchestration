import { describe, expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { ListAgentSpecsQuery } from "../../../src/core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import type { CancelTaskCommand } from "../../../src/core/task/commands/cancel-task/cancel-task.command.ts";
import type { CreateTaskCommand } from "../../../src/core/task/commands/create-task/create-task.command.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { GiveFeedbackCommand } from "../../../src/features/feedback/commands/give-feedback/give-feedback.command.ts";
import { GiveFeedbackUseCase } from "../../../src/features/feedback/commands/give-feedback/give-feedback.use-case.ts";
import { InvalidFeedbackError } from "../../../src/features/feedback/domain/errors/invalid-feedback.error.ts";
import { TaskNotEndedError } from "../../../src/features/feedback/domain/errors/task-not-ended.error.ts";
import { TriageRunningError } from "../../../src/features/feedback/domain/errors/triage-running.error.ts";
import type { FeedbackSpec } from "../../../src/features/feedback/domain/model/handles-feedback.ts";
import {
  nextStep,
  triageInput,
} from "../../../src/features/feedback/domain/model/triage-request.ts";
import { ViewFeedbackUseCase } from "../../../src/features/feedback/queries/view-feedback/view-feedback.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import {
  doneTask,
  FakeFeedbackRepository,
  FakePort,
  taskPorts,
  triageTask,
} from "./fakes.ts";

class TrackingUnitOfWork implements UnitOfWork {
  depth = 0;
  run<T>(work: () => T): T {
    this.depth++;
    try {
      return work();
    } finally {
      this.depth--;
    }
  }
}

const curator: FeedbackSpec = {
  ...anAgentSpec({ id: "curator" }),
  handlesFeedback: true,
};

const setup = (task: Task = doneTask(), specs: AgentSpec[] = [curator]) => {
  const repo = new FakeFeedbackRepository();
  const tasks = taskPorts(task, triageTask());
  const unitOfWork = new TrackingUnitOfWork();
  const depths: number[] = [];
  const createTask = new FakePort(
    async (_c: CreateTaskCommand): Promise<Task> => {
      depths.push(unitOfWork.depth);
      return triageTask();
    },
  );
  const cancelTask = new FakePort(
    async (_c: CancelTaskCommand): Promise<Task> => triageTask(),
  );
  const useCase = new GiveFeedbackUseCase(
    repo,
    tasks.getTask,
    tasks.findTaskChain,
    new FakePort((_q: ListAgentSpecsQuery) => specs),
    createTask,
    tasks.recordTaskEvent,
    unitOfWork,
    new ViewFeedbackUseCase(tasks.findTaskChain),
    cancelTask,
  );
  return { repo, tasks, createTask, cancelTask, depths, useCase };
};

/** A bad rating whose triage task is not created until `release`. */
const heldTriage = () => {
  const context = setup();
  let resolve: (task: Task) => void = () => {};
  context.createTask.answer = () =>
    new Promise<Task>((r) => {
      resolve = r;
    });
  const pending = context.useCase.execute(give({ rating: "bad" }));
  const release = () => {
    resolve(triageTask());
    return pending;
  };
  return { ...context, release };
};

const give = (
  given: GiveFeedbackCommand["given"],
  caller: GiveFeedbackCommand["caller"] = "human",
) => new GiveFeedbackCommand(caller, "t_1", given);

describe("GiveFeedbackUseCase", () => {
  it("notes a plain good rating and starts no triage", async () => {
    const { useCase, createTask } = setup();
    const result = await useCase.execute(give({ rating: "good" }));
    expect(result.feedback).toMatchObject({
      status: "noted",
      agent: "worker",
      givenBy: "human",
      source: "user",
    });
    expect(result.next).toBe(nextStep.noted(undefined));
    expect(createTask.calls).toEqual([]);
  });

  it("starts a triage task for the curator, outside the transaction", async () => {
    const { useCase, createTask, depths, repo } = setup();
    const result = await useCase.execute(give({ rating: "bad" }));
    expect(result.feedback).toMatchObject({
      status: "triaging",
      triageTaskId: "t_triage",
    });
    expect(result.triageTask?.id).toBe("t_triage");
    expect(result.next).toBe(
      nextStep.triaging("curator", "t_triage", "worker"),
    );
    const [stored] = repo.all();
    expect(createTask.calls[0]).toMatchObject({
      agent: "curator",
      input: stored && triageInput(stored, doneTask()),
    });
    expect(depths).toEqual([0]);
  });

  it("stores as new when no agent handles feedback", async () => {
    const { useCase } = setup(doneTask(), [anAgentSpec()]);
    const result = await useCase.execute(give({ rating: "bad" }));
    expect(result.feedback.status).toBe("new");
    expect(result.next).toBe(nextStep.noCurator);
  });

  it("stores as new and says why when the triage task is refused", async () => {
    const { useCase, createTask } = setup();
    createTask.answer = async () => {
      throw new InvalidFeedbackError("over budget");
    };
    const result = await useCase.execute(give({ rating: "bad" }));
    expect(result.feedback.status).toBe("new");
    expect(result.next).toBe(nextStep.notStarted("over budget"));
  });

  it("records the feedback.given event on the rated task", async () => {
    const { useCase, tasks } = setup();
    await useCase.execute(give({ rating: "good" }));
    expect(tasks.recordTaskEvent.calls).toMatchObject([
      {
        taskId: "t_1",
        type: "feedback.given",
        data: { by: "human", rating: "good", updated: false },
      },
    ]);
  });

  it("finds the task by its chain for the human, by getTask for others", async () => {
    const human = setup();
    await human.useCase.execute(give({ rating: "good" }));
    expect(human.tasks.getTask.calls).toEqual([]);

    const agent = setup();
    await agent.useCase.execute(give({ rating: "good" }, "boss"));
    expect(agent.tasks.getTask.calls).toMatchObject([
      { caller: "boss", id: "t_1" },
    ]);
  });

  it("refuses a task that has not ended, before checking the rating", async () => {
    const { useCase } = setup(doneTask({ state: "working" }));
    await expect(useCase.execute(give({ rating: "meh" }))).rejects.toThrow(
      TaskNotEndedError,
    );
  });

  it("checks the rating before the source", async () => {
    const { useCase, repo } = setup();
    await expect(
      useCase.execute(give({ rating: "meh", source: "agent" })),
    ).rejects.toThrow("'rating' must be one of good, mixed, bad");
    expect(repo.all()).toEqual([]);
  });

  it("checks the comment before the expected result and categories", async () => {
    const { useCase } = setup();
    await expect(
      useCase.execute(
        give({ rating: "bad", comment: 1, expected: 2, categories: "x" }),
      ),
    ).rejects.toThrow("'comment' must be a string");
  });

  it("refuses to replace feedback whose triage is still running", async () => {
    const { useCase, repo } = setup();
    repo.seed({ status: "triaging", triageTaskId: "t_triage" });
    await expect(useCase.execute(give({ rating: "bad" }))).rejects.toThrow(
      TriageRunningError,
    );
  });

  it("cancels its triage task when another submission's triage won", async () => {
    const { repo, tasks, cancelTask, release } = heldTriage();
    tasks.byId.set("t_other", triageTask({ id: "t_other" }));
    const [row] = repo.all();
    repo.setTriage(row?.id ?? "", "t_other", "triaging");

    const result = await release();

    expect(cancelTask.calls).toMatchObject([
      { caller: "human", taskId: "t_triage" },
    ]);
    expect(repo.all()).toMatchObject([{ triageTaskId: "t_other" }]);
    expect(result.feedback.triageTaskId).toBe("t_other");
    expect(result.triageTask).toBeUndefined();
    expect(result.next).toBe(nextStep.superseded);
  });

  it("cancels its triage task when the feedback no longer asks for one", async () => {
    const { useCase, repo, cancelTask, release } = heldTriage();
    await useCase.execute(give({ rating: "good" }));

    const result = await release();

    expect(cancelTask.calls).toMatchObject([
      { caller: "human", taskId: "t_triage" },
    ]);
    expect(repo.all()).toMatchObject([{ status: "noted" }]);
    expect(repo.all()[0]?.triageTaskId).toBeUndefined();
    expect(result.feedback.status).toBe("noted");
    expect(result.triageTask).toBeUndefined();
  });
});
