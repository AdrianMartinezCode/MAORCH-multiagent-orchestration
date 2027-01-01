import { describe, expect, it } from "vitest";
import {
  passHatK,
  wilson,
} from "../../../src/features/evals/domain/model/stats.ts";

describe("wilson", () => {
  it("is null with no trials", () => {
    expect(wilson(0, 0)).toBeNull();
  });

  it("gives the 95% interval of 8 of 10", () => {
    const w = wilson(8, 10);
    expect(w?.low).toBeCloseTo(0.4902, 3);
    expect(w?.high).toBeCloseTo(0.9433, 3);
  });

  it("caps the interval at 1 for 10 of 10", () => {
    const w = wilson(10, 10);
    expect(w?.high).toBeCloseTo(1, 6);
    expect(w?.low).toBeCloseTo(0.7225, 3);
  });

  it("keeps 0 of 5 at the low edge", () => {
    const w = wilson(0, 5);
    expect(w?.low).toBeCloseTo(0, 6);
    expect(w?.high).toBeGreaterThan(0.3);
  });
});

describe("passHatK", () => {
  it("averages C(c,k) over C(n,k) per case", () => {
    expect(
      passHatK(
        [
          { n: 3, c: 3 },
          { n: 3, c: 1 },
        ],
        2,
      ),
    ).toBe(0.5);
  });

  it("is the mean of c over n for k = 1", () => {
    expect(
      passHatK(
        [
          { n: 4, c: 2 },
          { n: 2, c: 2 },
        ],
        1,
      ),
    ).toBeCloseTo(0.75, 9);
  });

  it("skips cases with fewer than k trials", () => {
    expect(
      passHatK(
        [
          { n: 1, c: 1 },
          { n: 3, c: 3 },
        ],
        2,
      ),
    ).toBe(1);
  });

  it("is null when no case has k trials", () => {
    expect(passHatK([{ n: 1, c: 1 }], 2)).toBeNull();
    expect(passHatK([], 1)).toBeNull();
  });
});
