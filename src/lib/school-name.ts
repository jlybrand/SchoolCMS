/**
 * A school's name split for a phone's header (Jason, 2026-12-11): the place on one line, the level
 * on the next — "Summerville" / "High School". Null when the name does not END in a level
 * ("Givhans School of Discovery", the district), or when the level is all there is.
 *
 * PURE. The header prints both parts with a space between, so the name reads as one to a screen
 * reader and on a wide screen; only the phone's CSS puts the level on its own line.
 */
const LEVEL = /^(.*\S)\s+((?:elementary|middle|high)(?:\s+school)?)$/i

export const splitSchoolName = (name: string): { place: string; level: string } | null => {
  const match = LEVEL.exec(name.trim())
  return match?.[1] && match[2] ? { place: match[1], level: match[2] } : null
}
