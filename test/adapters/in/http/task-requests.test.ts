import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vitest";
import { CreateTaskRequest } from "../../../../src/adapters/in/http/task/create-task.request.ts";
import { ReplyTaskRequest } from "../../../../src/adapters/in/http/task/reply-task.request.ts";
import { CreateTaskCommand } from "../../../../src/core/task/commands/create-task/create-task.command.ts";
import { ReplyTaskCommand } from "../../../../src/core/task/commands/reply-task/reply-task.command.ts";

const CREATE =
  'expected JSON { "agent": string, "input": string, "workspace"?: string }';
const MESSAGE = 'expected JSON { "message": string }';
const ASKED = "asked must be an integer";

/** What the client gets for a body that `parse` refuses. */
async function refusal(parse: () => unknown) {
  try {
    parse();
  } catch (e) {
    if (!(e instanceof HTTPException)) throw e;
    const response = e.getResponse();
    return {
      status: response.status,
      type: response.headers.get("content-type"),
      body: await response.json(),
    };
  }
  throw new Error("the body was not refused");
}

const refused = (error: string) => ({
  status: 400,
  type: expect.stringContaining("application/json"),
  body: { error },
});

describe("CreateTaskRequest", () => {
  const command = (body: unknown) =>
    CreateTaskRequest.parse(body).toCommand("human");

  it("makes an http command of the caller, the agent and the input", () => {
    expect(command({ agent: "worker", input: "do it" })).toStrictEqual(
      new CreateTaskCommand("human", "worker", "do it", "http", undefined),
    );
  });

  it("keeps the workspace", () => {
    expect(
      command({ agent: "worker", input: "do it", workspace: "/x" }),
    ).toStrictEqual(
      new CreateTaskCommand("human", "worker", "do it", "http", "/x"),
    );
  });

  it("counts an empty workspace as none", () => {
    expect(
      command({ agent: "worker", input: "do it", workspace: "" }),
    ).toStrictEqual(
      new CreateTaskCommand("human", "worker", "do it", "http", undefined),
    );
  });

  it.each([
    ["an empty input", "worker", ""],
    ["a blank input", "worker", " "],
    ["an empty agent", "", "do it"],
  ])("accepts %s, which is for the core to judge", (_name, agent, input) => {
    expect(command({ agent, input })).toStrictEqual(
      new CreateTaskCommand("human", agent, input, "http", undefined),
    );
  });

  it("ignores extra keys", () => {
    const body = {
      agent: "worker",
      input: "do it",
      caller: "boss",
      origin: "tool",
      budgetUsd: 9,
    };
    expect(command(body)).toStrictEqual(
      new CreateTaskCommand("human", "worker", "do it", "http", undefined),
    );
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["an array", []],
    ["a string", "do it"],
    ["a number", 1],
    ["an empty object", {}],
    ["a missing agent", { input: "do it" }],
    ["a missing input", { agent: "worker" }],
    ["a number as agent", { agent: 1, input: "do it" }],
    ["a null input", { agent: "worker", input: null }],
    ["a number as workspace", { agent: "worker", input: "i", workspace: 1 }],
    ["a null workspace", { agent: "worker", input: "i", workspace: null }],
  ])("refuses %s", async (_name, body) => {
    expect(await refusal(() => CreateTaskRequest.parse(body))).toEqual(
      refused(CREATE),
    );
  });
});

describe("ReplyTaskRequest", () => {
  const command = (body: unknown) =>
    ReplyTaskRequest.parse(body).toCommand("human", "t_1");

  it("makes an http command of the caller, the task and the message", () => {
    expect(command({ message: "yes" })).toStrictEqual(
      new ReplyTaskCommand("human", "t_1", "yes", "http", undefined),
    );
  });

  it.each([3, 0, -1, 1e300])("keeps asked %s", (asked) => {
    expect(command({ message: "yes", asked })).toStrictEqual(
      new ReplyTaskCommand("human", "t_1", "yes", "http", asked),
    );
  });

  it("keeps the spaces around the message", () => {
    expect(command({ message: "  yes  " })).toStrictEqual(
      new ReplyTaskCommand("human", "t_1", "  yes  ", "http", undefined),
    );
  });

  it("ignores extra keys", () => {
    const body = { message: "yes", taskId: "t_2", caller: "boss" };
    expect(command(body)).toStrictEqual(
      new ReplyTaskCommand("human", "t_1", "yes", "http", undefined),
    );
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["an array", []],
    ["an empty object", {}],
    ["an empty message", { message: "" }],
    ["a blank message", { message: "  " }],
    ["a number as message", { message: 1 }],
    ["a blank message before a wrong asked", { message: " ", asked: "1" }],
  ])("refuses %s", async (_name, body) => {
    expect(await refusal(() => ReplyTaskRequest.parse(body))).toEqual(
      refused(MESSAGE),
    );
  });

  it.each([
    ["a string", "1"],
    ["a fraction", 1.5],
    ["null", null],
    ["infinite", Number.POSITIVE_INFINITY],
  ])("refuses an asked that is %s", async (_name, asked) => {
    expect(
      await refusal(() => ReplyTaskRequest.parse({ message: "yes", asked })),
    ).toEqual(refused(ASKED));
  });
});
