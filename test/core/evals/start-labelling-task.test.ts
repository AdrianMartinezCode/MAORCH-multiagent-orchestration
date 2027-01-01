import { describe, expect, it } from "vitest";
import { corePluginRoot } from "../../../src/core/plugin/domain/model/plugin-root.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { StartLabellingTaskCommand } from "../../../src/features/evals/commands/start-labelling-task/start-labelling-task.command.ts";
import { StartLabellingTaskUseCase } from "../../../src/features/evals/commands/start-labelling-task/start-labelling-task.use-case.ts";
import { NoLabellerError } from "../../../src/features/evals/domain/errors/no-labeller.error.ts";
import { aMessage } from "../fakes/a-message.ts";
import { aTask } from "../fakes/a-task.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { AT, clock, FakeChains, FakeLabelJobs } from "./label-fakes.ts";
import {
  FakeAgents,
  FakeTaskChanges,
  SeqIds,
  TrackedUnitOfWork,
} from "./report-fakes.ts";

type Options = {
  judged?: Task;
  agentWorkspace?: string;
  maxBudgetUsd?: number;
  made?: { workspace: string } | { error: string };
  labellerRoute?: "provider";
};

function setup(options: Options = {}) {
  const unitOfWork = new TrackedUnitOfWork();
  const message = aMessage();
  const changes = new FakeTaskChanges(unitOfWork, [message]);
  const jobs = new FakeLabelJobs([], unitOfWork);
  const publishedInside: boolean[] = [];
  const events = new RecordingEvents(() =>
    publishedInside.push(unitOfWork.inside),
  );
  const asked: [string, string | undefined][] = [];
  const useCase = new StartLabellingTaskUseCase(
    new FakeAgents([
      anAgentSpec({
        id: "eval-labeller",
        route: options.labellerRoute ?? "claude-code",
        ...(options.maxBudgetUsd !== undefined && {
          maxBudgetUsd: options.maxBudgetUsd,
        }),
      }),
      anAgentSpec({
        id: "worker",
        ...(options.agentWorkspace && { workspace: options.agentWorkspace }),
      }),
    ]),
    new FakeChains(options.judged ?? aTask()),
    {
      repoTop: (root, path) => {
        asked.push([root, path]);
        return options.made ?? { workspace: "/top" };
      },
    },
    { projectPath: (root: string, path: string) => `${root}|${path}` },
    corePluginRoot("/repo/agents"),
    jobs,
    changes,
    new SeqIds(),
    unitOfWork,
    events,
    clock,
  );
  const start = (
    job?: { rubricSha: string; attempt: number; retries?: string },
    agent = "eval-labeller",
  ) =>
    useCase.execute(
      new StartLabellingTaskCommand(
        "t_1",
        "clarity",
        agent,
        "evals:label",
        0.5,
        job,
      ),
    );
  const workspace = () => {
    start();
    const change = changes.applied[0]?.changes[0];
    return change?.op === "create" ? change.workspace : undefined;
  };
  return {
    start,
    workspace,
    changes,
    jobs,
    events,
    publishedInside,
    message,
    asked,
  };
}

describe("StartLabellingTaskUseCase", () => {
  it("makes the job and the task in one unit of work and announces after it", () => {
    const s = setup();
    expect(s.start({ rubricSha: "abc", attempt: 1 })).toEqual({
      taskId: "t_1",
    });
    expect(s.changes.applied).toEqual([
      {
        inside: true,
        changes: [
          {
            op: "create",
            id: "t_1",
            agent: "eval-labeller",
            input: "Label item t_1:clarity.",
            requestedBy: "evals:label",
            budgetUsd: 0.5,
            workspace: "/dev/null/no-repo",
          },
        ],
      },
    ]);
    expect(s.jobs.inserted).toEqual([
      {
        inside: true,
        job: {
          id: "u1",
          taskId: "t_1",
          rubric: "clarity",
          rubricSha: "abc",
          attempt: 1,
          labelTaskId: "t_1",
          state: "working",
          verdict: null,
          rationale: null,
          evidence: [],
          error: null,
          model: null,
          createdAt: AT,
          endedAt: null,
        },
      },
    ]);
    expect(s.events.emitted).toEqual([
      { type: "message_queued", message: s.message },
    ]);
    expect(s.publishedInside).toEqual([false]);
  });

  it("marks the retried job with the new one", () => {
    const s = setup();
    s.start({ rubricSha: "abc", attempt: 2, retries: "j_old" });
    expect(s.jobs.updated).toEqual([
      { id: "j_old", patch: { state: "retried", endedAt: AT }, inside: true },
    ]);
  });

  it("inserts no job for a trial", () => {
    const s = setup();
    s.start();
    expect(s.jobs.inserted).toEqual([]);
    expect(s.changes.applied).toHaveLength(1);
  });

  it("keeps the budget under the labeller's lower cap", () => {
    const s = setup({ maxBudgetUsd: 0.2 });
    s.start();
    expect(s.changes.applied[0]?.changes[0]).toMatchObject({ budgetUsd: 0.2 });
  });

  it("refuses an agent that does not load", () => {
    const s = setup();
    expect(() => s.start(undefined, "ghost")).toThrow(NoLabellerError);
    expect(s.changes.applied).toEqual([]);
  });

  it("works in the judged task's repo, else its agent's", () => {
    const own = setup({ judged: aTask({ workspace: "/judged" }) });
    expect(own.workspace()).toBe("/top");
    expect(own.asked).toEqual([["/repo", "/judged"]]);
    const agents = setup({ agentWorkspace: "/agent-repo" });
    agents.workspace();
    expect(agents.asked).toEqual([["/repo", "/agent-repo"]]);
  });

  it("keeps a repo that cannot be taken as named", () => {
    const judged = aTask({ workspace: "/gone" });
    expect(setup({ judged, made: { error: "gone" } }).workspace()).toBe(
      "/repo|/gone",
    );
    // A labeller that works in no folder is not asked about one.
    expect(setup({ judged, labellerRoute: "provider" }).workspace()).toBe(
      "/repo|/gone",
    );
  });
});
