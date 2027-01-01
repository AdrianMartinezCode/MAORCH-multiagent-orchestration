/** Midnight UTC of the day of `now`, where a daily cap starts. */
export const startOfDay = (now: number): string =>
  `${new Date(now).toISOString().slice(0, 10)}T00:00:00.000Z`;
