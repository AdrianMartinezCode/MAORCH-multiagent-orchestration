/** What a roll-up covers: everything, or one thread, agent or task. */
export type MetricsScope =
  | { kind: "all" }
  | { kind: "thread" | "agent" | "task"; id: string };

/** `all`, `thread:<id>`, `agent:<id>` or `task:<id>`; null for anything else. */
export function parseScope(raw: string | undefined): MetricsScope | null {
  if (raw === undefined || raw === "all") return { kind: "all" };
  const colon = raw.indexOf(":");
  const kind = raw.slice(0, colon);
  const id = raw.slice(colon + 1);
  if (colon < 0 || id === "") return null;
  if (kind === "thread" || kind === "agent" || kind === "task") {
    return { kind, id };
  }
  return null;
}
