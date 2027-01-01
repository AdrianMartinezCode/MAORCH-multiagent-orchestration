import { describe, expect, it } from "vitest";
import { RefusedError } from "../../../src/core/shared/refused.error.ts";
import { FindLandingQuery } from "../../../src/features/plugins/queries/find-landing/find-landing.query.ts";
import { FindLandingUseCase } from "../../../src/features/plugins/queries/find-landing/find-landing.use-case.ts";
import { FakeLandingGateway } from "./fakes.ts";

function setup() {
  const gateway = new FakeLandingGateway();
  const useCase = new FindLandingUseCase(gateway);
  const find = (checkout: string | undefined) =>
    useCase.execute(new FindLandingQuery("dev", "th", "main", checkout));
  return { gateway, find };
}

describe("FindLandingUseCase", () => {
  it("names the branch, the checkout and the task branch's commit", () => {
    expect(setup().find("/repo")).toEqual({
      branch: "main",
      checkout: "/repo",
      sha: "s1",
    });
  });

  it("refuses a task with no workspace", () => {
    const s = setup();
    expect(() => s.find(undefined)).toThrow(RefusedError);
    expect(() => s.find(undefined)).toThrow(
      "land_plugin needs this task's workspace, and this task has none",
    );
  });

  it("refuses when there is no task branch to name", () => {
    const s = setup();
    s.gateway.noBranch = "no name";
    expect(() => s.find("/repo")).toThrow(RefusedError);
    expect(() => s.find("/repo")).toThrow("land_plugin: no name");
  });

  it("refuses a task branch that is missing in the checkout", () => {
    const s = setup();
    s.gateway.sourceHead = undefined;
    expect(() => s.find("/repo")).toThrow(RefusedError);
    expect(() => s.find("/repo")).toThrow(
      "land_plugin: the caller's task branch 'task/dev/th' is missing in /repo",
    );
  });
});
