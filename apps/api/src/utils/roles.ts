/** Splits the (possibly comma-separated) role string into trimmed roles. */
export const parseRoles = (role: string | null | undefined): string[] =>
  (role ?? '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);

/** True when the user's role string includes any of the given roles. */
export const hasRole = (
  role: string | null | undefined,
  ...wanted: string[]
): boolean => {
  const held = parseRoles(role);
  return wanted.some((w) => held.includes(w));
};
