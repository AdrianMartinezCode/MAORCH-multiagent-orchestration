import { useEffect, useRef, useState } from "react";
import { api } from "../api.ts";
import type { AgentInstance } from "../wire.ts";

const state = (i: AgentInstance) =>
  i.running ? "running" : i.pending > 0 ? `${i.pending} pending` : "idle";

/** The rows once loaded; `error` when the last load failed. */
type Loaded = { rows?: AgentInstance[]; error?: string };

/**
 * The instance worktrees of a Claude agent (ADR 0051). The server reads git
 * for each of them, which is slow for hundreds, so the list is asked for when
 * the section is opened, and again when `fresh` changes while it is open, but
 * never while an earlier load is still running (ADR 0178).
 */
export function Instances({
  agent,
  fresh,
}: {
  agent: string;
  /** Changes whenever the agent's details are fetched again. */
  fresh: unknown;
}) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<Loaded>({});
  const loading = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `fresh` is the refresh signal, not a value read here.
  useEffect(() => {
    if (!open || loading.current) return;
    loading.current = true;
    api.instances(agent).then(
      (rows) => {
        loading.current = false;
        setLoaded({ rows });
      },
      (e: unknown) => {
        loading.current = false;
        setLoaded({ error: e instanceof Error ? e.message : String(e) });
      },
    );
  }, [open, agent, fresh]);

  return (
    <section aria-label="Instances">
      <details
        className="instances"
        onToggle={(e) => setOpen(e.currentTarget.open)}
      >
        <summary>Instances</summary>
        <p className="hint">
          One git worktree per thread. <code>pnpm cli worktrees --prune</code>{" "}
          removes idle ones with nothing new.
        </p>
        {loaded.rows ? (
          loaded.rows.length === 0 ? (
            <p className="hint">No instances.</p>
          ) : (
            <table className="grid">
              <thead>
                <tr>
                  <th>thread</th>
                  <th>state</th>
                  <th>branch</th>
                  <th>ahead</th>
                  <th>changes</th>
                </tr>
              </thead>
              <tbody>
                {loaded.rows.map((i) => (
                  <tr key={i.thread}>
                    <td>{i.thread}</td>
                    <td>{state(i)}</td>
                    <td>
                      <code>{i.branch}</code>
                    </td>
                    <td>{i.ahead ?? "?"}</td>
                    <td>{i.dirty ? "uncommitted" : "clean"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : loaded.error ? (
          <p className="hint">Could not load instances: {loaded.error}</p>
        ) : (
          open && <p className="hint">Loading instances…</p>
        )}
      </details>
    </section>
  );
}
