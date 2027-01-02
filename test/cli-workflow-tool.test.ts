import { expect, it } from "vitest";
import {
  parse,
  runOptions,
  serveOptions,
} from "../src/adapters/in/cli/arguments.ts";

it("reads --workflow-tool as a list of ids for run and serve", () => {
  for (const options of [runOptions, serveOptions]) {
    const read = (argv: string[]) => options(parse(argv).values);
    expect(read(["x", "--workflow-tool", "lead,planner"])).toMatchObject({
      workflowTool: ["lead", "planner"],
    });
    expect(read(["x", "--workflow-tool", "*"])).toMatchObject({
      workflowTool: ["*"],
    });
    // Nobody: without the option it is everybody it is for.
    expect(read(["x", "--workflow-tool", "none"])).toMatchObject({
      workflowTool: [],
    });
    expect(read(["x"])).not.toHaveProperty("workflowTool");
  }
});
