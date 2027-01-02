import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskPlace } from "../../../src/core/task/domain/model/task-place.ts";
import {
  ownerPlace,
  placesFake,
  stepPlace,
} from "../workflow/fakes.ts";
import { FindHuntOriginQuery } from "../../../src/core/worktree/queries/find-hunt-origin/find-hunt-origin.query.ts";
import { FindHuntOriginUseCase } from "../../../src/core/worktree/queries/find-hunt-origin/find-hunt-origin.use-case.ts";
import { FindTaskTreeUseCase } from "../../../src/core/worktree/queries/find-task-tree/find-task-tree.use-case.ts";

const none = { execute: () => [] };
const originOf = new FindHuntOriginUseCase(
  { execute: () => null },
  new FindTaskTreeUseCase(none, none),
  none,
  placesFake(),
).execute(new FindHuntOriginQuery());
const name = { folder: "f", branch: "agent/f" };

/** The origin of the branch of one task, with this text and place in the runs. */
function originOfTask(input: string, place?: TaskPlace) {
  const found = {
    id: "a",
    agent: "builder",
    requestedBy: "human",
    thread: "task:a",
    input,
  } as Task;
  return new FindHuntOriginUseCase(
    { execute: () => found },
    new FindTaskTreeUseCase(none, none),
    none,
    placesFake(place ? { a: place } : {}),
  ).execute(new FindHuntOriginQuery())({
    ...name,
    agent: "builder",
    thread: "task:a",
  });
}

const HUNT = "its work is a bug hunt's";

describe("a task's branch and the runs", () => {
  it.each(["bug-hunt", "bug-hunt-package"])(
    "knows a step of a %s run by the run tables",
    (shape) => {
      expect(originOfTask("Look at it", stepPlace(shape, "hunt"))).toBe(HUNT);
    },
  );

  it("knows a step of a run nested in a bug hunt, and a hunt's owner", () => {
    const nested = { ...stepPlace("one", "x"), within: ["bug-hunt"] };
    expect(originOfTask("Look at it", nested as TaskPlace)).toBe(HUNT);
    expect(originOfTask("Look at it", ownerPlace("bug-hunt"))).toBe(HUNT);
  });

  it("still holds back what its text names, in a run or not", () => {
    expect(originOfTask("Workflow: bug-hunt\n\nGo")).toBe(HUNT);
    expect(
      originOfTask("Workflow: bug-hunt\n\nGo", stepPlace("dev-change", "x")),
    ).toBe(HUNT);
  });

  it("leaves other work alone", () => {
    expect(originOfTask("Workflow: dev-change\n\nGo")).toBeNull();
    expect(
      originOfTask("Workflow: dev-change", stepPlace("dev-change", "x")),
    ).toBeNull();
    expect(originOfTask("Go", ownerPlace("dev-change"))).toBeNull();
  });
});

it("takes an unknown task or thread for a possible bug hunt's", () => {
  expect(originOf({ ...name, agent: "coder", thread: "task:x" })).toBe(
    "its task is unknown, so it may be a bug hunt's",
  );
  expect(originOf({ ...name, agent: "coder", thread: "t1" })).toBe(
    "its thread is unknown, so it may be a bug hunt's",
  );
});

it("knows a hunting agent's work without reading", () => {
  expect(originOf({ ...name, agent: "bug-crawler", thread: "t1" })).toBe(
    "its work is a bug hunt's",
  );
});
