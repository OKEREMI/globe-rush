import { createHash, timingSafeEqual } from 'node:crypto';
import type {
  AirtimePayout,
  Bank,
  BankPayout,
  PayoutProvider,
  PayoutStatus,
  SendOutcome,
} from './payout.provider.js';
import { ProviderUnavailableError } from './payout.provider.js';

// Flutterwave v3 for Nigeria: bank transfers (OPay and PalmPay are banks) and
// airtime bills. Sandbox (test-mode) keys only in M5. Amounts go to
// Flutterwave in naira; we store kobo.

const BASE_URL = 'https://api.flutterwave.com/v3';
const TIMEOUT_MS = 15_000;

type Fetch = typeof fetch;

interface FlwResponse<T> {
  status?: string;
  message?: string;
  data?: T;
}

function naira(amountKobo: number): number {
  return amountKobo / 100;
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export class FlutterwaveProvider implements PayoutProvider {
  readonly name = 'flutterwave';

  constructor(
    private readonly secretKey: string,
    private readonly secretHash: string,
    private readonly fetcher: Fetch = fetch,
    private readonly baseUrl = BASE_URL,
  ) {}

  private async call<T>(method: 'GET' | 'POST', path: string, body?: object) {
    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      method,
      headers: { authorization: `Bearer ${this.secretKey}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let json: FlwResponse<T> = {};
    try {
      json = (await response.json()) as FlwResponse<T>;
    } catch {
      // Not JSON: treated by status code below.
    }
    return { httpStatus: response.status, json };
  }

  async listBanks(): Promise<Bank[]> {
    const { httpStatus, json } = await this.call<{ code: string; name: string }[]>('GET', '/banks/NG');
    if (httpStatus !== 200 || !Array.isArray(json.data)) throw new ProviderUnavailableError('banks');
    return json.data.map((bank) => ({ code: bank.code, name: bank.name }));
  }

  async resolveAccount(bankCode: string, accountNumber: string): Promise<string | null> {
    const { httpStatus, json } = await this.call<{ account_name?: string }>('POST', '/accounts/resolve', {
      account_number: accountNumber,
      account_bank: bankCode,
    });
    if (httpStatus >= 500) throw new ProviderUnavailableError('resolve');
    return httpStatus === 200 && json.data?.account_name ? json.data.account_name : null;
  }

  /** A timeout or 5xx is "unknown": the caller asks by reference before retrying. */
  private async send(path: string, body: object): Promise<SendOutcome> {
    try {
      const { httpStatus, json } = await this.call<{ id?: number | string }>('POST', path, body);
      if (httpStatus >= 500) return { kind: 'unknown', reason: `http_${httpStatus}` };
      if (httpStatus === 200 && json.status === 'success') {
        return { kind: 'accepted', transferId: json.data?.id === undefined ? null : String(json.data.id) };
      }
      // A repeated reference means Flutterwave already has this payout.
      if (/reference/i.test(json.message ?? '') && /exist|duplicate/i.test(json.message ?? '')) {
        return { kind: 'unknown', reason: 'duplicate_reference' };
      }
      return { kind: 'failed', reason: json.message ?? `http_${httpStatus}` };
    } catch (error) {
      return { kind: 'unknown', reason: (error as Error).name === 'TimeoutError' ? 'timeout' : 'network' };
    }
  }

  sendBank(payout: BankPayout): Promise<SendOutcome> {
    return this.send('/transfers', {
      account_bank: payout.bankCode,
      account_number: payout.accountNumber,
      amount: naira(payout.amountKobo),
      currency: 'NGN',
      debit_currency: 'NGN',
      narration: payout.narration,
      reference: payout.reference,
    });
  }

  sendAirtime(payout: AirtimePayout): Promise<SendOutcome> {
    return this.send('/bills', {
      country: 'NG',
      customer: payout.phone,
      amount: naira(payout.amountKobo),
      recurrence: 'ONCE',
      type: 'AIRTIME',
      reference: payout.reference,
    });
  }

  async status(reference: string, method: 'bank' | 'airtime'): Promise<PayoutStatus> {
    try {
      if (method === 'bank') {
        const { httpStatus, json } = await this.call<{ id: number; status: string; complete_message?: string }[]>(
          'GET',
          `/transfers?reference=${encodeURIComponent(reference)}`,
        );
        if (httpStatus !== 200) return { kind: 'unknown', reason: `http_${httpStatus}` };
        const transfer = json.data?.[0];
        if (!transfer) return { kind: 'not_found' };
        if (transfer.status === 'SUCCESSFUL') return { kind: 'paid', transferId: String(transfer.id) };
        if (transfer.status === 'FAILED') return { kind: 'failed', reason: transfer.complete_message ?? 'failed' };
        return { kind: 'pending' };
      }
      const { httpStatus, json } = await this.call<{ status?: string; flw_ref?: string }>(
        'GET',
        `/bills/${encodeURIComponent(reference)}`,
      );
      if (httpStatus === 404) return { kind: 'not_found' };
      if (httpStatus !== 200) return { kind: 'unknown', reason: `http_${httpStatus}` };
      const status = (json.data?.status ?? '').toLowerCase();
      if (status === 'successful' || status === 'success') return { kind: 'paid', transferId: json.data?.flw_ref ?? null };
      if (status === 'failed') return { kind: 'failed', reason: 'failed' };
      return { kind: 'pending' };
    } catch (error) {
      return { kind: 'unknown', reason: (error as Error).name };
    }
  }

  verifyWebhook(headers: Record<string, string | string[] | undefined>): boolean {
    const sent = headers['verif-hash'];
    if (typeof sent !== 'string' || !this.secretHash) return false;
    return timingSafeEqual(digest(sent), digest(this.secretHash));
  }
}
