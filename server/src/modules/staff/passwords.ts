import { randomBytes } from 'node:crypto';

// Staff password rules (owner, 2026-11-11): at least 12 characters and not a
// common password. Shown on screen, checked here.

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 200;

/**
 * Passwords that appear at the top of breach lists, plus local and product
 * words. A password is refused if, ignoring case and any digits or symbols
 * added at the ends, it is one of these.
 */
const COMMON = new Set([
  'password', 'passw0rd', 'p@ssword', 'p@ssw0rd', 'password1', 'passwordpassword', 'qwerty', 'qwertyuiop', 'qwerty123',
  'asdfghjkl', 'zxcvbnm', 'azerty', 'letmein', 'welcome', 'welcome1', 'admin', 'administrator', 'adminadmin', 'root', 'toor',
  'iloveyou', 'monkey', 'dragon', 'football', 'baseball', 'soccer', 'master', 'superman', 'batman', 'trustno1', 'shadow',
  'sunshine', 'princess', 'starwars', 'whatever', 'freedom', 'michael', 'jennifer', 'jordan', 'hunter', 'ranger', 'buster',
  'charlie', 'thomas', 'robert', 'daniel', 'jessica', 'ashley', 'computer', 'internet', 'secret', 'changeme', 'changeit',
  'default', 'login', 'access', 'mustang', 'harley', 'killer', 'pepper', 'ginger', 'hello', 'helloworld', 'abc', 'abcdef',
  'abcdefgh', 'abcdefghijkl', 'temp', 'temporary', 'test', 'testing', 'tester', 'guest', 'user', 'username', 'staff',
  'security', 'secure', 'god', 'jesus', 'jesuschrist', 'blessed', 'blessing', 'faith', 'love', 'lovely', 'money', 'nigeria',
  'naija', 'lagos', 'abuja', 'chelsea', 'arsenal', 'manchester', 'manutd', 'liverpool', 'barcelona', 'realmadrid', 'mtn',
  'glo', 'airtel', 'opay', 'palmpay', 'kuda', 'moniepoint', 'flutterwave', 'paystack', 'globerush', 'globe', 'rush',
  'globerushadmin', 'puzzle', 'puzzles', 'winner', 'success', 'family', 'mother', 'father', 'summer', 'winter', 'spring',
  'autumn', 'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november',
  'december', 'monday', 'friday', 'sunday', 'computer1', 'samsung', 'iphone', 'android', 'google', 'facebook', 'whatsapp',
  'instagram', 'twitter', 'linkedin', 'microsoft', 'windows', 'apple', 'oracle', 'cisco', 'qazwsx', 'qazwsxedc', '1q2w3e4r',
  '1qaz2wsx', 'zaq12wsx', 'asdf', 'asdfasdf', 'aaaaaaaa', 'iloveyou1', 'loveyou', 'babygirl', 'lovers', 'friends', 'flower',
  'banana', 'orange', 'chocolate', 'cookie', 'cheese', 'pokemon', 'naruto', 'matrix', 'diamond', 'silver', 'golden', 'yellow',
]);

/** Ends a password often gets padded with: digits and symbols. */
function core(password: string): string {
  return password.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '');
}

function isSequence(password: string): boolean {
  const lower = password.toLowerCase();
  if (/^(.)\1+$/.test(lower)) return true; // one character repeated
  if (/^(.{1,4})\1+$/.test(lower)) return true; // a short chunk repeated, e.g. abcabcabcabc
  const steps = [...lower].map((c, i, all) => (i === 0 ? 0 : c.charCodeAt(0) - all[i - 1]!.charCodeAt(0))).slice(1);
  return steps.every((s) => s === 1) || steps.every((s) => s === -1); // abcdef..., 123456..., 987654...
}

/**
 * Why a new password isn't allowed, as a code the console explains, or null.
 * `email` and `current` (the password being replaced) are refused inside it.
 */
export function passwordProblem(password: string, context: { email?: string; current?: string } = {}): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return 'password_too_short';
  if (password.length > MAX_PASSWORD_LENGTH) return 'password_too_long';
  if (/^\s|\s$/.test(password)) return 'password_spaces_at_ends';
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || COMMON.has(core(password)) || isSequence(password) || /^\d+$/.test(password)) return 'password_too_common';
  const name = context.email?.split('@')[0]?.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (name && name.length >= 4 && lower.replace(/[^a-z0-9]/g, '').includes(name)) return 'password_has_name';
  if (context.current !== undefined && password === context.current) return 'password_same';
  return null;
}

/** A random temporary password: 20 characters, which the person must change at first sign-in. */
export function temporaryPassword(): string {
  return randomBytes(15).toString('base64url');
}
