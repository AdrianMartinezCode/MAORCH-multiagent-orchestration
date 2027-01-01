// A finished eval trial task gets no "give feedback" hint (ADR 0162 §2): nobody
// rates a trial, and a rating would put it back in a scorecard.
import { describe, expect, it } from "vitest";
import type { FeatureDeps } from "../../../src/features/feature-deps.ts";
import { FEEDBACK_EXTERNAL } from "../../../src/features/feedback/app/external.ts";

const view = (requestedBy: string) => {
  const task = { id: "t_1", state: "completed", requestedBy };
  const deps = {
    store: {
      tasks: { get: () => task },
      feedback: { of: () => null },
    },
  } as unknown as FeatureDeps;
  return FEEDBACK_EXTERNAL.taskView?.(deps, requestedBy, "t_1");
};

describe("feedback hint of a finished task", () => {
  it("is shown for a task a person or session asked for", () => {
    expect(view("external:term")).toHaveProperty("feedback_hint");
  });

  it("is left out for an eval trial", () => {
    expect(view("evals:e_1")).toEqual({});
  });
});
