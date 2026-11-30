// Version of the LIVE simulation semantics, independent of pack and wire schema.
// Bump this identifier whenever a change alters deterministic game outcomes
// (formula, ordering, RNG, command semantics). Do not reuse an old identifier.
// Technical refactors preserving outcomes need no bump.
// This is a deliberate compatibility declaration, not an automatic code hash.
export const CURRENT_RULESET_VERSION = 'orbis-integrated-dev-1';

export function isCurrentRuleset(version: unknown): version is string {
  return version === CURRENT_RULESET_VERSION;
}
