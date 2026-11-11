// Bank payouts need the account holder's name to match the player's legal
// name (decision S2). Banks return names in different orders and cases, with
// middle names or initials, so this compares words, not the whole string.

function words(name: string): string[] {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1);
}

/**
 * True when at least two words of the shorter name appear in the longer one
 * (or the only word, for a one-word name). "Ada Okafor" matches
 * "OKAFOR ADA NGOZI"; "Ada Bello" does not.
 */
export function namesMatch(legalName: string, bankName: string): boolean {
  const a = words(legalName);
  const b = words(bankName);
  if (a.length === 0 || b.length === 0) return false;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  const found = shorter.filter((word) => longer.includes(word)).length;
  return found >= Math.min(2, shorter.length);
}
