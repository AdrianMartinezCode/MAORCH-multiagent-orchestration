import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { HeldOutTaskError } from "../../../src/features/evals/domain/errors/held-out-task.error.ts";
import { LabellingRefusedError } from "../../../src/features/evals/domain/errors/labelling-refused.error.ts";
import type { GetEvalItemQuery } from "../../../src/features/evals/queries/get-eval-item/get-eval-item.query.ts";
import { GetTaskLabelItemQuery } from "../../../src/features/evals/queries/get-task-label-item/get-task-label-item.query.ts";
import { GetTaskLabelItemUseCase } from "../../../src/features/evals/queries/get-task-label-item/get-task-label-item.use-case.ts";
import { IsHeldOutUseCase } from "../../../src/features/evals/queries/is-held-out/is-held-out.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { FakeUseCase } from "./fakes.ts";
import {
  aHeldOutTask,
  anItem,
  FakeChains,
  holdoutRuns,
} from "./label-fakes.ts";

const NO_ITEM =
  'your task names no item: it needs a line "Label item <task_id>:<rubric>."';

function setup(input: string, judged: Task = aTask()) {
  const getItem = new FakeUseCase<GetEvalItemQuery, ReturnType<typeof anItem>>(
    () => anItem(),
  );
  const chains = new FakeChains(aTask({ id: "t_label", input }), judged);
  const useCase = new GetTaskLabelItemUseCase(
    chains,
    getItem,
    new IsHeldOutUseCase(chains, holdoutRuns()),
  );
  const get = (labelTaskId: string | null = "t_label") =>
    useCase.execute(new GetTaskLabelItemQuery(labelTaskId));
  return { get, getItem };
}

describe("GetTaskLabelItemUseCase", () => {
  it("reads the item the task's input names", () => {
    const s = setup("Please.\nLabel item t_1:clarity.");
    expect(s.get()).toEqual({ item: anItem(), labelTaskId: "t_label" });
    expect(s.getItem.asked[0]?.ref).toBe("t_1:clarity");
  });

  it("refuses outside a task", () => {
    const s = setup("Label item t_1:clarity.");
    expect(() => s.get(null)).toThrow(LabellingRefusedError);
    expect(() => s.get(null)).toThrow(NO_ITEM);
  });

  it("refuses a task whose input names no item", () => {
    expect(() => setup("do it").get()).toThrow(NO_ITEM);
  });

  it("refuses a held-out task", () => {
    const s = setup("Label item t_1:clarity.", aHeldOutTask("t_1"));
    expect(() => s.get()).toThrow(HeldOutTaskError);
  });
});
