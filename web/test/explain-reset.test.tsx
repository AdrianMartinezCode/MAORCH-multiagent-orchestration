// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExplainForm } from "../src/components/ExplainForm.tsx";
import { decision } from "./gate-fixtures.ts";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const field = (name: string) =>
  screen.getByRole("textbox", { name }) as HTMLTextAreaElement;
const select = () =>
  screen.getByRole("combobox", { name: "Agent" }) as HTMLSelectElement;

describe("ExplainForm reset", () => {
  it("restores the agent, action and facts of the decision", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          JSON.stringify(
            decision({ id: 18, agent: "lead", action: "a1", facts: ["f1"] }),
          ),
        ),
    );
    render(
      <ExplainForm
        agents={["builder", "lead"]}
        query={{ from: "18" }}
        onRoute={vi.fn()}
      />,
    );
    const reset = await screen.findByRole("button", {
      name: "Reset to decision #18",
    });
    fireEvent.change(select(), { target: { value: "builder" } });
    fireEvent.change(field("Action term"), { target: { value: "a2" } });
    fireEvent.change(field("Decision facts"), { target: { value: "f2" } });
    fireEvent.click(reset);
    await waitFor(() => {
      expect(select().value).toBe("lead");
      expect(field("Action term").value).toBe("a1");
      expect(field("Decision facts").value).toBe("f1");
    });
  });
});
