import { ExternalCallerExistsError } from "../../../src/core/external-caller/domain/errors/external-caller-exists.error.ts";
import type { ExternalCaller } from "../../../src/core/external-caller/domain/model/external-caller.ts";
import type { ExternalCallerRepository } from "../../../src/core/external-caller/ports/out/external-caller.repository.ts";

type Entry = { caller: ExternalCaller; token: string };

/** Behaves as `SqliteExternalCallerRepository`: see test/external-caller-repository.contract.test.ts. */
export class InMemoryExternalCallerRepository
  implements ExternalCallerRepository
{
  private readonly entries = new Map<string, Entry>();

  add(caller: ExternalCaller, token: string): void {
    if (this.entries.has(caller.name))
      throw new ExternalCallerExistsError(caller.name);
    this.entries.set(caller.name, { caller: { ...caller }, token });
  }

  get(name: string): ExternalCaller | null {
    const entry = this.entries.get(name);
    return entry ? { ...entry.caller } : null;
  }

  save(caller: ExternalCaller): void {
    const entry = this.entries.get(caller.name);
    if (!entry) return;
    const { lastSeenAt, canApprove, trustsAnswers } = caller;
    entry.caller = {
      ...entry.caller,
      canApprove,
      trustsAnswers,
      ...(lastSeenAt !== undefined && { lastSeenAt }),
    };
  }

  list(): ExternalCaller[] {
    return [...this.entries.values()]
      .map((e) => ({ ...e.caller }))
      .sort((a, b) => (a.name < b.name ? -1 : 1));
  }

  remove(name: string): boolean {
    return this.entries.delete(name);
  }

  byToken(token: string): ExternalCaller | null {
    const entry = [...this.entries.values()].find((e) => e.token === token);
    return entry ? { ...entry.caller } : null;
  }
}
