/** Login codes. Production: Infobip (infobip.provider.ts); development: the log. */
export interface SmsProvider {
  sendOtp(phone: string, code: string): Promise<void>;
}

/** Somewhere staff can read recent codes (staging only, see staff/login-codes.ts). */
export interface CodeRecorder {
  record(phone: string, code: string, ttlSeconds: number): Promise<void>;
}

/** Prints the code in the server log. Refused in production by loadConfig. */
export class DevSmsProvider implements SmsProvider {
  constructor(
    private readonly print: (line: string) => void = console.info,
    /** On a staging server only: also keeps the code for the console's "Login codes" page. */
    private readonly recorder?: CodeRecorder,
    private readonly ttlSeconds = 300,
  ) {}

  async sendOtp(phone: string, code: string): Promise<void> {
    this.print(`[DEV SMS] code for ...${phone.slice(-4)}: ${code}`);
    await this.recorder?.record(phone, code, this.ttlSeconds);
  }
}
