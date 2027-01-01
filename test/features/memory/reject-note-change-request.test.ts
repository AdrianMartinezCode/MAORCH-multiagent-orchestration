import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { mapErrors } from "../../../src/adapters/in/http/error.mapper.ts";
import { RejectNoteChangeRequest } from "../../../src/features/memory/adapters/in/http/reject-note-change.request.ts";

describe("RejectNoteChangeRequest", () => {
  it("gives no reason for a body without one", () => {
    for (const body of [null, "no", 5, ["a"], {}]) {
      const command = RejectNoteChangeRequest.parse(body).toCommand("c1");
      expect(command).toMatchObject({ id: "c1" });
      expect(command.reason).toBeUndefined();
    }
    expect(
      RejectNoteChangeRequest.parse({ reason: "why" }).toCommand("c1"),
    ).toMatchObject({ id: "c1", reason: "why" });
  });

  it("refuses a reason that is not a string with today's 400", async () => {
    const app = new Hono();
    mapErrors(app);
    app.post("/", async (c) =>
      c.json(RejectNoteChangeRequest.parse(await c.req.json()).toCommand("c1")),
    );
    for (const reason of [5, null]) {
      const res = await app.request("/", {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: 'expected JSON { "reason"?: string }',
      });
    }
  });
});
