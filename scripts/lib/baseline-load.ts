// Sends messages to a server, some at once, and reads the live events back.
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { sampleUsage, startServer, type Usage } from "./baseline-server.ts";
import { type Summary, summarize } from "./baseline-stats.ts";

export type LoadOptions = {
  /** Turns at once, one level each; 0 is the idle server. */
  levels: number[];
  rounds: number;
  idleSeconds: number;
  timeoutSeconds: number;
  /** A server that already runs; without it one is started and stopped here. */
  remote?: { url: string; token: string; agents: string[] };
  /** Sample memory and CPU; only possible for the server started here. */
  usage: boolean;
};

export type Level = {
  turns: number;
  rounds: number;
  /** The most turns seen running at once. */
  running: number;
  done: number;
  failed: number;
  pssMb: Usage["pssMb"] | null;
  rssMb: Usage["rssMb"] | null;
  cpuPercent: number | null;
  /** From `message_queued` to `turn_started`, as received here. */
  claimMs: Summary | null;
};

type Seen = {
  queued?: number;
  started?: number;
  ended?: number;
  status?: string;
  /** The type of its latest event. */
  last?: string;
};

type Event = {
  type: string;
  message?: { id: string };
  messageId?: string;
  status?: string;
};

/** The live events, by message id, each stamped when it arrives here. */
async function watch(url: string, headers: Record<string, string>) {
  const abort = new AbortController();
  const response = await fetch(`${url}/api/events`, {
    headers,
    signal: abort.signal,
  });
  if (!response.ok || !response.body) {
    throw new Error(`GET /api/events answered ${response.status}`);
  }
  const seen = new Map<string, Seen>();
  const take = (event: Event) => {
    const id = event.message?.id ?? event.messageId;
    if (id === undefined) return;
    const entry = seen.get(id) ?? {};
    seen.set(id, entry);
    const at = performance.now();
    entry.last = event.type;
    if (event.type === "message_queued") entry.queued ??= at;
    if (event.type === "turn_started") entry.started ??= at;
    // A released turn is delivered again: wait for its last end.
    if (event.type === "turn_finished" && event.status !== "released") {
      entry.ended = at;
      entry.status = event.status ?? "";
    }
  };
  let closed = false;
  const reading = (async () => {
    let buffer = "";
    const decoder = new TextDecoder();
    for await (const chunk of response.body as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        const data = block.split("\n").find((l) => l.startsWith("data: "));
        if (data) take(JSON.parse(data.slice(6)) as Event);
      }
    }
  })()
    .catch(() => {})
    .finally(() => {
      closed = true;
    });
  return {
    seen,
    async finished(ids: string[], timeoutSeconds: number): Promise<void> {
      const deadline = Date.now() + timeoutSeconds * 1000;
      while (!ids.every((id) => seen.get(id)?.ended !== undefined)) {
        if (closed) throw new Error("the event stream ended");
        if (Date.now() > deadline) {
          const got = ids.map((id) => seen.get(id)?.last ?? "nothing");
          throw new Error(
            `turns not finished after ${timeoutSeconds} s; last events: ${got.join(", ")}`,
          );
        }
        await sleep(50);
      }
    },
    async close(): Promise<void> {
      abort.abort();
      await reading;
    },
  };
}

function peak(turns: Seen[]): number {
  const edges = turns
    .flatMap((t) =>
      t.started === undefined || t.ended === undefined
        ? []
        : [
            { at: t.started, step: 1 },
            { at: t.ended, step: -1 },
          ],
    )
    .sort((a, b) => a.at - b.at || a.step - b.step);
  let running = 0;
  let most = 0;
  for (const edge of edges) {
    running += edge.step;
    most = Math.max(most, running);
  }
  return most;
}

export async function runLoad(
  options: LoadOptions,
  log: (line: string) => void,
): Promise<Level[]> {
  const most = Math.max(1, ...options.levels);
  // A static agent runs one turn at a time, so each turn at once needs its own.
  const own = Array.from({ length: most }, (_, i) => `bench-${i + 1}`);
  const server = options.remote ? undefined : await startServer(own, most);
  try {
    const { url, token } =
      options.remote ?? (server as NonNullable<typeof server>);
    const agents = options.remote?.agents ?? own;
    const headers = { authorization: `Bearer ${token}` };
    const events = await watch(url, headers);
    try {
      const send = async (to: string): Promise<string> => {
        const response = await fetch(`${url}/api/messages`, {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify({ to, body: "Infrastructure baseline run." }),
        });
        if (response.status !== 201) {
          throw new Error(`POST /api/messages answered ${response.status}`);
        }
        return ((await response.json()) as { id: string }).id;
      };
      // What starting up costs is not what an idle server costs.
      if (server) await sleep(3000);

      const levels: Level[] = [];
      for (const turns of options.levels) {
        log(`${turns} turn(s) at once: start ${new Date().toISOString()}`);
        const sampler =
          options.usage && server ? sampleUsage(server.pid) : undefined;
        const ids: string[] = [];
        let usage: Usage | undefined;
        try {
          if (turns === 0) await sleep(options.idleSeconds * 1000);
          for (let round = 0; turns > 0 && round < options.rounds; round++) {
            const sent = await Promise.all(
              Array.from({ length: turns }, (_, i) =>
                send(agents[i % agents.length] as string),
              ),
            );
            ids.push(...sent);
            await events.finished(sent, options.timeoutSeconds);
          }
        } finally {
          usage = sampler?.stop();
        }
        log(`${turns} turn(s) at once: end ${new Date().toISOString()}`);
        const mine = ids.map((id) => events.seen.get(id) as Seen);
        const done = mine.filter((t) => t.status === "done").length;
        levels.push({
          turns,
          rounds: turns === 0 ? 0 : options.rounds,
          running: peak(mine),
          done,
          failed: mine.length - done,
          pssMb: usage?.pssMb ?? null,
          rssMb: usage?.rssMb ?? null,
          cpuPercent: usage?.cpuPercent ?? null,
          claimMs: summarize(
            mine.flatMap((t) =>
              t.queued === undefined || t.started === undefined
                ? []
                : [t.started - t.queued],
            ),
          ),
        });
      }
      return levels;
    } finally {
      await events.close();
    }
  } catch (error) {
    // Only of the temporary server: why it failed is nowhere else.
    if (server) log(`the server printed:\n${server.output()}`);
    throw error;
  } finally {
    await server?.stop();
  }
}
