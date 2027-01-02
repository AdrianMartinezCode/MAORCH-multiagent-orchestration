// `bug-hunt` on the real stack, as `bughunt-lead` runs it: two packages at once,
// each a nested run of `bug-hunt-package`, one of them parked, and the pick by
// the human.
import { expect, it } from "vitest";
import { type Answer, type Finish, shapeStack } from "./support/shape-stack.ts";

const crawled: Finish = { outcome: "crawled" };

/** An answer by which of the two packages the brief names. */
const perPackage =
  (alpha: Finish, beta: Finish): Answer =>
  async ({ prompt }) =>
    prompt.includes("beta") ? beta : alpha;

const fixed = (name: string): Finish => ({
  outcome: "fixed",
  outputs: { bugs: [`bug ${name}`], branch: `claude/${name}` },
});

it("bug-hunt: a hunt, the human picks, one package passes and one is parked", {
  // About 50 s: some thirty turns, each through the real gate.
  timeout: 600_000,
}, async () => {
  const h = await shapeStack({
    steps: {
      scope: { outcome: "hunt" },
      map: { outcome: "mapped" },
      rig_check: { outcome: "pass" },
      plan_crawl: {
        outcome: "planned",
        outputs: { areas: ["api", "cli"], pages: ["the task list"] },
      },
      crawl: crawled,
      crawl_pages: crawled,
      second_round: { outcome: "enough" },
      sort: {
        outcome: "sorted",
        outputs: { prove: ["bug alpha"], judge: ["bug beta"] },
      },
      prove: { outcome: "proved" },
      judge: { outcome: "judged" },
      // The owner asks for the pick and ends its turn; the step stays open.
      rank: async ({ tool }) =>
        tool("ask_human", { question: "Which bugs are to be fixed?" }),
      merge: [
        {
          outcome: "next",
          // One item for each package, as `merge.md` asks.
          outputs: {
            packages: ["alpha", "beta"].map((name) => ({
              bugs: `bug ${name}`,
              branch: `claude/${name}`,
              start: "main",
              // Text: a number here fails the item.
              decision_number: "0001",
            })),
          },
        },
        { outcome: "done" },
      ],
      fix: perPackage(fixed("alpha"), fixed("beta")),
      review: perPackage({ outcome: "pass" }, { outcome: "fail" }),
      repair: { outcome: "repaired" },
      repair_check: { outcome: "fail" },
      final_check: { outcome: "pass" },
      report: {
        outcome: "reported",
        outputs: { summary: "One fixed, one parked." },
      },
    },
    other: async ({ prompt, tool }) => {
      if (!prompt.includes("ALL OF THEM")) return undefined;
      return tool("finish_node", {
        outcome: "fix",
        outputs: { bugs: "Two bugs.", summary: "Fix both." },
      });
    },
  });
  h.start("bughunt-lead", {
    shape: "bug-hunt",
    parameters: { request: "Hunt bugs in this repo and fix them." },
    budget_usd: 9,
  });
  const asked = await h.drive({
    replies: [{ text: "ALL OF THEM" }],
    waitMs: 540_000,
  });
  expect(asked).toEqual(["Which bugs are to be fixed?"]);

  const nested = h.runs().filter((r) => r.parent);
  expect(nested.map((r) => [r.status, h.attempts(r.id)])).toEqual([
    ["ended", ["fix fixed", "review pass"]],
    [
      "ended",
      ["fix fixed", "review fail", "repair repaired", "repair_check fail"],
    ],
  ]);
  // Both at once: the second started before the first ended.
  const [first, second] = nested;
  expect((second?.startedAt as string) < (first?.endedAt as string)).toBe(true);
  h.whole({
    result: "success",
    steps: [
      "scope hunt",
      "map mapped",
      "rig_check pass",
      "plan_crawl planned",
      "crawl crawled",
      "crawl crawled",
      "crawl_pages crawled",
      "second_round enough",
      "sort sorted",
      "prove proved",
      "judge judged",
      "rank fix",
      "merge next",
      "packages passed",
      "packages parked",
      "merge done",
      "final_check pass",
      "report reported",
    ],
    report: ["Ends reached: `reported`", "> One fixed, one parked."],
  });
});
