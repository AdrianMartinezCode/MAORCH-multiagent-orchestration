// How the `pnpm cli evals` commands print a number; `-` when there is none.

export const percent = (x: number | null) =>
  x === null ? "-" : `${Math.round(x * 100)}`;

export const num = (x: number | null, digits = 1) =>
  x === null ? "-" : x.toFixed(digits);

export const usd = (x: number | null) =>
  x === null ? "-" : `$${x.toFixed(2)}`;
