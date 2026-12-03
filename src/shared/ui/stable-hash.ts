/**
 * 32-bit FNV-1a over Unicode code points: the same value on every run, browser and server. Used
 * to pick generated artwork (avatars, trip covers) and colours deterministically. Not for security.
 */
/** Băm chuỗi thành số ổn định. */
export function stableHash(text: string): number {
  let hash = 0x811c9dc5;
  for (const char of text) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
