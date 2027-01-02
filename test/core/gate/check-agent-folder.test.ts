import { expect, it } from "vitest";
import { CheckAgentFolderQuery } from "../../../src/core/gate/queries/check-agent-folder/check-agent-folder.query.ts";
import { CheckAgentFolderUseCase } from "../../../src/core/gate/queries/check-agent-folder/check-agent-folder.use-case.ts";

it("answers as the rules do for the agent and the folder", () => {
  const check = new CheckAgentFolderUseCase({
    mayWorkIn: (agent, folder) => agent === "lead" && folder === "/repos/a",
  });
  const may = (agent: string, folder: string) =>
    check.execute(new CheckAgentFolderQuery(agent, folder));
  expect(may("lead", "/repos/a")).toBe(true);
  expect(may("lead", "/repos/b")).toBe(false);
  expect(may("ops", "/repos/a")).toBe(false);
});
