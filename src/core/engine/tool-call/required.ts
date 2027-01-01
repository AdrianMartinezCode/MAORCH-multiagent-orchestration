/** A value an earlier step of the chain fills in; throws when none did. */
export function required<T>(value: T | null | undefined, name: string): T {
  if (value === undefined || value === null) {
    throw new Error(`no '${name}': no earlier step of the chain set it`);
  }
  return value;
}
