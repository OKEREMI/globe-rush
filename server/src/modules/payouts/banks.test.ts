import { describe, expect, it } from 'vitest';
import type { Bank, PayoutProvider } from '../../providers/payout/payout.provider.js';
import { MockPayoutProvider } from '../../providers/payout/mock.provider.js';
import { BankDirectory, PINNED, playerBankName, playerBanks, tidyName } from './banks.js';

describe('bank names players see', () => {
  it('tidies Flutterwave raw names', () => {
    expect(tidyName('GTBank Plc')).toBe('GTBank');
    expect(tidyName('PALMCOAST MICROFINANCE BANK')).toBe('Palmcoast Microfinance Bank');
    expect(tidyName('TCF MFB')).toBe('TCF MFB');
    expect(tidyName('United Bank for Africa')).toBe('United Bank for Africa');
    expect(tidyName('  Wema   Bank ')).toBe('Wema Bank');
    expect(tidyName('Stanbic IBTC Bank')).toBe('Stanbic IBTC Bank');
    expect(tidyName('BANK OF INDUSTRY')).toBe('Bank of Industry');
    expect(tidyName('Mint-Finex MICROFINANCE BANK')).toBe('Mint-Finex Microfinance Bank');
  });

  it('puts the 9 most-used banks first, in the owner\'s order, with their known names', async () => {
    const list = playerBanks(await new MockPayoutProvider().listBanks());
    expect(list.slice(0, 9).map((b) => b.name)).toEqual([
      'OPay', 'PalmPay', 'Moniepoint', 'Kuda', 'GTBank', 'Access Bank', 'Zenith Bank', 'First Bank', 'UBA',
    ]);
    expect(list.slice(0, 9).map((b) => b.pinned)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(list[0]).toEqual({ code: '100004', name: 'OPay', pinned: 1 });
  });

  it('lists the rest A–Z, hides big-bank wallet codes, and keeps one of each name', async () => {
    const rest = playerBanks(await new MockPayoutProvider().listBanks()).slice(9);
    expect(rest.map((b) => b.name)).toEqual(['Fidelity Bank', 'Palmcoast Microfinance Bank', 'Sterling Bank', 'TCF MFB', 'Wema Bank']);
    expect(rest.every((b) => b.pinned === null)).toBe(true);
    // Two codes named "TCF MFB": the 6-digit (NIP) one is kept.
    expect(rest.find((b) => b.name === 'TCF MFB')!.code).toBe('090115');
    const all = playerBanks(await new MockPayoutProvider().listBanks()).map((b) => b.code);
    expect(all).not.toContain('322'); // ZenithMobile
    expect(all).not.toContain('323'); // Access Money
  });

  it('covers every pinned bank in Flutterwave\'s real list (checked on 10 Nov 2026)', () => {
    const real: Record<string, string> = {
      '100004': 'Opay', '100033': 'PALMPAY', '090405': 'Moniepoint Microfinance Bank', '090267': 'Kuda', '058': 'GTBank Plc',
      '044': 'Access Bank', '057': 'Zenith Bank', '011': 'First Bank of Nigeria', '033': 'United Bank for Africa',
    };
    expect(PINNED.map((p) => p.code).sort()).toEqual(Object.keys(real).sort());
  });

  it('names a saved account the way players know it', async () => {
    const raw = await new MockPayoutProvider().listBanks();
    expect(playerBankName(raw, '058')).toBe('GTBank');
    expect(playerBankName(raw, '090497')).toBe('Palmcoast Microfinance Bank');
    expect(playerBankName(raw, '123456')).toBeNull();
  });
});

describe('the cached bank list', () => {
  function provider(lists: (Bank[] | Error)[]): PayoutProvider & { calls: number } {
    const fake = {
      name: 'fake',
      calls: 0,
      async listBanks() {
        const next = lists[Math.min(fake.calls, lists.length - 1)]!;
        fake.calls += 1;
        if (next instanceof Error) throw next;
        return next;
      },
    };
    return fake as unknown as PayoutProvider & { calls: number };
  }
  const A = [{ code: '044', name: 'Access Bank' }];
  const B = [{ code: '058', name: 'GTBank Plc' }];

  it('asks Flutterwave once a day', async () => {
    let now = 0;
    const directory = new BankDirectory(() => now);
    const fake = provider([A, B]);
    expect(await directory.raw(fake)).toEqual(A);
    now = 23 * 3600_000;
    expect(await directory.raw(fake)).toEqual(A);
    expect(fake.calls).toBe(1);
    now = 25 * 3600_000;
    expect(await directory.raw(fake)).toEqual(B);
    expect(fake.calls).toBe(2);
  });

  it('keeps the last good copy when Flutterwave is down or sends nothing', async () => {
    let now = 0;
    const directory = new BankDirectory(() => now);
    const fake = provider([A, new Error('timeout'), []]);
    await directory.raw(fake);
    now = 25 * 3600_000;
    expect(await directory.raw(fake)).toEqual(A);
    expect(await directory.raw(fake)).toEqual(A);
  });

  it('fails only when there has never been a good copy', async () => {
    const directory = new BankDirectory(() => 0);
    await expect(directory.raw(provider([new Error('down')]))).rejects.toThrow('down');
  });

  it('asks once when many players open the picker at the same moment', async () => {
    const directory = new BankDirectory(() => 0);
    const fake = provider([A]);
    await Promise.all([directory.raw(fake), directory.raw(fake), directory.raw(fake)]);
    expect(fake.calls).toBe(1);
  });
});
