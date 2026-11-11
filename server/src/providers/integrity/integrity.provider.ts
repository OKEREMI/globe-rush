// Device integrity (Google Play Integrity), behind our own interface (M6).
// The real verifier needs the app in Play Console and a Google Cloud project
// with the Play Integrity API (setup checklist). Until then every device
// reports "not available", which is never held against anyone.

export type IntegrityVerdict = 'not_available' | 'ok' | 'failed';

export interface IntegrityResult {
  verdict: IntegrityVerdict;
  /** Plain reasons for a reviewer when the verdict is "failed" (for example "emulator"). */
  reasons: string[];
}

export interface IntegrityVerifier {
  readonly name: string;
  /** Checks the token the app sent at sign-in (none yet: the app has no Google library). */
  verify(token: string | undefined): Promise<IntegrityResult>;
}

export class NotAvailableVerifier implements IntegrityVerifier {
  readonly name = 'not_available';

  async verify(_token?: string): Promise<IntegrityResult> {
    return { verdict: 'not_available', reasons: [] };
  }
}
