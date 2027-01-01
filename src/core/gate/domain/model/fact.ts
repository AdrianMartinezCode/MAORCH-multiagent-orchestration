// What the gate's rules see of the world.

/** A value the gate's rules see: strings become atoms, arrays become lists. */
export type PlValue = string | number | PlValue[];

/** A fact the gate's rules see: `name(args...)`. */
export type Fact = { name: string; args: PlValue[] };
