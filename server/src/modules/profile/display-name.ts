import type { CountryConfig } from '../config/config.schema.js';

const ALLOWED = /^[\p{L}\p{N} ._]+$/u;
const GENERATED_STYLE = /^player\s*\d+$/i;

export function cleanName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function longestDigitRun(name: string): number {
  return Math.max(0, ...(name.match(/\p{N}+/gu) ?? []).map((run) => run.length));
}

/** Names are public on leaderboards, so a phone number must never fit. */
export function isAcceptableName(name: string, rules: CountryConfig['display_names']): boolean {
  if (name.length < rules.min_length || name.length > rules.max_length) return false;
  if (!ALLOWED.test(name)) return false;
  if (longestDigitRun(name) > rules.max_digit_run) return false;
  if (GENERATED_STYLE.test(name)) return false;
  const lower = name.toLowerCase();
  return !rules.blocked_words.some((word) => lower.includes(word));
}
