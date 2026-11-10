import type {
  AirtimePayout,
  Bank,
  BankPayout,
  PayoutProvider,
  PayoutStatus,
  SendOutcome,
} from './payout.provider.js';

/**
 * A stand-in for tests and for development without Flutterwave keys. It never
 * moves money. Behaviour depends on the account number's last digits:
 *   ...0000  the bank refuses the transfer (failed)
 *   ...9999  the first send times out (unknown); asking later says paid
 *   ...8888  the first send times out and the provider never received it
 * Airtime to a number ending 0000 fails the same way.
 */
export class MockPayoutProvider implements PayoutProvider {
  readonly name = 'mock';
  private readonly sent = new Map<string, PayoutStatus>();
  /** References whose first send "timed out". */
  private readonly timedOut = new Set<string>();
  readonly sends: string[] = [];

  /** Accounts starting 5 don't exist; 1111111111 belongs to someone else. */
  static nameFor(accountNumber: string): string | null {
    if (accountNumber.startsWith('5')) return null;
    if (accountNumber === '1111111111') return 'EMEKA JOHN BELLO';
    return 'ADA NGOZI OKAFOR';
  }

  /** A small copy of Flutterwave's real Nigerian list: same codes and raw names. */
  async listBanks(): Promise<Bank[]> {
    return [
      { code: '044', name: 'Access Bank' },
      { code: '323', name: 'Access Money' },
      { code: '090267', name: 'Kuda' },
      { code: '011', name: 'First Bank of Nigeria' },
      { code: '058', name: 'GTBank Plc' },
      { code: '090405', name: 'Moniepoint Microfinance Bank' },
      { code: '100004', name: 'Opay' },
      { code: '100033', name: 'PALMPAY' },
      { code: '090497', name: 'Palmcoast Microfinance Bank' },
      { code: '070', name: 'Fidelity Bank' },
      { code: '232', name: 'Sterling Bank' },
      { code: '035', name: 'Wema Bank' },
      { code: '90115', name: 'TCF MFB' },
      { code: '090115', name: 'TCF MFB' },
      { code: '033', name: 'United Bank for Africa' },
      { code: '057', name: 'Zenith Bank' },
      { code: '322', name: 'ZenithMobile' },
    ];
  }

  async resolveAccount(_bankCode: string, accountNumber: string): Promise<string | null> {
    return MockPayoutProvider.nameFor(accountNumber);
  }

  private send(reference: string, key: string): SendOutcome {
    this.sends.push(reference);
    const previous = this.sent.get(reference);
    // The same reference is the same payout: never sent twice.
    if (previous?.kind === 'paid') return { kind: 'accepted', transferId: previous.transferId };
    if (key.endsWith('0000')) {
      this.sent.set(reference, { kind: 'failed', reason: 'account_rejected' });
      return { kind: 'failed', reason: 'account_rejected' };
    }
    if ((key.endsWith('9999') || key.endsWith('8888')) && !this.timedOut.has(reference)) {
      this.timedOut.add(reference);
      if (key.endsWith('9999')) this.sent.set(reference, { kind: 'paid', transferId: `mock-${reference}` });
      return { kind: 'unknown', reason: 'timeout' };
    }
    this.sent.set(reference, { kind: 'paid', transferId: `mock-${reference}` });
    return { kind: 'accepted', transferId: `mock-${reference}` };
  }

  async sendBank(payout: BankPayout): Promise<SendOutcome> {
    return this.send(payout.reference, payout.accountNumber);
  }

  async sendAirtime(payout: AirtimePayout): Promise<SendOutcome> {
    return this.send(payout.reference, payout.phone);
  }

  async status(reference: string): Promise<PayoutStatus> {
    return this.sent.get(reference) ?? { kind: 'not_found' };
  }

  verifyWebhook(headers: Record<string, string | string[] | undefined>): boolean {
    return headers['verif-hash'] === 'mock-secret';
  }

  /** How many times a reference was sent (tests check "never paid twice"). */
  timesSent(reference: string): number {
    return this.sends.filter((sent) => sent === reference).length;
  }

  timesPaid(reference: string): number {
    return this.sent.get(reference)?.kind === 'paid' ? 1 : 0;
  }
}
