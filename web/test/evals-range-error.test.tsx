// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EvalsView } from "../src/components/EvalsView.tsx";
import { AgentEvals } from "../src/components/evals/AgentEvals.tsx";
import { RANGE_LABEL, rateFrom } from "../src/evals.ts";
import { weekStart } from "../src/evals-view.ts";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const total = {
  week: "all",
  tasks: 12,
  canceled: 0,
  success: { ...rateFrom(9, 12), failed: 3 },
  rating: {
    ...rateFrom(0, 0),
    good: 0,
    mixed: 0,
    bad: 0,
    auto: { good: 0, mixed: 0, bad: 0 },
  },
  efficiency: {
    costPerSuccessUsd: 0.5,
    turnsPerTask: 8,
    toolCallsPerTask: 20,
    medianWallSeconds: 60,
  },
};
const card = {
  target: "builder",
  profile: "coder",
  dimensions: ["success", "rating", "efficiency"],
  total,
  weeks: [{ ...total, week: weekStart(Date.now()) }],
  versions: [],
};

/**
 * Scorecards load until `server.down` is set, then answer 500. Nothing else
 * fails: a section still loading then would show an alert of its own.
 */
const serve = () => {
  const server = { down: false };
  vi.stubGlobal("fetch", async (url: string) =>
    server.down && url.includes("/evals/scorecards")
      ? new Response(JSON.stringify({ error: "boom" }), { status: 500 })
      : new Response(
          JSON.stringify({
            since: null,
            bucket: "week",
            scorecards: [card],
            errors: [],
          }),
        ),
  );
  return server;
};

const expectStaleError = () =>
  waitFor(() => {
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Couldn't load evals");
    expect(alert.textContent).toContain(`Showing ${RANGE_LABEL["8w"]}`);
  });

describe("a range that fails to load", () => {
  it("says on the agent page which range is still shown", async () => {
    const server = serve();
    render(<AgentEvals target="builder" name="Builder" />);
    const radio = await screen.findByRole("radio", {
      name: RANGE_LABEL["4w"],
    });
    server.down = true;
    fireEvent.click(radio);
    await expectStaleError();
  });

  it("says on the Evals page which range is still shown", async () => {
    const server = serve();
    const page = (query?: Record<string, string>) => (
      <EvalsView
        sub=""
        detail={null}
        query={query}
        teams={[]}
        names={{ builder: "Builder" }}
        onRoute={() => {}}
      />
    );
    const { rerender } = render(page());
    await screen.findAllByText("Builder");
    server.down = true;
    rerender(page({ range: "4w" }));
    await expectStaleError();
  });
});
