/** Production implementation waits on TBD_SMS_PROVIDER. */
export interface SmsProvider {
  sendOtp(phone: string, code: string): Promise<void>;
}

/** Prints the code in the server log. Refused in production by loadConfig. */
export class DevSmsProvider implements SmsProvider {
  constructor(private readonly print: (line: string) => void = console.info) {}

  async sendOtp(phone: string, code: string): Promise<void> {
    this.print(`[DEV SMS] code for ...${phone.slice(-4)}: ${code}`);
  }
}
