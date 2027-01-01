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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ExplainForm agent", () => {
  it("sends the first agent when the agents arrive after the first render", async () => {
    const posted: { agent: string }[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/api/gate/explain")
        posted.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ error: "no stub" }), {
        status: 500,
      });
    });
    const onRoute = vi.fn();
    const { rerender } = render(
      <ExplainForm agents={[]} query={{}} onRoute={onRoute} />,
    );
    rerender(
      <ExplainForm
        agents={["builder", "lead"]}
        query={{}}
        onRoute={onRoute}
      />,
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Action term" }), {
      target: { value: "tool('Bash',bash('ls','ls'))" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Explain" }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]?.agent).toBe("builder");
  });
});
