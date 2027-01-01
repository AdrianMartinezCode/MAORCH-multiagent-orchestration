// The parts every printed line of the log and of `run` is made of.
const BODY_WIDTH = 70;

/** Local wall-clock time, HH:MM:SS. */
export function clock(iso: string): string {
  return new Date(iso).toTimeString().slice(0, 8);
}

/** One line, quoted, cut to `BODY_WIDTH` characters. */
export function quote(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const cut =
    flat.length > BODY_WIDTH ? `${flat.slice(0, BODY_WIDTH - 1)}…` : flat;
  return `"${cut}"`;
}
