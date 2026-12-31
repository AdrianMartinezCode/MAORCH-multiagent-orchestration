import { expect, it } from "vitest";
import { subscribeTool } from "../../../../src/adapters/in/mcp/subscription/subscribe.tool.ts";
import type { SubscribeCommand } from "../../../../src/core/subscription/commands/subscribe/subscribe.command.ts";

/** Calls the tool over a port that records what it is asked. */
function call(args: Record<string, unknown>) {
  const asked: SubscribeCommand[] = [];
  const subscribe = {
    execute(command: SubscribeCommand) {
      asked.push(command);
      return { target: command.target, level: command.level, createdAt: "" };
    },
  };
  const result = subscribeTool.call(
    { subscriptions: { subscribe } },
    "external:term",
    args,
    "s1",
  );
  return { asked, result };
}

it("passes a padded target on as given, for the text of a refusal", async () => {
  const { asked, result } = call({ target: " x " });
  await result;
  expect(asked.map((c) => [c.target, c.level])).toEqual([
    [" x ", "actionable"],
  ]);
});

it("refuses a level that is no level, null included", async () => {
  for (const level of [null, "some", 1]) {
    const { asked, result } = call({ target: "t_1", level });
    await expect(result).rejects.toThrow("'level' must be actionable or all");
    expect(asked).toEqual([]);
  }
});
