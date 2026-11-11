// Payout providers, chosen per country and method in config (payout_providers).
// Every send carries a reference made once per withdrawal; providers treat a
// repeated reference as the same payout, so a retry can never pay twice.

export interface Bank {
  code: string;
  name: string;
}

/** What the provider said when asked to send. */
export type SendOutcome =
  | { kind: 'accepted'; transferId: string | null }
  | { kind: 'failed'; reason: string }
  /** No clear answer (timeout, 5xx): ask again by reference before any retry. */
  | { kind: 'unknown'; reason: string };

/** What the provider says about a reference. */
export type PayoutStatus =
  | { kind: 'paid'; transferId: string | null }
  | { kind: 'failed'; reason: string }
  | { kind: 'pending' }
  /** The provider has never seen this reference: safe to send it again. */
  | { kind: 'not_found' }
  | { kind: 'unknown'; reason: string };

export interface BankPayout {
  reference: string;
  amountKobo: number;
  bankCode: string;
  accountNumber: string;
  narration: string;
}

export interface AirtimePayout {
  reference: string;
  amountKobo: number;
  /** International form, e.g. +2348031234567. */
  phone: string;
}

export interface PayoutProvider {
  readonly name: string;
  listBanks(): Promise<Bank[]>;
  /** The account holder's name as the bank has it, or null if the account doesn't exist. */
  resolveAccount(bankCode: string, accountNumber: string): Promise<string | null>;
  sendBank(payout: BankPayout): Promise<SendOutcome>;
  sendAirtime(payout: AirtimePayout): Promise<SendOutcome>;
  status(reference: string, method: 'bank' | 'airtime'): Promise<PayoutStatus>;
  /** Checks a webhook really came from the provider. */
  verifyWebhook(headers: Record<string, string | string[] | undefined>): boolean;
}

export class ProviderUnavailableError extends Error {}
