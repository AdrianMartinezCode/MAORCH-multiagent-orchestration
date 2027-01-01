import { describe, expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { FindAgentQuery } from "../../../src/core/agent/queries/find-agent/find-agent.query.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskEvent } from "../../../src/core/task/domain/model/task-event.ts";
import type { ListLatestTaskEventsQuery } from "../../../src/core/task/queries/list-latest-task-events/list-latest-task-events.query.ts";
import type { ListSubtasksQuery } from "../../../src/core/task/queries/list-subtasks/list-subtasks.query.ts";
import { FeedbackNotFoundError } from "../../../src/features/feedback/domain/errors/feedback-not-found.error.ts";
import { GetFeedbackDetailsQuery } from "../../../src/features/feedback/queries/get-feedback-details/get-feedback-details.query.ts";
import { GetFeedbackDetailsUseCase } from "../../../src/features/feedback/queries/get-feedback-details/get-feedback-details.use-case.ts";
import { ViewFeedbackUseCase } from "../../../src/features/feedback/queries/view-feedback/view-feedback.use-case.ts";
import type { ListScopeTopicsPort } from "../../../src/features/memory/ports/in/list-scope-topics.port.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import {
  aTopic,
  doneTask,
  FakeFeedbackRepository,
  FakePort,
  FakeRatedTopics,
  taskPorts,
} from "./fakes.ts";

const setup = (
  spec: AgentSpec | null = anAgentSpec(),
  topics: ListScopeTopicsPort = new FakeRatedTopics([
    aTopic("ci", ["run lint <!-- msg:m_1 -->"]),
  ]),
) => {
  const repo = new FakeFeedbackRepository();
  repo.seed();
  const tasks = taskPorts(doneTask());
  const events = new FakePort(
    (_q: ListLatestTaskEventsQuery): TaskEvent[] => [],
  );
  const subtask = doneTask({ id: "t_sub", parentTaskId: "t_1" });
  const useCase = new GetFeedbackDetailsUseCase(
    repo,
    tasks.findTaskChain,
    events,
    new FakePort((_q: ListSubtasksQuery): Task[] => [subtask]),
    new FakePort((_q: FindAgentQuery) => spec),
    tasks.findThreadTask,
    topics,
    new ViewFeedbackUseCase(tasks.findTaskChain),
  );
  const details = (id = "fb_00000001") =>
    useCase.execute(new GetFeedbackDetailsQuery(id, "/mem"));
  return { events, subtask, details };
};

describe("GetFeedbackDetailsUseCase", () => {
  it("shows the task, its subtasks, the agent and its notes", () => {
    const { subtask, details } = setup();
    expect(details()).toMatchObject({
      feedback: { id: "fb_00000001" },
      task: { task: doneTask(), subtasks: [subtask], events: [] },
      agent: { id: "worker" },
      memory: {
        role: [{ topic: "ci", description: "about ci", notes: ["run lint"] }],
        project: null,
      },
    });
  });

  it("shows no project for a repo with no project folder", () => {
    const { details } = setup(anAgentSpec({ workspace: "/repo" }), {
      execute: () => ({ folder: null, topics: [] }),
    });
    expect(details().memory.project).toBeNull();
  });

  it("asks for the rated task's last 15 events", () => {
    const { events, details } = setup();
    details();
    expect(events.calls).toMatchObject([{ id: "t_1", count: 15 }]);
  });

  it("shows no agent when the rated one is gone", () => {
    const { details } = setup(null);
    expect(details().agent).toBeNull();
  });

  it("refuses an unknown id", () => {
    const { details } = setup();
    expect(() => details("fb_none")).toThrow(FeedbackNotFoundError);
  });
});
