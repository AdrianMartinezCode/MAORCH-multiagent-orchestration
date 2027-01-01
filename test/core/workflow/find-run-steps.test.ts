import { describe, expect, it, vi } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { FindRunStepsQuery } from "../../../src/core/workflow/queries/find-run-steps/find-run-steps.query.ts";
import { FindRunStepsUseCase } from "../../../src/core/workflow/queries/find-run-steps/find-run-steps.use-case.ts";
import {
  entry,
  fakeWorkflows,
  listingOf,
  listSubtasksOf,
  task,
} from "./fakes.ts";

const noKinds = () => undefined;
const run = (name: string, t: Task) => ({ name, task: t });
const sub = (id: string, parent: string, agent: string, over = {}) =>
  task(id, { parentTaskId: parent, agent, ...over });

describe("FindRunStepsUseCase", () => {
  it("is the step of the newest open subtask's agent, else of the task's own", () => {
    const all = [
      sub("c1", "a", "builder"),
      sub("c2", "a", "reviewer"),
      sub("c3", "a", "builder", { state: "completed" }),
    ];
    const useCase = new FindRunStepsUseCase(
      listSubtasksOf(all),
      fakeWorkflows(),
      noKinds,
    );
    const got = useCase.execute(
      new FindRunStepsQuery([
        run("dev-change", task("a")),
        run("dev-change", task("b")),
      ]),
    );
    expect(got).toStrictEqual(
      new Map([
        ["a", { step: "review", stepIndex: 3, steps: 4 }],
        ["b", { step: "spec", stepIndex: 1, steps: 4 }],
      ]),
    );
  });

  it("gives no step when none or two steps name the agent, or the workflow is missing or broken", () => {
    const useCase = new FindRunStepsUseCase(
      listSubtasksOf([]),
      fakeWorkflows(
        listingOf({ workflows: [entry("dev-change"), entry("broken")] }),
      ),
      noKinds,
    );
    const got = useCase.execute(
      new FindRunStepsQuery([
        run("dev-change", task("two", { agent: "builder" })),
        run("dev-change", task("none", { agent: "scout" })),
        run("ghost", task("missing")),
        run("broken", task("broken")),
      ]),
    );
    expect(got.size).toBe(0);
  });

  it.each(["workflow", "workflowSteps"] as const)(
    "rethrows an error of %s() that is not a broken folder's",
    (call) => {
      const workflows = fakeWorkflows();
      workflows[call].mockImplementation(() => {
        throw new Error("boom");
      });
      const useCase = new FindRunStepsUseCase(
        listSubtasksOf([]),
        workflows,
        noKinds,
      );
      const query = new FindRunStepsQuery([run("dev-change", task("a"))]);
      expect(() => useCase.execute(query)).toThrow("boom");
    },
  );

  it("reads nothing for runs that are over", () => {
    const workflows = fakeWorkflows();
    const useCase = new FindRunStepsUseCase(
      listSubtasksOf([]),
      workflows,
      noKinds,
    );
    const got = useCase.execute(
      new FindRunStepsQuery([
        run("dev-change", task("a", { state: "completed" })),
        run("dev-change", task("b", { state: "canceled" })),
      ]),
    );
    expect(got.size).toBe(0);
    expect(workflows.workflows).not.toHaveBeenCalled();
  });

  it("reads the listing and each workflow once, and uses a given listing", () => {
    const workflows = fakeWorkflows();
    const useCase = new FindRunStepsUseCase(
      listSubtasksOf([]),
      workflows,
      noKinds,
    );
    const runs = [run("dev-change", task("a")), run("dev-change", task("b"))];
    useCase.execute(new FindRunStepsQuery(runs));
    expect(workflows.workflows).toHaveBeenCalledTimes(1);
    expect(workflows.workflow).toHaveBeenCalledTimes(1);
    expect(workflows.workflowSteps).toHaveBeenCalledTimes(1);
    workflows.workflows.mockClear();
    const got = useCase.execute(new FindRunStepsQuery(runs, listingOf()));
    expect(got.size).toBe(2);
    expect(workflows.workflows).not.toHaveBeenCalled();
  });

  it("gives a verification loop its phase and iteration without asking the kinds", () => {
    const all = [
      sub("m", "a", "builder", {
        input: "Workflow: loop, file: make.md, iteration: 2/3\n\nFix",
      }),
    ];
    const kinds = vi.fn(noKinds);
    const useCase = new FindRunStepsUseCase(
      listSubtasksOf(all),
      fakeWorkflows(),
      kinds,
    );
    const got = useCase.execute(
      new FindRunStepsQuery([run("loop", task("a"))]),
    );
    expect(got.get("a")).toStrictEqual({
      step: "make",
      stepIndex: 2,
      steps: 3,
    });
    expect(kinds).not.toHaveBeenCalled();
  });

  it("takes another kind's own step, even none, over the root-steps rule", () => {
    const runStep = vi.fn((_wf: unknown, t: Task) =>
      t.id === "a" ? { step: "task-2", stepIndex: 2, steps: 6 } : undefined,
    );
    const useCase = new FindRunStepsUseCase(
      listSubtasksOf([]),
      fakeWorkflows(),
      (kind) => (kind === "adaptive" ? { runStep } : undefined),
    );
    const got = useCase.execute(
      new FindRunStepsQuery([
        run("adaptive", task("a")),
        run("adaptive", task("b")),
      ]),
    );
    expect(got).toStrictEqual(
      new Map([["a", { step: "task-2", stepIndex: 2, steps: 6 }]]),
    );
  });
});
