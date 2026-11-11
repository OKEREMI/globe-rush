// Identity checks (BVN or NIN) before larger withdrawals, behind our own
// interface (decision S2, lawyer pending). Which provider, and above what
// amount (`identity_check_min_kobo`, null = never), are still open, so until
// then every check reports "not available" and nothing is sent anywhere.
// The ID number is passed straight to the provider and never stored or logged.

export type IdentityIdType = 'bvn' | 'nin';

export type IdentityOutcome = 'passed' | 'failed' | 'pending';

export interface IdentityCheckInput {
  userId: string;
  idType: IdentityIdType;
  /** 11 digits. Never stored, never logged. */
  idNumber: string;
  /** The legal name given at the first bank withdrawal, to compare with the ID. */
  legalName: string | null;
}

export interface IdentityCheckResult {
  outcome: IdentityOutcome;
  /** A short plain reason for a reviewer (for example "name differs"), never shown to the player. */
  reason?: string;
}

export interface IdentityProvider {
  readonly name: string;
  /** False until a provider is chosen and configured. */
  readonly available: boolean;
  check(input: IdentityCheckInput): Promise<IdentityCheckResult>;
}

export class IdentityUnavailableError extends Error {
  constructor() {
    super('identity checks are not available');
  }
}

/** The default: no provider yet. */
export class NotAvailableIdentityProvider implements IdentityProvider {
  readonly name = 'not_available';
  readonly available = false;

  async check(_input: IdentityCheckInput): Promise<IdentityCheckResult> {
    throw new IdentityUnavailableError();
  }
}
