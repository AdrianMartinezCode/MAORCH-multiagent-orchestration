import { beforeEach, describe, expect, it } from "vitest";
import { InvalidTargetError } from "../../../src/core/subscription/domain/errors/invalid-target.error.ts";
import { TargetAgentNotFoundError } from "../../../src/core/subscription/domain/errors/target-agent-not-found.error.ts";
import { TargetTaskNotFoundError } from "../../../src/core/subscription/domain/errors/target-task-not-found.error.ts";
import { UnfollowableThreadError } from "../../../src/core/subscription/domain/errors/unfollowable-thread.error.ts";
import { CheckTargetQuery } from "../../../src/core/subscription/queries/check-target/check-target.query.ts";
import { who, world } from "./setup.ts";

describe("CheckTarget", () => {
  let w: ReturnType<typeof world>;

  beforeEach(() => {
    w = world();
    w.task("t_1");
    w.task("t_2", { parentTaskId: "t_1", requestedBy: "worker" });
    w.task("t_3", { requestedBy: "external:other" });
  });

  const check = (target: string) =>
    w.checkTarget.execute(new CheckTargetQuery(who.caller, target));

  const refuses = (
    target: string,
    error: new (...args: never[]) => Error,
    message: string,
  ) => {
    expect(() => check(target)).toThrow(error);
    expect(() => check(target)).toThrow(new RegExp(`^${message}$`));
  };

  it("accepts a task the caller created, or one below it, a bare id as task:<id>", () => {
    expect(check(" t_1 ")).toBe("task:t_1");
    expect(check("task:t_2")).toBe("task:t_2");
  });

  it("accepts an existing agent and the thread of a task of the caller", () => {
    expect(check("agent:worker")).toBe("agent:worker");
    expect(check("thread:task:t_2")).toBe("thread:task:t_2");
  });

  it("refuses a task that is missing or not the caller's", () => {
    for (const id of ["t_3", "t_9"]) {
      const message = `no task ${id} of yours`;
      refuses(`task:${id}`, TargetTaskNotFoundError, message);
      refuses(`thread:task:${id}`, TargetTaskNotFoundError, message);
    }
  });

  it("refuses an unknown agent", () => {
    refuses("agent:ghost", TargetAgentNotFoundError, "no agent ghost");
  });

  it("refuses a thread that is no task's", () => {
    refuses(
      "thread:chat",
      UnfollowableThreadError,
      "you may follow only the threads of your tasks: thread:task:<id>",
    );
  });

  it("refuses a target of no known kind or without an id", () => {
    for (const bad of ["nonsense", "task:", "team:x"]) {
      refuses(
        bad,
        InvalidTargetError,
        `bad target '${bad}': task:<id>, agent:<id> or thread:task:<id>`,
      );
    }
  });
});
