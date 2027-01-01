import { hostname } from "node:os";
import type { RunProcessGateway } from "../../../ports/out/run-process.gateway.ts";
import { pidAlive } from "./pid-alive.ts";
import { pidStartedAt } from "./pid-started-at.ts";

export class NodeRunProcessGateway implements RunProcessGateway {
  readonly pid = process.pid;
  readonly host = hostname();

  alive(pid: number): boolean {
    return pidAlive(pid);
  }

  startedAt(pid: number): number | null {
    return pidStartedAt(pid);
  }
}
