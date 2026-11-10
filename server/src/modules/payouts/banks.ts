import type { Bank, PayoutProvider } from '../../providers/payout/payout.provider.js';

// The bank list players choose from (M5): every bank Flutterwave supports for
// Nigeria, tidied for people, with the most-used banks first.

/** Shown first, in this order, with the names players know (owner's list). */
export const PINNED: readonly { code: string; name: string }[] = [
  { code: '100004', name: 'OPay' },
  { code: '100033', name: 'PalmPay' },
  { code: '090405', name: 'Moniepoint' },
  { code: '090267', name: 'Kuda' },
  { code: '058', name: 'GTBank' },
  { code: '044', name: 'Access Bank' },
  { code: '057', name: 'Zenith Bank' },
  { code: '011', name: 'First Bank' },
  { code: '033', name: 'UBA' },
];

/**
 * Hidden: old mobile-wallet codes of big banks, which players mistake for the
 * bank itself, and a test entry. The bank's own code stays in the list.
 */
const HIDDEN = new Set([
  '999', '999999', // NIP Virtual Bank (test)
  '999001', // CBN_TSA: the government's treasury account, not for players
  '322', '100018', // ZenithMobile
  '315', '100009', // GTMobile
  '309', '100014', // FBNMobile
  '323', '100013', // Access Money, AccessMobile
  '100052', // Beta-Access Yello
  '318', '100019', // Fidelity Mobile
  '307', '100030', // EcoMobile
  '326', // Sterling Mobile
  '304', // Stanbic Mobile Money
]);

/** Kept in capitals when tidying names. */
const ACRONYMS = new Set(['MFB', 'MFBANK', 'UBA', 'FCMB', 'NPF', 'GTB', 'NIP', 'LBIC', 'FBN', 'CEMCS', 'ASO', 'IBTC', 'BOI', 'ABU', 'FSDH', 'NIRSAL', 'PHB', 'SME']);

/** Joining words written in lower case inside a name. */
const SMALL_WORDS = new Set(['OF', 'FOR', 'AND', 'THE']);
/** Ordinary words sometimes sent in capitals inside a normal name. */
const COMMON_WORDS = new Set(['MICROFINANCE', 'BANK', 'MORTGAGE', 'MERCHANT', 'FINANCE', 'SAVINGS']);

export interface PlayerBank {
  code: string;
  name: string;
  /** 1 to 9 for the pinned banks, in order; null for the rest. */
  pinned: number | null;
}

/** "GTBank Plc" → "GTBank", "PALMCOAST MICROFINANCE BANK" → "Palmcoast Microfinance Bank". */
export function tidyName(raw: string): string {
  const words = raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\s,]+(plc|limited|ltd\.?|nigeria limited)$/i, '')
    .split(' ');
  // All capitals with a long word ("PALMCOAST MICROFINANCE BANK") is shouting;
  // short all-capitals names ("TCF MFB") are acronyms and stay as they are.
  const shouting = raw === raw.toUpperCase() && /[A-Z]{5}/.test(raw);
  return words
    .map((word, index) => {
      if (ACRONYMS.has(word.toUpperCase().replace(/[^A-Z]/g, ''))) return word.toUpperCase();
      if (COMMON_WORDS.has(word)) return word.charAt(0) + word.slice(1).toLowerCase();
      if (!shouting || !/^[A-Z]+$/.test(word)) return word;
      if (index > 0 && SMALL_WORDS.has(word)) return word.toLowerCase();
      if (word.length <= 3) return word;
      return word.charAt(0) + word.slice(1).toLowerCase();
    })
    .join(' ');
}

/** When two codes share a name, the 6-digit (NIP) code is the current one. */
function better(a: Bank, b: Bank): Bank {
  const nip = (bank: Bank) => /^[0-9]{6}$/.test(bank.code);
  if (nip(a) !== nip(b)) return nip(a) ? a : b;
  return a.code.length >= b.code.length ? a : b;
}

export function playerBanks(raw: readonly Bank[]): PlayerBank[] {
  const byName = new Map<string, Bank>();
  for (const bank of raw) {
    if (HIDDEN.has(bank.code)) continue;
    const pin = PINNED.find((p) => p.code === bank.code);
    const name = pin ? pin.name : tidyName(bank.name);
    const key = name.toLowerCase();
    const seen = byName.get(key);
    byName.set(key, seen ? better(seen, { code: bank.code, name }) : { code: bank.code, name });
  }
  const list = [...byName.values()].map((bank) => {
    const index = PINNED.findIndex((p) => p.code === bank.code);
    return { code: bank.code, name: bank.name, pinned: index === -1 ? null : index + 1 };
  });
  return list.sort((a, b) => {
    if (a.pinned !== null || b.pinned !== null) return (a.pinned ?? 99) - (b.pinned ?? 99);
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });
}

/** The name players see for a bank code (stored on their payout account). */
export function playerBankName(raw: readonly Bank[], code: string): string | null {
  const pin = PINNED.find((p) => p.code === code);
  if (pin) return pin.name;
  const bank = raw.find((b) => b.code === code);
  return bank ? tidyName(bank.name) : null;
}

const TTL_MS = 24 * 3600_000;

/**
 * Flutterwave's list, cached for 24 hours per provider. If Flutterwave can't
 * be reached, the last good copy is used; only a first fetch can fail.
 */
export class BankDirectory {
  private readonly cache = new Map<string, { at: number; list: Bank[] }>();
  private readonly inFlight = new Map<string, Promise<Bank[]>>();

  constructor(private readonly now: () => number = Date.now) {}

  async raw(provider: PayoutProvider): Promise<Bank[]> {
    const cached = this.cache.get(provider.name);
    if (cached && this.now() - cached.at < TTL_MS) return cached.list;
    const pending = this.inFlight.get(provider.name);
    if (pending) return pending;
    const fetching = provider
      .listBanks()
      .then((list) => {
        if (!list.length) throw new Error('empty bank list');
        this.cache.set(provider.name, { at: this.now(), list });
        return list;
      })
      .catch((error: unknown) => {
        if (cached) return cached.list; // stale but good
        throw error;
      })
      .finally(() => this.inFlight.delete(provider.name));
    this.inFlight.set(provider.name, fetching);
    return fetching;
  }
}
