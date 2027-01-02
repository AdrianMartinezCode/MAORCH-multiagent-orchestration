import { describe, expect, it } from "vitest";
import { parseVerdict } from "../../../src/core/task/domain/model/loop-verdict.ts";

describe("parseVerdict", () => {
  it("reads the first line and the findings by severity", () => {
    expect(
      parseVerdict(
        "Verdict: fail\n- [blocking] src/a.ts:3 — throws (1)\n- [minor] README — stale\nChecked: pnpm test exit 1",
      ),
    ).toEqual({
      verdict: "fail",
      findings: [
        { severity: "blocking", text: "src/a.ts:3 — throws (1)" },
        { severity: "minor", text: "README — stale" },
      ],
    });
  });

  it("takes only tagged items when there are any, not the evidence lists below", () => {
    // From the first real verify-change run: a pass with one minor finding,
    // then a criteria list whose bullets are evidence, not findings.
    const result = [
      "Verdict: pass",
      "",
      "No blocking findings. The change does what the criteria ask.",
      "",
      "- [minor] `test/workflows.test.ts:581`: the test reads the real folders. (criterion 5)",
      "",
      "**How the change meets each criterion**",
      "1. Met. The name line gains the kind.",
      "- `pnpm check` exit 0, 1964 tests",
      "- typecheck clean",
    ].join("\n");
    expect(parseVerdict(result)).toEqual({
      verdict: "pass",
      findings: [
        {
          severity: "minor",
          text: "`test/workflows.test.ts:581`: the test reads the real folders. (criterion 5)",
        },
      ],
    });
  });

  it("collects tagged items above the verdict line", () => {
    expect(
      parseVerdict("- [blocking] a.ts:1 throws\n\nVerdict: 1 finding"),
    ).toEqual({
      verdict: "fail",
      findings: [{ severity: "blocking", text: "a.ts:1 throws" }],
    });
  });

  it("takes the first run of untagged items: blocking on a fail, minor on a pass", () => {
    const fail =
      "**Verdict**: `2 findings`\nFindings:\n- a.ts:1 throws\n- b.ts:2 leaks\nChecked:\n- pnpm test";
    expect(parseVerdict(fail).findings).toEqual([
      { severity: "blocking", text: "a.ts:1 throws" },
      { severity: "blocking", text: "b.ts:2 leaks" },
    ]);
    const pass = "Verdict: pass\n- naming could be clearer";
    expect(parseVerdict(pass).findings).toEqual([
      { severity: "minor", text: "naming could be clearer" },
    ]);
  });

  it.each([
    ["Verdict: pass", "pass"],
    ["**Verdict**: PASSED", "pass"],
    ["verdict: unknown — no branch", "unknown"],
    ["**Verdict**: `no findings`", "pass"],
    ["**Verdict**: `2 findings`, one blocks merging", "fail"],
    ["**Verdict**: `0 findings`", "pass"],
    ["Looks good to me", "unknown"],
    ["", "unknown"],
  ])("reads %j as %s", (text, verdict) => {
    expect(parseVerdict(text).verdict).toBe(verdict);
  });

  it.each([
    ["## Verdict: 3 findings (1 major, 2 minor)", "fail"],
    ["- Verdict: pass", "pass"],
    ["## Verdict\n\n**No findings.** Nothing blocks merging.", "pass"],
    [
      "## Verdict\n\n**5 findings, none blocks merging.** I found no bug.",
      "pass",
    ],
    [
      "The checks are done, so here is the final report.\n\n**Verdict:** no findings. All resolved.",
      "pass",
    ],
    [
      "# Review of `claude/gate-secrets` (78b82db5)\n\n**Verdict: 7 findings; merge after fixing 1, 2 and 3.**",
      "fail",
    ],
    [
      "I've finished the checks and I'm writing up the verdict now.\n\nVerdict: pass",
      "pass",
    ],
    [
      "I've finished checking.\n\n## Verdict\n\n**1 finding (Minor). Nothing blocks merging.**",
      "pass",
    ],
    ["**Verdict:** I found one Minor issue. Nothing blocks merging.", "pass"],
    ["**Verdict: 2 minor findings. Neither blocks merging.**", "pass"],
  ])("reads the real form %j as %s", (text, verdict) => {
    expect(parseVerdict(text).verdict).toBe(verdict);
  });

  it.each([
    ["All claims checked; the verdict: pass is below.", "unknown"],
    ["**Verdict: no blocking findings.**", "unknown"],
    ["**Verdict:** approve. I found 1 minor problem.", "unknown"],
    ["## Verdict\n\n**Merge after fixes: 2 findings.**", "unknown"],
    ["**Verdict:** 4 bugs: 2 major, 2 minor.", "unknown"],
    ["Verdict: 0 blocking findings, 2 notes", "unknown"],
    ["Findings\n\n**Review:** 2 findings", "unknown"],
  ])("does not guess a verdict from %j: %s", (text, verdict) => {
    expect(parseVerdict(text).verdict).toBe(verdict);
  });

  it.each([
    "1 finding, Minor. Nothing blocks merging.",
    "2 findings, neither blocks merging. All four earlier findings are resolved",
    "4 findings, and none blocks merging",
    "1 finding. It does not block merging.",
    "1 finding (Minor). It does not block merging.",
    "1 Minor finding, and it doesn't block merging. Nothing in this diff blocks switching the sweep on.",
    "4 findings, all test gaps or edge cases. **None blocks merging.**",
    "2 findings, neither blocks the merge.",
    "3 findings, none blocking.",
    "1 finding, which does not block merging. All five earlier findings are fixed, and I found no new defect in the fixes.",
    "5 findings (4 Important, 1 Minor), and none blocks merging. All three code defects need another process to hold the write lock.",
    "1 finding, Minor, doesn't block merging. I found no way it can resolve to the wrong repo.",
  ])("passes a counted verdict that says none blocks: %s", (line) => {
    expect(parseVerdict(`Verdict: ${line}`).verdict).toBe("pass");
  });

  it.each([
    "4 findings, and none blocks merging. I would fix 1 and 2 before the merge.",
    "4 findings, none blocks merging. Fix finding 1 before Q3 calls `schedule_item`",
    "6 findings, none blocks merging. I found nothing the move broke. Fix 1 before E6",
    "2 findings, both Important, neither blocks merging alone. Both come from the fix and should be fixed before merge.",
    "2 findings. Finding 1 blocks merging, because it breaks a rule. Finding 2 does not block.",
    "5 findings. One blocks merging: a one-line fix.",
    "3 findings; the first blocks merging",
    "5 findings. Finding 1 blocks merging. The other four don't block on their own",
    "2 findings. Finding 2 does not block merging.",
    "1 finding, and it blocks merging unless you accept the case explicitly.",
    "1 finding. It does not block merging, but fix it in this round.",
    "1 finding. It does not block merging on its own: it needs a running turn.",
    "2 findings, neither blocks merging. I'd settle finding 1 before the branch goes to the real server.",
    "3 findings. None blocks the merge. The first is a should-fix.",
    "2 findings, neither blocks merging. Two are missing tests that should be added before merge.",
    "2 findings, neither blocks merging. One blocks the release.",
    "2 findings",
  ])("fails a counted verdict that does not plainly clear: %s", (line) => {
    expect(parseVerdict(`Verdict: ${line}`).verdict).toBe("fail");
  });

  it("fails when a tagged item is blocking, whatever the verdict line says", () => {
    expect(
      parseVerdict(
        "Verdict: 1 finding. Nothing blocks merging.\n- [blocking] a.ts:1 throws",
      ).verdict,
    ).toBe("fail");
  });

  it("keeps an explicit pass or fail", () => {
    expect(parseVerdict("Verdict: pass\n- [blocking] x").verdict).toBe("pass");
    expect(parseVerdict("Verdict: fail. Nothing blocks merging.").verdict).toBe(
      "fail",
    );
  });

  it("reads the untagged findings of a cleared count as minor", () => {
    expect(
      parseVerdict(
        "Verdict: 2 findings, neither blocks merging.\n- a.ts:1 x\n- b.ts:2 y",
      ),
    ).toEqual({
      verdict: "pass",
      findings: [
        { severity: "minor", text: "a.ts:1 x" },
        { severity: "minor", text: "b.ts:2 y" },
      ],
    });
  });

  it.each([
    "They are still worth fixing before merge.",
    "I don't count these gaps as a blocking breach. I would still fix 1 to 4 before merge.",
  ])(
    "fails when the paragraph under the verdict asks for a fix: %s",
    (next) => {
      const text = `**Verdict:** 3 findings, none blocks merging.\n\n${next}`;
      expect(parseVerdict(text).verdict).toBe("fail");
    },
  );

  it("reads the findings of a result with a preamble from after the verdict line", () => {
    expect(
      parseVerdict(
        "Report.\n- ran pnpm test\n\nVerdict: 2 findings\n- a.ts:1 throws\n- b.ts:2 leaks",
      ),
    ).toEqual({
      verdict: "fail",
      findings: [
        { severity: "blocking", text: "a.ts:1 throws" },
        { severity: "blocking", text: "b.ts:2 leaks" },
      ],
    });
  });
});
