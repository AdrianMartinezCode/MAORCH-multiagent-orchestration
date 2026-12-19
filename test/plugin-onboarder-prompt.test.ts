// The land preconditions the onboarder tells the human about (ADR 0161). The
// agent cannot inspect the target checkout, so its prompt must name the steps
// and wait for the human's confirmation before it calls land_plugin.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PROMPT = readFileSync(
  join(import.meta.dirname, "..", "agents", "plugin-onboarder", "agent.md"),
  "utf8",
);

/** The text of one numbered step, up to the next numbered step. */
function step(n: number): string {
  const m = PROMPT.match(
    new RegExp(`^${n}\\. [\\s\\S]*?(?=^\\d+\\. |^Report:)`, "m"),
  );
  if (!m) throw new Error(`no step ${n}`);
  return m[0];
}

describe("plugin onboarder prompt: land preconditions", () => {
  const review = step(5);
  const land = step(6);

  it("review ask names the separate branch the human creates, with commands", () => {
    expect(review).toMatch(/separate branch/i);
    expect(review).toMatch(/git switch -c|git checkout -b/);
    expect(review).toMatch(/own task branch|its own branch/i);
  });

  it("review ask names the untracked files rule, with .git/info/exclude", () => {
    expect(review).toMatch(/untracked/i);
    expect(review).toContain(".git/info/exclude");
    expect(review).toContain("git status");
  });

  it("asks the human to confirm the steps before land_plugin", () => {
    expect(review).toMatch(/confirm/i);
    expect(land).toMatch(/only after the human confirm/i);
  });

  it("offers the PR path and no land approval when the human cannot", () => {
    expect(review).toMatch(/cannot/i);
    expect(review).toMatch(/pull request|PR/);
    expect(review).toMatch(/do not ask for the land approval/i);
    expect(review).toMatch(/new task/i);
  });

  it("does not add a fast-forward or main-landing path", () => {
    expect(review + land).not.toMatch(
      /fast-forward|--ff|land on main|onto main/i,
    );
  });
});
