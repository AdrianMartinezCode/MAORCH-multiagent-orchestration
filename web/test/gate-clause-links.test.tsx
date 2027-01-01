// @vitest-environment jsdom
// A clause link keeps its file and line in the address, and the rules browser
// scrolls to that clause.
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClauseLink, clauseRoute } from "../src/components/GateBits.tsx";
import { RulesBrowser } from "../src/components/RulesBrowser.tsx";
import { RefreshContext } from "../src/hooks/useFetched.ts";
import { useRoute } from "../src/hooks/useRoute.ts";
import { formatRoute, parseRoute, type Route } from "../src/route.ts";
import { ref } from "./gate-fixtures.ts";

vi.mock("../src/api.ts", () => ({
  api: { gateRules: vi.fn(), gateRule: vi.fn() },
}));
const { api } = await import("../src/api.ts");

const GATE = "rules/core/gate.pl";
const OTHER = "rules/core/taint.pl";
const clauses = [
  [GATE, 304],
  [OTHER, 304],
  [OTHER, 12],
].map(([file, line], i) => ({
  ref: { ...ref(file as string, line as number), origin: "core" as const },
  text: `p(${i}).`,
  hasCut: false,
}));
const route: Route = {
  view: "gate",
  id: "rules",
  sub: "core",
  hash: `${GATE}:L304`,
};

let scrolled: string[] = [];
const original = Element.prototype.scrollIntoView;
beforeEach(() => {
  scrolled = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.id);
  };
  vi.mocked(api.gateRules).mockResolvedValue({
    version: { hash: "abc", files: {} },
    entities: [{ id: "core", kind: "core", label: "core", clauseCount: 3 }],
  } as never);
  vi.mocked(api.gateRule).mockResolvedValue({
    id: "core",
    kind: "core",
    label: "core",
    clauseCount: 3,
    files: [
      { path: GATE, hash: "a" },
      { path: OTHER, hash: "b" },
    ],
    clauses,
  } as never);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  Element.prototype.scrollIntoView = original;
  window.history.replaceState(null, "", "/");
});

describe("the address hash", () => {
  it("is appended to a formatted route", () => {
    expect(formatRoute(route)).toBe("/gate/rules/core#rules/core/gate.pl:L304");
  });

  it("is parsed into the route without the #", () => {
    expect(
      parseRoute("/gate/rules/core", "", "#rules/core/gate.pl:L304"),
    ).toEqual(route);
  });

  it("is written by navigate and read back", () => {
    const { result } = renderHook(() => useRoute());
    act(() => result.current[1](route));
    expect(window.location.hash).toBe("#rules/core/gate.pl:L304");
    const again = renderHook(() => useRoute());
    expect(again.result.current[0]).toEqual(route);
  });
});

describe("a clause link", () => {
  it("routes to the clause's file and line", () => {
    const c = { ...ref(GATE, 304), origin: "core" as const };
    expect(clauseRoute(c)).toEqual(route);
    const onOpen = vi.fn();
    render(<ClauseLink c={c} onOpen={onOpen} />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe(
      "/gate/rules/core#rules/core/gate.pl:L304",
    );
    fireEvent.click(link);
    expect(onOpen).toHaveBeenCalledWith(route);
  });
});

describe("the rules browser", () => {
  const browser = (hash: string) => (
    <RulesBrowser entity="core" rule={null} hash={hash} onRoute={vi.fn()} />
  );

  it("gives each clause an id of file and line", async () => {
    const { container } = render(browser(""));
    await screen.findByText("p(0).");
    expect([...container.querySelectorAll("article")].map((a) => a.id)).toEqual(
      [`${GATE}:L304`, `${OTHER}:L304`, `${OTHER}:L12`],
    );
  });

  it("scrolls to the clause of the file and line in the hash", async () => {
    render(browser(`${OTHER}:L304`));
    await waitFor(() => expect(scrolled).toEqual([`${OTHER}:L304`]));
  });

  it("scrolls an old-style line hash to the first clause at that line", async () => {
    render(browser("L304"));
    await waitFor(() => expect(scrolled).toEqual([`${GATE}:L304`]));
  });

  it("scrolls again for a new hash on the same entity", async () => {
    const view = render(browser(`${GATE}:L304`));
    await waitFor(() => expect(scrolled).toEqual([`${GATE}:L304`]));
    view.rerender(browser(`${OTHER}:L12`));
    await waitFor(() => expect(scrolled.at(-1)).toBe(`${OTHER}:L12`));
  });

  it("does not scroll again when a refetch brings the same rules", async () => {
    const first = await api.gateRule("core");
    vi.mocked(api.gateRule).mockReset();
    vi.mocked(api.gateRule).mockImplementation(async () =>
      structuredClone(first),
    );
    const at = (signal: number) => (
      <RefreshContext.Provider value={signal}>
        {browser(`${OTHER}:L304`)}
      </RefreshContext.Provider>
    );
    const view = render(at(0));
    await waitFor(() => expect(scrolled).toEqual([`${OTHER}:L304`]));
    await act(async () => view.rerender(at(1)));
    expect(api.gateRule).toHaveBeenCalledTimes(2);
    expect(scrolled).toEqual([`${OTHER}:L304`]);
  });

  it("scrolls to the new entity's clause for an old-style line hash", async () => {
    const core = await api.gateRule("core");
    vi.mocked(api.gateRule).mockImplementation(async (id: string) =>
      id === "core"
        ? core
        : {
            ...core,
            id,
            clauses: core.clauses.filter((c) => c.ref.file === OTHER),
          },
    );
    const of = (entity: string) => (
      <RulesBrowser
        entity={entity}
        rule={null}
        hash="L304"
        onRoute={vi.fn()}
      />
    );
    const view = render(of("core"));
    await waitFor(() => expect(scrolled).toEqual([`${GATE}:L304`]));
    view.rerender(of("taint"));
    await waitFor(() => expect(scrolled.at(-1)).toBe(`${OTHER}:L304`));
  });
});
