import { describe, expect, it } from "vitest";
import { GetCalibrationQuery } from "../../../src/features/evals/queries/get-calibration/get-calibration.query.ts";
import { GetCalibrationUseCase } from "../../../src/features/evals/queries/get-calibration/get-calibration.use-case.ts";
import { aJudged, aLabel, FakeJudged, FakeLabels } from "./label-fakes.ts";

function setup() {
  const labels = new FakeLabels([aLabel()]);
  const judged = new FakeJudged([aJudged(), aJudged({ rubric: "overall" })]);
  const useCase = new GetCalibrationUseCase(labels, judged);
  const get = (rubric?: string) =>
    useCase.execute(new GetCalibrationQuery(rubric));
  return { get, labels, judged };
}

describe("GetCalibrationUseCase", () => {
  it("gives a row for every judge", () => {
    const s = setup();
    expect(
      s
        .get()
        .map((r) => r.rubric)
        .sort(),
    ).toEqual(["clarity", "overall"]);
    expect(s.labels.listed).toEqual([undefined]);
    expect(s.judged.asked).toEqual([{}]);
  });

  it("reads the labels and judge rows of the rubric named", () => {
    const s = setup();
    expect(s.get("clarity")).toEqual([
      expect.objectContaining({
        rubric: "clarity",
        rubricSha: "abc",
        judgeModel: "m1",
      }),
    ]);
    expect(s.labels.listed).toEqual(["clarity"]);
    expect(s.judged.asked).toEqual([{ rubric: "clarity" }]);
  });
});
