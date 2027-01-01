/** The Monday (`YYYY-MM-DD`, UTC) of the ISO week an ISO time is in. */
export function weekOf(iso: string): string {
  const d = new Date(Date.parse(iso));
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  const monday = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() - sinceMonday,
  );
  return new Date(monday).toISOString().slice(0, 10);
}
