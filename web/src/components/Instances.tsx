import type { AgentDetails } from "../wire.ts";

type Instance = AgentDetails["instances"][number];

const state = (i: Instance) =>
  i.running ? "running" : i.pending > 0 ? `${i.pending} pending` : "idle";

/** The instance worktrees of an instantiated Claude agent (ADR 0051). */
export function Instances({
  instances,
  total,
}: {
  instances: Instance[];
  total: number;
}) {
  if (instances.length === 0) return null;
  return (
    <section aria-label="Instances">
      <h3>Instances</h3>
      <p className="hint">
        One git worktree per thread. <code>pnpm cli worktrees</code> shows what
        a sweep would do with each, without changing anything.
      </p>
      {total > instances.length && (
        <p className="hint">
          {`Showing ${instances.length} of ${total}: the ones with work first, then the most recent.`}
        </p>
      )}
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
          {instances.map((i) => (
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
    </section>
  );
}
